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
 *   --print     Print output to stdout without side effects
 */

import process from "node:process";
import { ExitCode } from "../constants/exit-codes.js";

// ---------------------------------------------------------------------------
// Flag parsing (strict, no external deps)
// ---------------------------------------------------------------------------

interface CliFlags {
  dryRun: boolean;
  force: boolean;
  print: boolean;
  command: string | undefined;
  unknown: string[];
}

function parseFlags(argv: readonly string[]): CliFlags {
  const flags: CliFlags = {
    dryRun: false,
    force: false,
    print: false,
    command: undefined,
    unknown: [],
  };

  for (const arg of argv) {
    switch (arg) {
      case "--dry-run":
        flags.dryRun = true;
        break;
      case "--force":
        flags.force = true;
        break;
      case "--print":
        flags.print = true;
        break;
      case "--version":
      case "-v":
        flags.command = "version";
        break;
      case "--help":
      case "-h":
        flags.command = "help";
        break;
      default:
        if (flags.command === undefined && !arg.startsWith("-")) {
          flags.command = arg;
        } else if (arg.startsWith("-")) {
          flags.unknown.push(arg);
        } else {
          flags.unknown.push(arg);
        }
        break;
    }
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  const flags = parseFlags(process.argv.slice(2));

  // Unknown flags → USAGE error
  if (flags.unknown.length > 0) {
    console.error(
      `[zhi] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi [command] [--dry-run] [--force] [--print]`,
    );
    return ExitCode.USAGE;
  }

  switch (flags.command) {
    case undefined:
      printHelp();
      return ExitCode.OK;
    case "help":
    case "--help":
    case "-h":
      printHelp();
      return ExitCode.OK;
    case "--version":
    case "version":
      console.log("zhi-cli (development build)");
      return ExitCode.OK;
    default:
      console.error(`[zhi] Unknown command: "${flags.command}"`);
      return ExitCode.USAGE;
  }
}

function printHelp(): void {
  const lines = [
    "zhi — Zhi System CLI",
    "",
    "Usage:",
    "  zhi <command> [options]",
    "",
    "Commands:",
    "  (none)        Show this help",
    "  help          Show this help",
    "  version       Show version",
    "",
    "Options:",
    "  --dry-run     Preview actions without executing",
    "  --force       Override safety guards",
    "  --print       Print-only mode (no side effects)",
    "",
    "Exit codes:",
    "  0  OK         Operation succeeded",
    "  1  FAIL       Operation failed",
    "  2  USAGE      Invalid arguments",
    "  3  ENV_GUARD  Environment preconditions not met",
  ];
  console.log(lines.join("\n"));
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error(`[zhi] Unexpected error:`, err);
    process.exitCode = ExitCode.FAIL;
  });
