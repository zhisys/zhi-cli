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
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { createElement, useCallback, useEffect, useRef, useState } from "react";
import type { ReactElement } from "react";
import {
  Box,
  Text,
  render,
  renderToString,
  useApp,
  useInput,
  useWindowSize,
} from "ink";
import { MultiSelect, Select, Spinner, TextInput } from "@inkjs/ui";
import Markdown from "@inkkit/ink-markdown";
import dedent from "dedent";
import OpenAI, { APIConnectionTimeoutError } from "openai";
import type { ChatCompletionMessageParam } from "openai/resources/chat/completions";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import { AI_API_KEY_ENV } from "../../constants/commands/init.js";
import {
  AI_CHAT_COMMANDS,
  AI_CHAT_PROMPT,
  AI_CHAT_QUIT_OPTIONS,
  AI_CHAT_SESSIONS_DIR,
  AI_CHAT_SYSTEM_REFERENCES,
  AI_CHAT_TOOL_MAX_OUTPUT,
  AI_CHAT_TOOL_MAX_ROUNDS,
  AI_CHAT_TOOL_TIMEOUT_MS,
  AI_CHAT_TIMEOUT_MS,
  AI_CHAT_TIMEOUT_RETRIES,
  AI_CHAT_TOOLS,
} from "../../constants/commands/chat.js";
import {
  ensureZhiDir,
  findProjectRoot,
} from "../../../cli/functions/shared/ensure-zhi-dir.js";
import { createId } from "../../../cli/functions/shared/uuid.js";
import type { ZhiManifest } from "../../../cli/types/shared/manifest.js";
import type {
  AiChatMessage,
  AiChatSession,
  AiChatToolCall,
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
 * Maps persisted messages to the shape `openai` expects (chat.md §5.4).
 *
 * @param messages - persisted session messages
 * @returns chat completion messages in order
 */
function chatLlmMessages(
  messages: readonly AiChatMessage[],
): ChatCompletionMessageParam[] {
  return messages.map((m): ChatCompletionMessageParam => {
    if (m.role === "tool") {
      return {
        role: "tool",
        content: m.content,
        tool_call_id: m.toolCallId ?? "",
      };
    }
    if (
      m.role === "assistant" &&
      m.toolCalls !== undefined &&
      m.toolCalls.length > 0
    ) {
      return {
        role: "assistant",
        content: m.content,
        tool_calls: m.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.arguments },
        })),
      };
    }
    if (m.role === "assistant") {
      return { role: "assistant", content: m.content };
    }
    if (m.role === "system") {
      return { role: "system", content: m.content };
    }
    if (m.role === "developer") {
      return { role: "developer", content: m.content };
    }
    return { role: "user", content: m.content };
  });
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

/** Result of one streamed LLM call: content plus any requested tool calls. */
export interface ChatCompletionResult {
  readonly content: string;
  readonly toolCalls: readonly AiChatToolCall[];
}

/**
 * Calls the LLM with `stream: true` + tools, retrying timeouts up to
 * `AI_CHAT_TIMEOUT_RETRIES` times (chat.md §6.5–6.6).
 *
 * @param client - configured OpenAI client
 * @param model - model name
 * @param messages - full session history
 * @returns assistant content (raw Markdown) and streamed tool calls
 */
export async function chatComplete(
  client: OpenAI,
  model: string,
  messages: readonly AiChatMessage[],
): Promise<ChatCompletionResult> {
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
        tools: [...AI_CHAT_TOOLS],
        tool_choice: "auto",
        stream: true,
      });
      abort = () => stream.controller.abort();
      const iterator = stream[Symbol.asyncIterator]();
      let content = "";
      const calls = new Map<
        number,
        { id: string; name: string; arguments: string }
      >();
      for (;;) {
        const step = await chatNextChunk(iterator, timeoutMs);
        if (step.done === true) break;
        const delta = step.value.choices[0]?.delta;
        content += delta?.content ?? "";
        for (const part of delta?.tool_calls ?? []) {
          const current = calls.get(part.index) ?? {
            id: "",
            name: "",
            arguments: "",
          };
          calls.set(part.index, {
            id: current.id !== "" ? current.id : (part.id ?? ""),
            name:
              current.name !== ""
                ? current.name
                : (part.function?.name ?? ""),
            arguments: current.arguments + (part.function?.arguments ?? ""),
          });
        }
      }
      return {
        content,
        toolCalls: [...calls.values()]
          .filter((call) => call.id !== "" && call.name !== "")
          .map((call) => ({
            id: call.id,
            name: call.name,
            arguments: call.arguments,
          })),
      };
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

