#!/usr/bin/env node
/**
 * zhi-cli — CLI entry point.
 *
 * Usage:
 *   zhi [command] [options]
 *
 * Options:
 *   --version, -v   Print the CLI version
 *   --help, -h      Print help (optionally for a command)
 *
 * Dispatch strategy:
 *   1. Find the first positional arg (the subcommand name, if any).
 *   2. Everything *after* the subcommand is handed to its handler
 *      untouched (handlers parse their own args).
 *   3. Everything *before* the subcommand (global flags) is validated
 *      via parseFlags() — unknown global flags → USAGE error.
 */

import process from "node:process";
import { ExitCode } from "./constants/shared/exit-codes.js";
import { resolveHandler } from "./functions/shared/resolvers.js";
import { parseFlags } from "./functions/shared/parse-flags.js";
import {
  handleHelpCommand,
  handleHelpFlag,
} from "./functions/flags/help.js";
import { appendLog } from "./functions/commands/log.js";
import { isDirectRun } from "./functions/shared/is-main.js";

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
        `\n  Usage: zhi-cli [command] [options]`,
    );
    return ExitCode.USAGE;
  }
  // Global `--version` / `-v` wins even when a command follows.
  if (globalFlags.command === "version") {
    console.log("zhi-cli (development build)");
    return ExitCode.OK;
  }

  switch (subcommand) {
    case undefined:
      return handleHelpCommand([]);
    case "help":
    case "--help":
    case "-h": {
      return handleHelpCommand(subcommand === "help" ? subcommandArgs : []);
    }
    case "version":
    case "--version":
    case "-v":
      console.log("zhi-cli (development build)");
      return ExitCode.OK;
    default: {
      // `zhi-cli --help <command>` — global --help before the subcommand.
      if (globalFlags.command === "help") {
        return handleHelpCommand([subcommand, ...subcommandArgs]);
      }
      const handler = resolveHandler(subcommand);
      if (handler === undefined) {
        console.error(`[zhi] Unknown command: "${subcommand}"`);
        return ExitCode.USAGE;
      }
      // `zhi-cli <command> --help` / `zhi-cli <command> -h` — help per
      // subcommand (help.md v2). Handled before the handler parses args so
      // `--help` never lands in its `unknown` list.
      const helpCode = handleHelpFlag(subcommandArgs, subcommand);
      if (helpCode !== undefined) return helpCode;
      return handler(subcommandArgs);
    }
  }
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

if (isDirectRun(import.meta.url)) {
  main()
    .then((code) => {
      // Best-effort: record this invocation in the per-project history
      // (docs/id/cli/proposals/commands/log.md). A logging failure must never change the
      // command's own exit code.
      const rawArgs = process.argv.slice(2);
      const subcommandIndex = rawArgs.findIndex((arg) => !arg.startsWith("-"));
      const command = subcommandIndex === -1 ? "" : (rawArgs[subcommandIndex] ?? "");
      const args = subcommandIndex === -1 ? [] : rawArgs.slice(subcommandIndex + 1);
      try {
        appendLog({
          cmd: command,
          args,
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
}
