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
} from "./constants/shared/command-flag-matrix.js";
import type { CommandBaseName } from "./constants/shared/commands.js";
import type { FlagBaseName } from "./constants/shared/flags.js";
import type { CommandFlagEntry } from "./types/shared/command-flag.js";
import { ExitCode } from "./constants/shared/exit-codes.js";
import { resolveHandler } from "./functions/shared/resolvers.js";
import { parseFlags } from "./functions/shared/parse-flags.js";
import { appendLog } from "./functions/commands/log.js";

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
        `\n  Usage: zhi-cli [command] [--dry-run] [--force]`,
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

function formatFlag(
  flag: string,
  entry: Omit<CommandFlagEntry<FlagBaseName>, "flag">,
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
 * Print help. When `command` is given, show only that command's flag
 * details; otherwise list every command (no flags).
 */
function printHelp(command?: string): void {
  const lines: string[] = [
    "zhi-cli — Zhi System CLI",
    "",
    "Usage:",
    "  zhi-cli <command> [options]",
  ];

  if (command !== undefined) {
    const combo =
      COMMAND_FLAG_MATRIX[command as CommandBaseName];
    if (combo === undefined) {
      console.log(`No help found for command "${command}".`);
      return;
    }
    lines.push(`zhi-cli ${displayKey(command)} [options]`);
    lines.push("");
    lines.push(combo.description);
    lines.push("");
    lines.push("Flags:");
    for (const [flag, entry] of Object.entries(combo.flags)) {
      if (entry === undefined) continue;
      lines.push(formatFlag(flag, entry));
    }
    console.log(lines.join("\n"));
    return;
  }

  lines.push("");
  lines.push("Commands:");
  lines.push("  (none)        Show this help");
  lines.push("  help          Show this help");
  lines.push("  version       Show version");

  for (const [name, combo] of Object.entries(COMMAND_FLAG_MATRIX)) {
    lines.push(`  ${displayKey(name).padEnd(16)} ${combo.description}`);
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
    // (docs/id/cli/proposals/commands/log.md). A logging failure must never change the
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
