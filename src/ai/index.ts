#!/usr/bin/env node
/**
 * zhi-ai — CLI entry point (domain `@zhisystem/zhi-ai`).
 *
 * Usage:
 *   zhi-ai <init|test> [flags]
 *
 *   zhi-ai init [--folder <dir>] [--print] [--json] [--save]
 *   zhi-ai test [--print] [--json] [--save]
 *
 * Dispatch strategy (mirror of `src/cli/index.ts`, Fix #42):
 *   1. Find the first positional arg (the action name, if any).
 *   2. Everything *after* the action is handed to its handler untouched
 *      (handlers parse their own args via the shared `resolverFlags`).
 *   3. Handler resolution is data-driven: `AI_COMMAND_FLAG_MATRIX`
 *      (`constants/shared/command-flag-matrix.js`) + `AI_MODULES`
 *      (`constants/shared/modules.js`) + `AI_COMMAND_HANDLER_EXPORTS`
 *      — no per-action `case` branches in this file.
 *
 * Proposal: docs/id/ai/proposals/commands/{init,test}.md
 */

import process from "node:process";
import { ExitCode } from "../cli/constants/shared/exit-codes.js";
import {
  AI_COMMAND_HANDLER_EXPORTS,
  type AiCommandBaseName,
} from "./constants/shared/commands.js";
import { AI_COMMAND_FLAG_MATRIX } from "./constants/shared/command-flag-matrix.js";
import { AI_MODULES } from "./constants/shared/modules.js";
import type { Handler } from "../cli/functions/shared/resolvers.js";
import {
  handleAiHelpCommand,
  handleAiHelpFlag,
} from "./functions/flags/help.js";
import { isDirectRun } from "../cli/functions/shared/is-main.js";

// ---------------------------------------------------------------------------
// Handler resolution (data-driven; mirror of `resolveHandler` in
// `src/cli/functions/shared/resolvers.js` but driven by the `ai` domain
// constants — `src/ai/*` imports from `src/cli/*`, never duplicates).
// ---------------------------------------------------------------------------

/**
 * Resolve an AI action to its handler: pull the module from the static
 * table in `constants/shared/modules.js`, read the handler export name
 * from `AI_COMMAND_HANDLER_EXPORTS`, and look it up on the module.
 * Returns `undefined` when the action is unknown.
 */
function resolveAiHandler(action: string): Handler | undefined {
  const exportName = (
    AI_COMMAND_HANDLER_EXPORTS as Record<string, string>
  )[action];
  if (exportName === undefined) {
    return undefined;
  }
  const mod = AI_MODULES[action as AiCommandBaseName] as
    | Record<string, unknown>
    | undefined;
  if (mod === undefined) return undefined;
  const handler = mod[exportName] as Handler | undefined;
  return typeof handler === "function" ? handler : undefined;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  const rawArgs = process.argv.slice(2);

  // First positional = action name; everything after it → handler args.
  const actionIndex = rawArgs.findIndex((arg) => !arg.startsWith("-"));
  const action: string | undefined =
    actionIndex === -1 ? undefined : (rawArgs[actionIndex] as string);
  const actionArgs =
    actionIndex === -1 ? [] : rawArgs.slice(actionIndex + 1);
  const globalArgs =
    actionIndex === -1 ? rawArgs : rawArgs.slice(0, actionIndex);

  // `zhi-ai --help <action>` — global help before the action.
  if (globalArgs.includes("--help") || globalArgs.includes("-h")) {
    return handleAiHelpCommand(action === undefined ? [] : [action, ...actionArgs]);
  }
  // Global `--version` / `-v` wins even when an action follows.
  if (globalArgs.includes("--version") || globalArgs.includes("-v")) {
    console.log("zhi-ai (development build)");
    return 0;
  }

  switch (action) {
    case undefined:
      return handleAiHelpCommand([]);
    case "help": {
      return handleAiHelpCommand(actionArgs);
    }
    case "--help":
    case "-h":
      return handleAiHelpCommand([]);
    case "version":
    case "--version":
    case "-v": {
      console.log("zhi-ai (development build)");
      return 0;
    }
    default: {
      const handler = resolveAiHandler(action);
      if (handler === undefined) {
        const known = Object.keys(AI_COMMAND_FLAG_MATRIX).join("|");
        console.error(`[zhi-ai] Unknown action: "${action}"`);
        console.error(`  Usage: zhi-ai <${known}> [flags]`);
        return ExitCode.USAGE;
      }
      // `zhi-ai <action> --help` / `-h` — print usage and skip the action.
      const helpCode = handleAiHelpFlag(actionArgs, action);
      if (helpCode !== undefined) return helpCode;
      const code = await handler(actionArgs);
      return code;
    }
  }
}

if (isDirectRun(import.meta.url)) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      console.error("[zhi-ai] Unexpected error:", err);
      process.exitCode = ExitCode.FAIL;
    });
}
