/**
 * `zhi-ai` domain — handler for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 *
 * Starts a new session, reads prompts from stdin until `/quit`/EOF, sends the
 * full conversation to the OpenAI-compatible endpoint configured by
 * `zhi-ai init` (streaming), and persists every turn to
 * `.zhi/ai-chat-sessions/<id>.json` (id from `createId()`).
 */

import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { createElement, useState } from "react";
import type { ReactElement } from "react";
import { Box, Text, render, renderToString, useApp, useInput } from "ink";
import { MultiSelect, Spinner, TextInput } from "@inkjs/ui";
import Markdown from "@inkkit/ink-markdown";
import dedent from "dedent";
import OpenAI, { APIConnectionTimeoutError } from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import { AI_API_KEY_ENV } from "../../constants/commands/init.js";
import {
  AI_CHAT_COMMANDS,
  AI_CHAT_PROMPT,
  AI_CHAT_SESSIONS_DIR,
  AI_CHAT_TIMEOUT_MS,
  AI_CHAT_TIMEOUT_RETRIES,
} from "../../constants/commands/chat.js";
import {
  ensureZhiDir,
  findProjectRoot,
} from "../../../cli/functions/shared/ensure-zhi-dir.js";
import { createId } from "../../../cli/functions/shared/uuid.js";
import type { ZhiManifest } from "../../../cli/types/shared/manifest.js";
import type {
  AiChatMessage,
  AiChatRole,
  AiChatSession,
} from "../../types/commands/chat.js";

/**
 * Reads `.zhi.json` from the project root (null when unreadable).
 *
 * @param projectRoot - absolute project root
 * @returns parsed manifest, or `null` when unreadable
 */
function chatReadManifest(projectRoot: string): ZhiManifest | null {
  try {
    const raw = fs.readFileSync(path.join(projectRoot, ".zhi.json"), "utf8");
    return JSON.parse(raw) as ZhiManifest;
  } catch {
    return null;
  }
}

/**
 * Writes one session atomically to `.zhi/ai-chat-sessions/<id>.json`.
 *
 * @param zhiDir - absolute `.zhi/` directory
 * @param session - session to persist
 * @returns the project-relative path written
 */