// ---------------------------------------------------------------------------
// Slash commands & tool calling helpers
// ---------------------------------------------------------------------------

/** Parsed slash command (chat.md §5.4). */
export type ChatSlashCommand =
  | { readonly kind: "quit" }
  | { readonly kind: "system"; readonly content: string }
  | { readonly kind: "developer"; readonly content: string }
  | {
      readonly kind: "tool";
      readonly toolCallId: string;
      readonly content: string;
    }
  | { readonly kind: "unknown" }
  | { readonly kind: "message"; readonly content: string };

/**
 * Parses one input line into a slash command or a plain user message.
 *
 * @param raw - raw input line
 * @returns the parsed command
 */
export function chatParseSlashCommand(raw: string): ChatSlashCommand {
  const text = raw.trim();
  if (text === "") return { kind: "message", content: "" };
  if (text.toLowerCase() === "/quit") return { kind: "quit" };

  const match = /^\/([a-z]+)(?:\s+([\s\S]*))?$/i.exec(text);
  if (match === null) return { kind: "message", content: text };
  const name = (match[1] ?? "").toLowerCase();
  const rest = (match[2] ?? "").trim();

  if (name === "system" || name === "developer") {
    if (rest === "") return { kind: "unknown" };
    return { kind: name, content: rest };
  }
  if (name === "tool") {
    const space = rest.indexOf(" ");
    if (space <= 0) return { kind: "unknown" };
    const toolCallId = rest.slice(0, space).trim();
    const content = rest.slice(space + 1).trim();
    if (toolCallId === "" || content === "") return { kind: "unknown" };
    return { kind: "tool", toolCallId, content };
  }
  if (name === "quit") return { kind: "quit" };
  return { kind: "message", content: text };
}

/** True when the tool name is in the allowlist (chat.md §5.5). */
export function chatIsAllowedTool(name: string): boolean {
  return AI_CHAT_TOOLS.some(
    (tool) => tool.type === "function" && tool.function.name === name,
  );
}

/**
 * Parses `{ argv: string[] }` from tool-call arguments.
 *
 * @param argumentsJson - raw JSON arguments from the model
 * @returns argv array, or `null` when invalid
 */
export function chatToolArgv(argumentsJson: string): string[] | null {
  try {
    const parsed: unknown = JSON.parse(argumentsJson);
    if (typeof parsed !== "object" || parsed === null) return null;
    const argv = (parsed as { argv?: unknown }).argv;
    if (!Array.isArray(argv)) return null;
    if (!argv.every((part): part is string => typeof part === "string")) {
      return null;
    }
    return [...argv];
  } catch {
    return null;
  }
}

/**
 * Executes an allowlisted tool with `spawn` (no shell) and bounded output.
 *
 * @param name - allowlisted tool name
 * @param argv - arguments array (without the tool name)
 * @returns `{ ok, output }`; output is stdout+stderr, truncated
 */
export function chatRunTool(
  name: string,
  argv: readonly string[],
): Promise<{ readonly ok: boolean; readonly output: string }> {
  if (!chatIsAllowedTool(name)) {
    return Promise.resolve({ ok: false, output: `tool not allowed: ${name}` });
  }
  return new Promise((resolve) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn(name, [...argv], { shell: false });
    } catch (err) {
      resolve({
        ok: false,
        output: `tool failed to start: ${err instanceof Error ? err.message : String(err)}`,
      });
      return;
    }
    let output = "";
    let done = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (ok: boolean, extra?: string): void => {
      if (done) return;
      done = true;
      if (timer !== undefined) clearTimeout(timer);
      const text = output + (extra ?? "");
      resolve({ ok, output: text.slice(0, AI_CHAT_TOOL_MAX_OUTPUT) });
    };
    timer = setTimeout(() => {
      child.kill();
      finish(false, `\n[tool timeout after ${AI_CHAT_TOOL_TIMEOUT_MS}ms]`);
    }, AI_CHAT_TOOL_TIMEOUT_MS);
    child.stdout?.on("data", (chunk: Buffer) => {
      if (output.length < AI_CHAT_TOOL_MAX_OUTPUT) {
        output += chunk.toString();
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => {
      if (output.length < AI_CHAT_TOOL_MAX_OUTPUT) {
        output += chunk.toString();
      }
    });
    child.on("error", (err) => finish(false, `tool failed: ${err.message}`));
    child.on("close", (code) => {
      finish(
        code === 0,
        code === 0 ? "" : `\n[tool exit code ${code ?? "null"}]`,
      );
    });
  });
}

