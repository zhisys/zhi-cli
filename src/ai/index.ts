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
import type { CommandFlagEntry } from "../cli/types/shared/command-flag.js";
import type { AiFlagBaseName } from "./constants/shared/flags.js";
import {
  AI_COMMAND_HANDLER_EXPORTS,
  type AiCommandBaseName,
} from "./constants/shared/commands.js";
import { AI_COMMAND_FLAG_MATRIX } from "./constants/shared/command-flag-matrix.js";
import { AI_MODULES } from "./constants/shared/modules.js";
import type { Handler } from "../cli/functions/shared/resolvers.js";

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
// Help (driven by `AI_COMMAND_FLAG_MATRIX`)
// ---------------------------------------------------------------------------

/**
 * Format one flag entry of `AI_COMMAND_FLAG_MATRIX` for help output.
 * (Same shape as `formatFlag` in `src/cli/index.ts`.)
 */
function formatAiFlag(
  flag: string,
  entry: Omit<CommandFlagEntry<AiFlagBaseName>, "flag">,
): string {
  const label = `--${flag}`;
  const tail =
    entry.comingFlag !== undefined
      ? `[coming: ${entry.comingFlag}]`
      : entry.note !== undefined
        ? entry.note
        : "";
  return tail ? `  ${label}  ${tail}` : `  ${label}`;
}

/**
 * Print help. When `action` is given, show only that action's flag
 * details (from `AI_COMMAND_FLAG_MATRIX`); otherwise list every action.
 */
function printAiHelp(action?: string): void {
  const lines: string[] = [
    "zhi-ai — Zhi AI Domain CLI (@zhisystem/zhi-ai)",
    "",
    "Usage:",
    "  zhi-ai <action> [flags]",
  ];

  if (action !== undefined) {
    const combo = AI_COMMAND_FLAG_MATRIX[action as AiCommandBaseName];
    if (combo === undefined) {
      console.log(`No help found for action "${action}".`);
      return;
    }
    lines.push(`zhi-ai ${action} [flags]`);
    lines.push("");
    lines.push(combo.description);
    lines.push("");
    lines.push("Flags:");
    for (const [flag, entry] of Object.entries(combo.flags)) {
      if (entry === undefined) continue;
      lines.push(formatAiFlag(flag, entry));
    }
    console.log(lines.join("\n"));
    return;
  }

  lines.push("");
  lines.push("Actions:");
  lines.push("  (none)        Show this help");
  lines.push("  help          Show this help");
  lines.push("  version       Show version");
  for (const [name, combo] of Object.entries(AI_COMMAND_FLAG_MATRIX)) {
    lines.push(
      `  ${name.padEnd(12)} ${combo.description}`,
    );
  }

  console.log(lines.join("\n"));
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

  switch (action) {
    case undefined:
      printAiHelp(undefined);
      return 0;
    case "help": {
      const sub = actionArgs[0] as string | undefined;
      printAiHelp(sub);
      return 0;
    }
    case "--help":
    case "-h":
      printAiHelp(undefined);
      return 0;
    case "version":
    case "--version": {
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
      const code = await handler(actionArgs);
      return code;
    }
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error("[zhi-ai] Unexpected error:", err);
    process.exitCode = ExitCode.FAIL;
  });