function chatWriteSession(zhiDir: string, session: AiChatSession): string {
  const dir = path.join(zhiDir, AI_CHAT_SESSIONS_DIR);
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${session.id}.json`);
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(session, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
  return path
    .join(".zhi", AI_CHAT_SESSIONS_DIR, `${session.id}.json`)
    .split(path.sep)
    .join("/");
}

/**
 * Maps persisted messages to the `role`/`content` shape `openai` expects.
 *
 * @param messages - persisted session messages
 * @returns chat completion messages in order
 */
function chatLlmMessages(
  messages: readonly AiChatMessage[],
): Array<{ role: AiChatRole; content: string }> {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

/**
 * True when a failed request timed out (the only retryable error, chat.md §6.5).
 *
 * @param err - caught error
 * @returns whether the request timed out
 */
function chatIsTimeout(err: unknown): boolean {
  return (
    err instanceof APIConnectionTimeoutError ||
    (err instanceof Error && err.name === "APIConnectionTimeoutError")
  );
}

/** Result of reading a message in the TTY prompt. */
type ChatInputOutcome =
  | { readonly kind: "submit"; readonly value: string }
  | { readonly kind: "eof" };

/**
 * Ink output stream used for interactive UI (kept off stdout so piped
 * responses stay clean).
 *
 * @returns stderr when it is a TTY, otherwise stdout
 */
function chatInkOutput(): NodeJS.WriteStream {
  return process.stderr.isTTY === true ? process.stderr : process.stdout;
}

/**
 * Mounts one Ink component until it calls `exit()` (or Ink exits on Ctrl+C).
 *
 * @param node - React element to render
 * @returns the value passed to `exit()`, or `undefined` when unmounted
 */
async function chatMountInk<T>(node: ReactElement): Promise<T | undefined> {
  const output = chatInkOutput();
  const app = render(node, {
    stdin: process.stdin,
    stdout: output,
    stderr: process.stderr,
    interactive: output.isTTY === true,
    exitOnCtrlC: true,
    patchConsole: false,
  });
  return (await app.waitUntilExit()) as T | undefined;
}

/**
 * Starts the label-less spinner; the returned callback stops it.
 *
 * @returns async stop callback (unmounts the spinner)
 */
function chatStartSpinner(): () => Promise<void> {
  const output = chatInkOutput();
  const app = render(createElement(Spinner), {
    stdin: process.stdin,
    stdout: output,
    stderr: process.stderr,
    interactive: output.isTTY === true,
    exitOnCtrlC: false,
    patchConsole: false,
  });
  return async () => {
    app.unmount();
    await app.waitUntilExit();
  };
}

/**
 * First TTY prompt: pick `/quit` with MultiSelect, or submit nothing to
 * continue to writing a message.
 *
 * @returns `"quit"`, `"message"`, `"eof"`, or `undefined` (Ctrl+C)
 */
export function chatQuitPromptView(): ReactElement {
  const { exit } = useApp();
  useInput((input, key) => {
    if (key.ctrl === true && input === "d") exit("eof");
  });
  return createElement(
    Box,
    { flexDirection: "column" },
    createElement(
      Text,
      { dimColor: true },
      "Session — space selects /quit, Enter continues to write a message",
    ),
    createElement(MultiSelect, {
      options: AI_CHAT_COMMANDS.map((command) => ({
        value: command,
        label: command,
      })),
      onSubmit: (values: string[]) =>
        exit(values.includes("/quit") ? "quit" : "message"),
    }),
  );
}

/**
 * Message prompt: TextInput with `/` command suggestions (autocomplete).
 *
 * Enter accepts the suggestion; Escape closes it and submits the raw text.
 *
 * @returns submitted text or `"eof"` (Ctrl+D / Ctrl+C)
 */
export function chatInputPromptView(): ReactElement {
  const { exit } = useApp();
  const [value, setValue] = useState("");
  useInput((input, key) => {
    if (key.ctrl === true && input === "d") {
      exit({ kind: "eof" } satisfies ChatInputOutcome);
      return;
    }
    if (key.escape === true) {
      exit({ kind: "submit", value } satisfies ChatInputOutcome);
    }
  });
  return createElement(
    Box,
    { flexDirection: "column" },
    createElement(
      Box,
      null,
      createElement(Text, null, AI_CHAT_PROMPT),
      createElement(TextInput, {
        suggestions: [...AI_CHAT_COMMANDS],
        onChange: setValue,
        onSubmit: (submitted: string) =>
          exit({ kind: "submit", value: submitted } satisfies ChatInputOutcome),
      }),
    ),
    value.startsWith("/") &&
      AI_CHAT_COMMANDS.some((command) => command.startsWith(value)) &&
      createElement(
        Text,
        { dimColor: true },
        AI_CHAT_COMMANDS.filter((command) =>
          command.startsWith(value),
        ).join(" "),
      ),
  );
}

/**
 * Reads the next stream chunk, or rejects with a timeout error after `timeoutMs`.
 *
 * The OpenAI client timeout only covers response headers; a stream that stalls
 * after headers still needs a per-step deadline.
 *
 * @param iterator - active stream iterator
 * @param timeoutMs - per-chunk timeout in milliseconds
 * @returns the next iterator result
 */
function chatNextChunk<T>(
  iterator: AsyncIterator<T>,
  timeoutMs: number,
): Promise<IteratorResult<T>> {
  const next = iterator.next();
  next.catch(() => undefined);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new APIConnectionTimeoutError()),
      timeoutMs,
    );
  });
  return Promise.race([next, timeout]).finally(() => clearTimeout(timer));
}

/**
 * Calls the LLM with `stream: true`, retrying timeouts up to
 * `AI_CHAT_TIMEOUT_RETRIES` times (chat.md §6.5–6.6).
 *
 * @param client - configured OpenAI client
 * @param model - model name
 * @param messages - full session history
 * @returns assistant content (raw Markdown)
 */
export async function chatComplete(
  client: OpenAI,
  model: string,
  messages: readonly AiChatMessage[],
): Promise<string> {
  const timeoutMs =
    typeof client.timeout === "number" && client.timeout > 0
      ? client.timeout
      : AI_CHAT_TIMEOUT_MS;
  const maxAttempts = 1 + AI_CHAT_TIMEOUT_RETRIES;
  for (let attempt = 1; ; attempt += 1) {
    let abort: (() => void) | undefined;
    try {
      const stream = await client.chat.completions.create({
        model,
        messages: chatLlmMessages(messages),
        stream: true,
      });
      abort = () => stream.controller.abort();
      const iterator = stream[Symbol.asyncIterator]();
      let content = "";
      for (;;) {
        const step = await chatNextChunk(iterator, timeoutMs);
        if (step.done === true) break;
        content += step.value.choices[0]?.delta?.content ?? "";
      }
      return content;
    } catch (err) {
      abort?.();
      if (!chatIsTimeout(err) || attempt >= maxAttempts) throw err;
    }
  }
}

/**
 * Renders assistant Markdown for the terminal (TTY only).
 *
 * @param content - raw Markdown
 * @returns ANSI-rendered terminal output
 */
export function chatRenderMarkdown(content: string): string {
  return renderToString(createElement(Markdown, null, dedent(content)), {
    columns: process.stdout.columns ?? 80,
  });
}

/**
 * Handler for `zhi-ai chat` — interactive prompt ↔ response session
 * (chat.md §3: exit 0 ok, 1 LLM fail/empty, 2 bad args, 3 env not ready).
 *
 * @param argv - arguments after the `chat` action (none are accepted)
 * @returns the exit code for the run
 */
export async function chatHandle(
  argv: readonly string[],
): Promise<ExitCode> {
  if (argv.length > 0) {
    console.error(
      `[zhi-ai chat] Unknown option(s): ${argv.join(", ")}` +
        `\n  Usage: zhi-ai chat`,
    );
    return ExitCode.USAGE;
  }

  const projectRoot = findProjectRoot(process.cwd());
  if (projectRoot === undefined) {
    console.error("[zhi-ai] no project root found");
    return ExitCode.ENV_GUARD;
  }

  // `.zhi/ai.json` is the marker written by `zhi-ai init`.
  if (!fs.existsSync(path.join(projectRoot, ".zhi", "ai.json"))) {
    console.error("[zhi-ai chat] AI not initialized — run `zhi-ai init` first");
    return ExitCode.ENV_GUARD;
  }

  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) {
    loadDotenv({ path: envPath, quiet: true });
  }
  const apiKey = process.env[AI_API_KEY_ENV];
  if (apiKey === undefined || apiKey === "") {
    console.error("[zhi-ai chat] AI_API_KEY missing in .env — run `zhi-ai init`");
    return ExitCode.ENV_GUARD;
  }

  const manifest = chatReadManifest(projectRoot);
  if (
    manifest?.ai === undefined ||
    manifest.ai.baseUrl === "" ||
    manifest.ai.model === ""
  ) {
    console.error("[zhi-ai chat] ai config missing in .zhi.json — run `zhi-ai init` first");
    return ExitCode.ENV_GUARD;
  }
  const { baseUrl, model } = manifest.ai;

  const zhiDir = ensureZhiDir(process.cwd());
  if (zhiDir === undefined) {
    console.error("[zhi-ai chat] no project root found for .zhi/");
    return ExitCode.ENV_GUARD;
  }

  const now = new Date().toISOString();
  let session: AiChatSession = {
    id: createId(),
    model,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  let sessionPath: string | undefined;

  const client = new OpenAI({
    baseURL: baseUrl,
    apiKey,
    timeout: AI_CHAT_TIMEOUT_MS,
    maxRetries: 0,
  });

  const isTty = process.stdin.isTTY === true;
  let exitCode: ExitCode = ExitCode.OK;

  const handleText = async (text: string): Promise<void> => {
    const userTs = new Date().toISOString();
    session = {
      ...session,
      updatedAt: userTs,
      messages: [
        ...session.messages,
        { role: "user", content: text, ts: userTs },
      ],
    };
    sessionPath = chatWriteSession(zhiDir, session);

    const stopSpinner = isTty ? chatStartSpinner() : undefined;
    let content: string;
    try {
      content = await chatComplete(client, model, session.messages);
    } catch (err) {
      await stopSpinner?.();
      const reason = err instanceof Error ? err.message : String(err);
      console.error(`[zhi-ai chat] LLM request failed: ${reason}`);
      exitCode = ExitCode.FAIL;
      return;
    }
    await stopSpinner?.();

    if (content.trim() === "") {
      console.error(`[zhi-ai chat] empty response from ${model}`);
      exitCode = ExitCode.FAIL;
      return;
    }

    const assistantTs = new Date().toISOString();
    session = {
      ...session,
      updatedAt: assistantTs,
      messages: [
        ...session.messages,
        { role: "assistant", content, ts: assistantTs },
      ],
    };
    sessionPath = chatWriteSession(zhiDir, session);
    console.log(isTty ? chatRenderMarkdown(content) : content);
  };

  if (!isTty) {
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false,
    });
    try {
      for await (const rawLine of rl) {
        const text = rawLine.trim();
        if (text === "") continue;
        if (text.toLowerCase() === "/quit") break;
        await handleText(text);
      }
    } finally {
      rl.close();
    }
  } else {
    for (;;) {
      const picked = await chatMountInk<string>(
        createElement(chatQuitPromptView),
      );
      if (picked !== "message") break;

      const outcome = await chatMountInk<ChatInputOutcome>(
        createElement(chatInputPromptView),
      );
      if (outcome === undefined || outcome.kind === "eof") break;
      const text = outcome.value.trim();
      if (text === "") continue;
      if (text.toLowerCase() === "/quit") break;

      await handleText(text);
    }
  }

  if (sessionPath !== undefined) {
    console.error(`[zhi-ai chat] session saved: ${sessionPath}`);
  }
  return exitCode;
}