// ---------------------------------------------------------------------------
// One conversation turn (shared by TTY and non-TTY)
// ---------------------------------------------------------------------------

/** UI callbacks used by one turn; the non-TTY variant leaves most as no-ops. */
interface ChatTurnUi {
  readonly user: (text: string) => void;
  readonly assistant: (text: string) => void;
  readonly system: (text: string) => void;
  readonly info: (text: string) => void;
  readonly error: (text: string) => void;
  readonly setLoading: (loading: boolean) => void;
  readonly askSystem?: (message: string) => Promise<string | undefined>;
  readonly confirmTool?: (
    name: string,
    argv: readonly string[],
  ) => Promise<boolean>;
}

interface ChatRunner {
  readonly run: (
    text: string,
    ui: ChatTurnUi,
  ) => Promise<"quit" | "continue">;
  readonly getExitCode: () => ExitCode;
  readonly getSessionPath: () => string | undefined;
}

/**
 * Creates the mutable session + turn runner for one `zhi-ai chat` run.
 *
 * @param zhiDir - absolute `.zhi/` directory
 * @param client - configured OpenAI client
 * @param model - model name
 * @returns runner with session persistence and exit code tracking
 */
function chatCreateRunner(
  zhiDir: string,
  client: OpenAI,
  model: string,
): ChatRunner {
  const now = new Date().toISOString();
  let session: AiChatSession = {
    id: createId(),
    model,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  let sessionPath: string | undefined;
  let exitCode: ExitCode = ExitCode.OK;
  let wizardDone = false;

  const append = (message: Omit<AiChatMessage, "ts">): void => {
    const ts = new Date().toISOString();
    session = {
      ...session,
      updatedAt: ts,
      messages: [...session.messages, { ...message, ts }],
    };
    sessionPath = chatWriteSession(zhiDir, session);
  };

  const run = async (
    text: string,
    ui: ChatTurnUi,
  ): Promise<"quit" | "continue"> => {
    const parsed = chatParseSlashCommand(text);
    if (parsed.kind === "quit") return "quit";
    if (parsed.kind === "unknown") {
      const usage =
        /^\/tool\b/i.test(text)
          ? "[zhi-ai chat] usage: /tool <tool_call_id> <content>"
          : /^\/developer\b/i.test(text)
            ? "[zhi-ai chat] usage: /developer <content>"
            : "[zhi-ai chat] usage: /system <content>";
      ui.error(usage);
      return "continue";
    }
    if (parsed.kind === "system" || parsed.kind === "developer") {
      append({ role: parsed.kind, content: parsed.content });
      ui.system(parsed.content);
      return "continue";
    }
    if (parsed.kind === "tool") {
      append({
        role: "tool",
        content: parsed.content,
        toolCallId: parsed.toolCallId,
      });
      ui.system(parsed.content);
      return "continue";
    }

    const message = parsed.content;
    if (message === "") return "continue";

    if (
      !wizardDone &&
      ui.askSystem !== undefined &&
      !session.messages.some((m) => m.role === "system")
    ) {
      wizardDone = true;
      const systemContent = await ui.askSystem(message);
      if (systemContent !== undefined && systemContent.trim() !== "") {
        const content = systemContent.trim();
        append({ role: "system", content });
        ui.system(content);
      }
    }

    ui.user(message);
    append({ role: "user", content: message });

    ui.setLoading(true);
    try {
      for (let round = 0; ; round += 1) {
        let result: ChatCompletionResult;
        try {
          result = await chatComplete(client, model, session.messages);
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          ui.error(`[zhi-ai chat] LLM request failed: ${reason}`);
          exitCode = ExitCode.FAIL;
          return "continue";
        }

        if (result.toolCalls.length === 0) {
          if (result.content.trim() === "") {
            ui.error(`[zhi-ai chat] empty response from ${model}`);
            exitCode = ExitCode.FAIL;
            return "continue";
          }
          append({ role: "assistant", content: result.content });
          ui.setLoading(false);
          ui.assistant(result.content);
          return "continue";
        }

        append({
          role: "assistant",
          content: result.content,
          toolCalls: result.toolCalls,
        });
        ui.setLoading(false);
        if (result.content.trim() !== "") ui.assistant(result.content);

        for (const call of result.toolCalls) {
          const argv = chatToolArgv(call.arguments);
          let output: string;
          if (!chatIsAllowedTool(call.name)) {
            output = `tool not allowed: ${call.name}`;
          } else if (argv === null) {
            output = `invalid tool arguments: expected {"argv": string[]}`;
          } else {
            const allowed =
              ui.confirmTool === undefined
                ? false
                : await ui.confirmTool(call.name, argv);
            if (!allowed) {
              output = "tool call denied";
            } else {
              ui.info(`Tool request: ${call.name} ${argv.join(" ")}`);
              const executed = await chatRunTool(call.name, argv);
              output =
                executed.output === ""
                  ? `[exit ${executed.ok ? "ok" : "error"}]`
                  : executed.output;
            }
          }
          append({ role: "tool", content: output, toolCallId: call.id });
        }

        if (round + 1 >= AI_CHAT_TOOL_MAX_ROUNDS) {
          ui.error(
            `[zhi-ai chat] tool round limit reached (${AI_CHAT_TOOL_MAX_ROUNDS})`,
          );
          exitCode = ExitCode.FAIL;
          return "continue";
        }
        ui.setLoading(true);
      }
    } finally {
      ui.setLoading(false);
    }
  };

  return {
    run,
    getExitCode: () => exitCode,
    getSessionPath: () => sessionPath,
  };
}

// ---------------------------------------------------------------------------
// TTY app (single persistent Ink app, alternate screen, chat.md §6.10)
// ---------------------------------------------------------------------------

/** One visible row in the history region. */
type ChatHistoryItem =
  | { readonly id: number; readonly kind: "user"; readonly text: string }
  | { readonly id: number; readonly kind: "assistant"; readonly text: string }
  | { readonly id: number; readonly kind: "system"; readonly text: string }
  | { readonly id: number; readonly kind: "info"; readonly text: string }
  | { readonly id: number; readonly kind: "error"; readonly text: string };

/** Interactive modal rendered in the footer (one at a time). */
type ChatModal =
  | { readonly kind: "quit" }
  | { readonly kind: "confirm-system"; readonly message: string }
  | { readonly kind: "reference" }
  | { readonly kind: "manual-system" }
  | {
      readonly kind: "confirm-tool";
      readonly name: string;
      readonly argv: readonly string[];
    };

/** Imperative API exposed by the TTY app to the turn runner. */
interface ChatAppApi {
  readonly append: (item: Omit<ChatHistoryItem, "id">) => void;
  readonly setLoading: (loading: boolean) => void;
  readonly askSystem: (message: string) => Promise<string | undefined>;
  readonly askTool: (
    name: string,
    argv: readonly string[],
  ) => Promise<boolean>;
}

interface ChatAppProps {
  readonly onReady: (api: ChatAppApi) => void;
  readonly onSubmit: (text: string) => void;
}

/** Root component: history region on top, fixed footer at the bottom. */
function ChatApp(props: ChatAppProps): ReactElement {
  const { exit } = useApp();
  const size = useWindowSize();
  const [items, setItems] = useState<readonly ChatHistoryItem[]>([]);
  const [input, setInput] = useState("");
  const [inputKey, setInputKey] = useState(0);
  const [popupIndex, setPopupIndex] = useState(0);
  const [popupDismissed, setPopupDismissed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [modal, setModal] = useState<ChatModal | null>(null);

  const nextId = useRef(0);
  const systemResolver = useRef<
    ((content: string | undefined) => void) | null
  >(null);
  const toolResolver = useRef<((allow: boolean) => void) | null>(null);
  const submitRef = useRef(props.onSubmit);
  submitRef.current = props.onSubmit;

  const append = useCallback((item: Omit<ChatHistoryItem, "id">) => {
    const id = nextId.current;
    nextId.current += 1;
    setItems((prev) => [...prev, { ...item, id }]);
  }, []);

  const resetInput = useCallback(() => {
    setInput("");
    setPopupIndex(0);
    setPopupDismissed(false);
    setInputKey((key) => key + 1);
  }, []);

  const resolveSystem = useCallback(
    (content: string | undefined) => {
      const resolve = systemResolver.current;
      systemResolver.current = null;
      setModal(null);
      resolve?.(content);
    },
    [],
  );

  const resolveTool = useCallback((allow: boolean) => {
    const resolve = toolResolver.current;
    toolResolver.current = null;
    setModal(null);
    resolve?.(allow);
  }, []);

  useEffect(() => {
    props.onReady({
      append,
      setLoading,
      askSystem: (message) =>
        new Promise<string | undefined>((resolve) => {
          systemResolver.current = resolve;
          setModal({ kind: "confirm-system", message });
        }),
      askTool: (name, argv) =>
        new Promise<boolean>((resolve) => {
          toolResolver.current = resolve;
          setModal({ kind: "confirm-tool", name, argv });
        }),
    });
    // Show the initial `/quit` MultiSelect once the handler can receive text.
    setModal({ kind: "quit" });
  }, [append, props]);

  const submit = useCallback(
    (value: string) => {
      const text = value.trim();
      resetInput();
      if (text === "") return;
      if (text.toLowerCase() === "/quit") {
        exit();
        return;
      }
      submitRef.current(text);
    },
    [exit, resetInput],
  );

  const options =
    !popupDismissed && input.startsWith("/") && !/\s/.test(input)
      ? AI_CHAT_COMMANDS.filter((command) => command.startsWith(input))
      : [];
  const popupActive = modal === null && !loading && options.length > 0;
  const safeIndex = options.length === 0 ? 0 : popupIndex % options.length;

  useInput((ch, key) => {
    if (key.ctrl === true && ch === "d") {
      if (loading) return;
      if (systemResolver.current !== null) resolveSystem(undefined);
      if (toolResolver.current !== null) resolveTool(false);
      setModal(null);
      exit();
      return;
    }
    if (!popupActive) return;
    if (key.upArrow) {
      setPopupIndex((safeIndex - 1 + options.length) % options.length);
      return;
    }
    if (key.downArrow) {
      setPopupIndex((safeIndex + 1) % options.length);
      return;
    }
    if (key.escape) {
      setPopupDismissed(true);
      return;
    }
    if (key.return) {
      const chosen = options[safeIndex];
      if (chosen === undefined) return;
      setPopupIndex(0);
      if (chosen === "/quit") {
        resetInput();
        exit();
        return;
      }
      setInput(`${chosen} `);
      setInputKey((k) => k + 1);
      return;
    }
    if (key.backspace || key.delete) {
      setInput((prev) => prev.slice(0, -1));
      setPopupIndex(0);
      return;
    }
    if (ch !== "" && !key.ctrl && !key.meta && ch >= " ") {
      setInput((prev) => prev + ch);
      setPopupIndex(0);
    }
  });

  const rows = Math.max(1, size.rows || process.stdout.rows || 24);
  const footerLines =
    (modal === null
      ? 0
      : modal.kind === "quit"
        ? 2
        : modal.kind === "confirm-system"
          ? 3
          : modal.kind === "reference"
            ? AI_CHAT_SYSTEM_REFERENCES.length + 2
            : modal.kind === "manual-system"
              ? 2
              : 4) +
    (loading ? 1 : 0) +
    1 +
    (popupActive ? options.length + 1 : 0);
  // shortcut: history clipping counts logical items, not wrapped lines; good
  // enough until long Markdown lines need exact visible-height measurement.
  const visibleItems = items.slice(-Math.max(1, rows - footerLines));

  return createElement(
    Box,
    { flexDirection: "column", height: rows },
    createElement(
      Box,
      {
        flexDirection: "column",
        flexGrow: 1,
        overflow: "hidden",
        justifyContent: "flex-end",
      },
      ...visibleItems.map((item) => {
        if (item.kind === "info") {
          return createElement(
            Text,
            { key: item.id, dimColor: true },
            item.text,
          );
        }
        if (item.kind === "error") {
          return createElement(Text, { key: item.id, color: "red" }, item.text);
        }
        if (item.kind === "user") {
          return createElement(
            Box,
            { key: item.id, flexDirection: "column", marginBottom: 1 },
            createElement(Text, { dimColor: true }, "❯"),
            createElement(Markdown, null, dedent(item.text)),
          );
        }
        if (item.kind === "system") {
          return createElement(
            Box,
            { key: item.id, flexDirection: "column", marginBottom: 1 },
            createElement(Text, { dimColor: true }, "system:"),
            createElement(Markdown, null, dedent(item.text)),
          );
        }
        return createElement(
          Box,
          { key: item.id, flexDirection: "column", marginBottom: 1 },
          createElement(Markdown, null, dedent(item.text)),
        );
      }),
    ),
    createElement(
      Box,
      { flexShrink: 0, flexDirection: "column" },
      ...(modal === null
        ? []
        : [
            chatRenderModal(modal, {
              onContinue: () => setModal(null),
              onNeedReference: () => setModal({ kind: "reference" }),
              onManual: () => setModal({ kind: "manual-system" }),
              onSystem: resolveSystem,
              onTool: resolveTool,
              onQuit: exit,
            }),
          ]),
      loading ? createElement(Spinner, { key: "spinner" }) : null,
      popupActive
        ? createElement(
            Box,
            { key: "popup", flexDirection: "column" },
            ...options.map((command, index) =>
              createElement(
                Text,
                { key: command, dimColor: index !== safeIndex },
                `${index === safeIndex ? "❯" : " "} ${command}`,
              ),
            ),
            createElement(
              Text,
              { dimColor: true },
              "  ↑/↓ navigate · Enter select · Esc close",
            ),
          )
        : null,
      modal === null
        ? createElement(
            Box,
            { key: "input" },
            createElement(Text, null, AI_CHAT_PROMPT),
            popupActive
              ? createElement(Text, null, input)
              : createElement(TextInput, {
                  key: `input-${inputKey}`,
                  isDisabled: loading,
                  defaultValue: input,
                  onChange: (value: string) => {
                    setInput(value);
                    setPopupIndex(0);
                    setPopupDismissed(false);
                  },
                  onSubmit: submit,
                }),
          )
        : null,
    ),
  );
}

/** Modal callbacks injected into the modal renderer. */
interface ChatModalActions {
  readonly onContinue: () => void;
  readonly onNeedReference: () => void;
  readonly onManual: () => void;
  readonly onSystem: (content: string | undefined) => void;
  readonly onTool: (allow: boolean) => void;
  readonly onQuit: () => void;
}

/** Renders the active modal using @inkjs/ui components. */
function chatRenderModal(
  modal: ChatModal,
  actions: ChatModalActions,
): ReactElement {
  if (modal.kind === "quit") {
    return createElement(
      Box,
      { key: "modal-quit", flexDirection: "column" },
      createElement(
        Text,
        { dimColor: true },
        "Session — space selects /quit, Enter continues to write a message",
      ),
      createElement(MultiSelect, {
        options: AI_CHAT_QUIT_OPTIONS.map((option) => ({ ...option })),
        onSubmit: (values: string[]) => {
          if (values.includes("/quit")) actions.onQuit();
          else actions.onContinue();
        },
      }),
    );
  }
  if (modal.kind === "confirm-system") {
    return createElement(
      Box,
      { key: "modal-confirm-system", flexDirection: "column" },
      createElement(
        Text,
        null,
        `Apakah pesan ini sudah sesuai? ${modal.message}`,
      ),
      createElement(Select, {
        options: [
          { label: "Ya", value: "yes" },
          { label: "Belum", value: "no" },
        ],
        onChange: (value: string) => {
          if (value === "yes") actions.onSystem(undefined);
          else actions.onNeedReference();
        },
      }),
    );
  }
  if (modal.kind === "reference") {
    return createElement(
      Box,
      { key: "modal-reference", flexDirection: "column" },
      createElement(Text, null, "Pilih referensi system:"),
      createElement(Select, {
        options: [
          ...AI_CHAT_SYSTEM_REFERENCES.map((ref) => ({
            label: ref.label,
            value: ref.value,
          })),
          { label: "Manual…", value: "__manual__" },
        ],
        visibleOptionCount: AI_CHAT_SYSTEM_REFERENCES.length + 1,
        onChange: (value: string) => {
          if (value === "__manual__") {
            actions.onManual();
            return;
          }
          const ref = AI_CHAT_SYSTEM_REFERENCES.find(
            (candidate) => candidate.value === value,
          );
          if (ref !== undefined) actions.onSystem(ref.content);
        },
      }),
    );
  }
  if (modal.kind === "manual-system") {
    return createElement(
      Box,
      { key: "modal-manual", flexDirection: "column" },
      createElement(Text, null, "Tulis system prompt:"),
      createElement(TextInput, {
        placeholder: "Kamu adalah asisten ...",
        onSubmit: (value: string) => {
          if (value.trim() !== "") actions.onSystem(value);
        },
      }),
    );
  }
  return createElement(
    Box,
    { key: "modal-tool", flexDirection: "column" },
    createElement(
      Text,
      null,
      `Tool request: ${modal.name} ${modal.argv.join(" ")}`,
    ),
    createElement(
      Text,
      { dimColor: true },
      "Space toggles · Enter submits · empty selection denies",
    ),
    createElement(MultiSelect, {
      options: [
        { label: "Allow", value: "allow" },
        { label: "Deny", value: "deny" },
      ],
      onSubmit: (values: string[]) => actions.onTool(values.includes("allow")),
    }),
  );
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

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
    console.error(
      "[zhi-ai chat] ai config missing in .zhi.json — run `zhi-ai init` first",
    );
    return ExitCode.ENV_GUARD;
  }
  const { baseUrl, model } = manifest.ai;

  const zhiDir = ensureZhiDir(process.cwd());
  if (zhiDir === undefined) {
    console.error("[zhi-ai chat] no project root found for .zhi/");
    return ExitCode.ENV_GUARD;
  }

  const client = new OpenAI({
    baseURL: baseUrl,
    apiKey,
    timeout: AI_CHAT_TIMEOUT_MS,
    maxRetries: 0,
  });
  const runner = chatCreateRunner(zhiDir, client, model);

  const isTty =
    process.stdin.isTTY === true && process.stdout.isTTY === true;

  if (!isTty) {
    const ui: ChatTurnUi = {
      user: () => undefined,
      assistant: (text) => console.log(text),
      system: () => undefined,
      info: () => undefined,
      error: (text) => console.error(text),
      setLoading: () => undefined,
    };
    const rl = createInterface({
      input: process.stdin,
      output: process.stdout,
      terminal: false,
    });
    try {
      for await (const rawLine of rl) {
        const text = rawLine.trim();
        if (text === "") continue;
        const outcome = await runner.run(text, ui);
        if (outcome === "quit") break;
      }
    } finally {
      rl.close();
    }
  } else {
    let api: ChatAppApi | null = null;
    const app = render(
      createElement(ChatApp, {
        onReady: (ready) => {
          api = ready;
        },
        onSubmit: (text) => {
          const current = api;
          if (current === null) return;
          const ui: ChatTurnUi = {
            user: (value) => current.append({ kind: "user", text: value }),
            assistant: (value) =>
              current.append({ kind: "assistant", text: value }),
            system: (value) => current.append({ kind: "system", text: value }),
            info: (value) => current.append({ kind: "info", text: value }),
            error: (value) => current.append({ kind: "error", text: value }),
            setLoading: current.setLoading,
            askSystem: current.askSystem,
            confirmTool: current.askTool,
          };
          void runner.run(text, ui).then((outcome) => {
            if (outcome === "quit") app.unmount();
          });
        },
      }),
      {
        stdin: process.stdin,
        stdout: process.stdout,
        stderr: process.stderr,
        interactive: true,
        alternateScreen: true,
        exitOnCtrlC: true,
        patchConsole: false,
      },
    );
    await app.waitUntilExit();
  }

  const sessionPath = runner.getSessionPath();
  if (sessionPath !== undefined) {
    console.error(`[zhi-ai chat] session saved: ${sessionPath}`);
  }
  return runner.getExitCode();
}
