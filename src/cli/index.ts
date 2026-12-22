#!/usr/bin/env node
/**
 * zhi-cli — CLI entry point.
 *
 * Usage:
 *   zhi [command] [options]
 *
 * Options:
 *   --dry-run   Show what would be done without executing
 *   --force     Override safety guards (use with caution)
 *
 * Dispatch strategy:
 *   1. Find the first positional arg (the subcommand name, if any).
 *   2. Everything *after* the subcommand is handed to its handler
 *      untouched (handlers parse their own args).
 *   3. Everything *before* the subcommand (global flags) is validated
 *      via parseFlags() — unknown global flags → USAGE error.
 */

import process from "node:process";
import {
  COMMAND_FLAG_MATRIX,
  COMMAND_HANDLER_EXPORTS,
} from "../constants/shared/commands.js";
import type { CommandBaseName } from "../constants/shared/commands.js";
import { ExitCode } from "../constants/shared/exit-codes.js";
import { parseFlags } from "../functions/shared/parse-flags.js";

// Static import table: command base name → its module. `cli/` may import
// `functions/*` (rule §4), but `constants/` may not — so the module→export
// wiring lives here, resolved by name via COMMAND_HANDLER_EXPORTS.
// Each command module exports exactly one handler (see run field docs).
import * as createCommandModule from "../functions/commands/create-command.js";
import * as createFlagModule from "../functions/commands/create-flag.js";
import * as doctorModule from "../functions/commands/doctor.js";
import * as healthModule from "../functions/commands/health.js";
import * as initModule from "../functions/commands/init.js";
import * as logModule from "../functions/commands/log.js";
import * as tsFunctionsModule from "../functions/commands/ts-functions.js";
import * as tsScanModule from "../functions/commands/ts-scan.js";
import * as aiModule from "../functions/commands/ai.js";
import { appendLog } from "../functions/commands/log.js";

type Handler = (a: readonly string[]) => Promise<ExitCode>;

// Partial, not full Record: `zhi create-command` can add new base names to
// COMMAND_BASE_NAMES at runtime (writing commands.ts), but the static
// import table here is built at compile time. A scaffolded command has
// no entry until the user adds its import + rebuilds — `resolveHandler`
// returns undefined for missing modules → "Unknown command" until then.
const MODULES: Partial<Record<CommandBaseName, unknown>> = {
  "create-command": createCommandModule,
  "create-flag": createFlagModule,
  doctor: doctorModule,
  health: healthModule,
  init: initModule,
  log: logModule,
  "ts-functions": tsFunctionsModule,
  "ts-scan": tsScanModule,
  ai: aiModule,
};

/**
 * Resolve a subcommand to its handler: pull the module from the static table,
 * read the handler export name from COMMAND_HANDLER_EXPORTS, and look it up
 * on the module. Returns undefined when the command is unknown.
 */
