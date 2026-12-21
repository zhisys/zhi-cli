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
import { COMMAND_FLAG_MATRIX } from "../constants/shared/commands.js";
import { ExitCode } from "../constants/shared/exit-codes.js";
import { parseFlags } from "../functions/shared/parse-flags.js";
import { appendLog } from "../functions/commands/log.js";
import { handleAuditFunctions } from "./commands/audit-functions.js";
import { handleDoctor } from "./commands/doctor.js";
import { handleHealth } from "./commands/health.js";
import { handleInit } from "./commands/init.js";
import { handleLog } from "./commands/log.js";
import { handleScanFile } from "./commands/scan-file.js";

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
    case "-h":
      printHelp();
      return ExitCode.OK;
    case "version":
    case "--version":
      console.log("zhi-cli (development build)");
      return ExitCode.OK;
    case "log":
      return handleLog(subcommandArgs);
    case "scan:file":
      return handleScanFile(subcommandArgs);
    case "doctor":
      return handleDoctor(subcommandArgs);
    case "health":
      return handleHealth(subcommandArgs);
    case "init":
      return handleInit(subcommandArgs);
    case "audit:functions":
      return handleAuditFunctions(subcommandArgs);
    default:
      console.error(`[zhi] Unknown command: "${subcommand}"`);
      return ExitCode.USAGE;
  }
}

/**
 * One-line description per subcommand, keyed by `cli/commands/` file
 * base name (the same names used in `COMMAND_FLAG_MATRIX.command`).
 */
const COMMAND_DESCRIPTIONS: Record<string, string> = {
  "log": "Show recorded command history (see .zhi/log.json)",
  "scan-file": "Scan for .ts/.tsx files (or --ext …) in the project",
  "doctor": "Diagnose the environment (Node, build tooling, layout)",
  "health": "Verify src/ structure against docs/id/src-structure.md",
  "init": "Scaffold per-project zhi state (.zhi.json, .zhi/, .gitignore, CHANGELOG_FIXES.md)",
  "audit-functions": "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi scan:file)",
};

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

function printHelp(): void {
  const lines: string[] = [
    "zhi — Zhi System CLI",
    "",
    "Usage:",
    "  zhi <command> [options]",
    "",
    "Commands:",
    "  (none)        Show this help",
    "  help          Show this help",
    "  version       Show version",
  ];

  for (const combo of COMMAND_FLAG_MATRIX) {
    const displayKey =
      combo.command === "audit-functions" ? "audit:functions"
      : combo.command === "scan-file" ? "scan:file"
      : combo.command;
    const desc = COMMAND_DESCRIPTIONS[combo.command];
    lines.push(`  ${displayKey.padEnd(16)} ${desc ?? ""}`);

    const flags = combo.flags;
    if (flags.length > 0) {
      lines.push("");
      for (const entry of flags) {
        lines.push(formatFlag(entry));
      }
    }
  }

  console.log(lines.join("\n"));
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

main()
  .then((code) => {
    // Best-effort: record this invocation in the per-project history
    // (docs/id/commands/log.md). A logging failure must never change the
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
