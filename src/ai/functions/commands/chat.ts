/**
 * `zhi-ai` domain — handler for `zhi-ai chat` (one-shot LLM chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 *
 * Sends one `--text` prompt to the OpenAI-compatible endpoint configured
 * by `zhi-ai init` (`.zhi.json` ai.{baseUrl,model} + `.env` AI_API_KEY)
 * and prints the assistant response. Read-only: no state is written.
 */

import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import { AI_API_KEY_ENV } from "../../constants/commands/init.js";
import { AI_CHAT_TIMEOUT_MS } from "../../constants/commands/chat.js";
import { findProjectRoot } from "../../../cli/functions/shared/ensure-zhi-dir.js";
import { resolverFlags } from "../../../cli/functions/shared/resolvers.js";
import type { ZhiManifest } from "../../../cli/types/shared/manifest.js";

interface ChatFlags {
  readonly text: string | undefined;
  readonly unknown: readonly string[];
}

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
 * Handler for `zhi-ai chat` — one-shot prompt → one assistant response
 * (chat.md §3: exit 0 ok, 1 LLM fail/empty, 2 bad args, 3 env not ready).
 *
 * @param argv - arguments after the `chat` action
 * @returns the exit code for the run
 */
export async function chatHandle(
  argv: readonly string[],
): Promise<ExitCode> {
  const parsed = chatParseArgs(argv);
  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi-ai chat] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-ai chat --text "<prompt>"`,
    );
    return ExitCode.USAGE;
  }
  const text = parsed.text;
  if (text === undefined || text === "") {
    console.error(
      `[zhi-ai chat] --text is required.` +
        `\n  Usage: zhi-ai chat --text "<prompt>"`,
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

  try {
    const client = new OpenAI({
      baseURL: baseUrl,
      apiKey,
      timeout: AI_CHAT_TIMEOUT_MS,
      maxRetries: 0,
    });
    const response = await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: text }],
    });
    const content = response.choices[0]?.message?.content ?? "";
    if (content.trim() === "") {
      console.error(`[zhi-ai chat] empty response from ${model}`);
      return ExitCode.FAIL;
    }
    console.log(content);
    return ExitCode.OK;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error(`[zhi-ai chat] LLM request failed: ${reason}`);
    return ExitCode.FAIL;
  }
}

/**
 * Parses `zhi-ai chat --text "<prompt>"` via the shared `resolverFlags`.
 *
 * @param argv - arguments after the `chat` action
 * @returns the parsed `--text` value and unknown tokens
 */
export function chatParseArgs(argv: readonly string[]): ChatFlags {
  const parsed = resolverFlags(argv);
  return {
    text: parsed.values.text,
    unknown: parsed.unknown,
  };
}