function resolveHandler(command: string): Handler | undefined {
  const exportName = (
    COMMAND_HANDLER_EXPORTS as Record<string, string>
  )[command];
  if (exportName === undefined) {
    return undefined;
  }
  const mod = MODULES[command as CommandBaseName] as
    | Record<string, unknown>
    | undefined;
  if (mod === undefined) return undefined;
  const handler = mod[exportName] as Handler | undefined;
  return typeof handler === "function" ? handler : undefined;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<ExitCode> {
  const rawArgs = process.argv.slice(2);

  // First positional = subcommand name; everything before it is global.
  const subcommandIndex = rawArgs.findIndex((arg) => !arg.startsWith("-"));
  const subcommand: string | undefined =
    subcommandIndex === -1 ? undefined : rawArgs[subcommandIndex];
  const globalArgs =
    subcommandIndex === -1 ? rawArgs : rawArgs.slice(0, subcommandIndex);
  const subcommandArgs =
    subcommandIndex === -1 ? [] : rawArgs.slice(subcommandIndex + 1);

  // Validate global flags only.
  const globalFlags = parseFlags(globalArgs);
  if (globalFlags.unknown.length > 0) {
    console.error(
      `[zhi] Unknown option(s): ${globalFlags.unknown.join(", ")}` +
        `\n  Usage: zhi [command] [--dry-run] [--force]`,
    );
    return ExitCode.USAGE;
  }

  switch (subcommand) {
    case undefined:
      printHelp();
      return ExitCode.OK;
    case "help":
    case "--help":
    case "-h": {
      const sub = subcommand === "help" ? subcommandArgs[0] : undefined;
      printHelp(sub);
      return ExitCode.OK;
    }
    case "version":
    case "--version":
      console.log("zhi-cli (development build)");
      return ExitCode.OK;
    default: {
      if (subcommand === undefined) {
        printHelp();
        return ExitCode.OK;
      }
      const handler = resolveHandler(subcommand);
      if (handler === undefined) {
        console.error(`[zhi] Unknown command: "${subcommand}"`);
        return ExitCode.USAGE;
      }
      return handler(subcommandArgs);
    }
  }
}

function formatFlag(entry: (typeof COMMAND_FLAG_MATRIX)[number]["flags"][number]): string {
  if (entry.flag === null) {
    // Unavailable flag — bullet + note explaining why.
    return `  – ${entry.note}`;
  }
  const label = `--${entry.flag}`;
  const tail =
    entry.comingFlag !== undefined
      ? `[coming: ${entry.comingFlag}]`
      : entry.note !== undefined
        ? entry.note
        : "";
  return tail ? `  ${label}  ${tail}` : `  ${label}`;
}

/**
 * Print help. When `command` is given, show only that command's flag
 * details; otherwise list every command (no flags).
 */
function printHelp(command?: string): void {
  const lines: string[] = [
    "zhi — Zhi System CLI",
    "",
    "Usage:",
    "  zhi <command> [options]",
  ];

  if (command !== undefined) {
    const combo = COMMAND_FLAG_MATRIX.find(
      (c) => c.command === command || displayKey(c.command) === command,
    );
    if (combo === undefined) {
      console.log(`No help found for command "${command}".`);
      return;
    }
    lines.push(`zhi ${displayKey(combo.command)} [options]`);
    lines.push("");
    lines.push(combo.description);
    lines.push("");
    lines.push("Flags:");
    for (const entry of combo.flags) {
      lines.push(formatFlag(entry));
    }
    console.log(lines.join("\n"));
    return;
  }

  lines.push("");
  lines.push("Commands:");
  lines.push("  (none)        Show this help");
  lines.push("  help          Show this help");
  lines.push("  version       Show version");

  for (const combo of COMMAND_FLAG_MATRIX) {
    lines.push(`  ${displayKey(combo.command).padEnd(16)} ${combo.description}`);
  }

  console.log(lines.join("\n"));
}

/**
 * Pass through the subcommand name for help output. Since Fix #18,
 * the CLI subcommand name matches the module base name directly
 * (`ts-scan`, `ts-functions`) — no mapping needed.
 */
function displayKey(command: string): string {
  return command;
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

main()
  .then((code) => {
    // Best-effort: record this invocation in the per-project history
    // (docs/id/proposals/commands/log.md). A logging failure must never change the
    // command's own exit code.
    const rawArgs = process.argv.slice(2);
    const command = rawArgs.find((arg) => !arg.startsWith("-")) ?? "";
    const rest = rawArgs.filter((arg) => arg !== command && !arg.startsWith("-"));
    const trailingFlags = rawArgs.filter((arg) => arg.startsWith("-"));
    try {
      appendLog({
        cmd: command,
        args: [...rest, ...trailingFlags],
        ts: new Date().toISOString(),
        exit: code,
      });
    } catch (err) {
      console.error(
        `[zhi] could not record command history (ignored): ${String(err)}`,
      );
    }
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(`[zhi] Unexpected error:`, err);
    process.exitCode = ExitCode.FAIL;
  });
