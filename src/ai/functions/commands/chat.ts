/**
 * `zhi-ai` domain — handler for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 *
 * Starts a new session, reads prompts from stdin until `exit`/`quit`/EOF,
 * sends the full conversation to the OpenAI-compatible endpoint configured
 * by `zhi-ai init`, and persists every turn to
 * `.zhi/ai-chat-sessions/<id>.json` (id from `createId()`).
 */

import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import OpenAI, { APIConnectionTimeoutError } from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import { AI_API_KEY_ENV } from "../../constants/commands/init.js";
import {
  AI_CHAT_EXIT_COMMANDS,
  AI_CHAT_LOADING_TEXT,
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

/**
 * Calls the LLM, retrying timeouts up to `AI_CHAT_TIMEOUT_RETRIES` times
 * (chat.md §6.5).
 *
 * @param client - configured OpenAI client
 * @param model - model name
 * @param messages - full session history
 * @returns assistant content
 */
export async function chatComplete(
  client: OpenAI,
  model: string,
  messages: readonly AiChatMessage[],
): Promise<string> {
  const maxAttempts = 1 + AI_CHAT_TIMEOUT_RETRIES;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await client.chat.completions.create({
        model,
        messages: chatLlmMessages(messages),
      });
      return response.choices[0]?.message?.content ?? "";
    } catch (err) {
      if (!chatIsTimeout(err) || attempt >= maxAttempts) throw err;
    }
  }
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
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: isTty,
  });
  if (isTty) {
    rl.setPrompt(AI_CHAT_PROMPT);
    rl.prompt();
  } else {
    console.error(`[zhi-ai chat] session ${session.id} — type exit or quit to end`);
  }

  let exitCode: ExitCode = ExitCode.OK;
  try {
    for await (const rawLine of rl) {
      const text = rawLine.trim();
      if (text === "") {
        if (isTty) rl.prompt();
        continue;
      }
      if (
        (AI_CHAT_EXIT_COMMANDS as readonly string[]).includes(
          text.toLowerCase(),
        )
      ) {
        break;
      }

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

      if (isTty) process.stderr.write(AI_CHAT_LOADING_TEXT);
      try {
        const content = await chatComplete(client, model, session.messages);
        if (content.trim() === "") {
          console.error(`[zhi-ai chat] empty response from ${model}`);
          exitCode = ExitCode.FAIL;
        } else {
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
          console.log(content);
        }
      } catch (err) {
        const reason = err instanceof Error ? err.message : String(err);
        console.error(`[zhi-ai chat] LLM request failed: ${reason}`);
        exitCode = ExitCode.FAIL;
      } finally {
        if (isTty) process.stderr.write("\r\x1b[K");
      }

      if (isTty) rl.prompt();
    }
  } finally {
    rl.close();
  }

  if (sessionPath !== undefined) {
    console.error(`[zhi-ai chat] session saved: ${sessionPath}`);
  }
  return exitCode;
}
