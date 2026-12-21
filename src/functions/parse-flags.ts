/**
 * Pure top-level flag parser for zhi-cli.
 *
 * Recognised flags: --dry-run, --force, --print, --version/-v, --help/-h.
 * Anything else (including a second positional arg) lands in `unknown`.
 *
 * Subcommands that take their own arguments (e.g. `zhi log 2`,
 * `zhi log clear --force`) bypass this parser entirely — see
 * `src/cli/index.ts`, which dispatches on `argv[0]` first and only
 * calls `parseFlags` on the remaining global flags.
 */

import type { CliFlags } from "../types/cli.js";

/** Global-only flags that are valid regardless of subcommand. */
const GLOBAL_FLAGS = new Set([
  "--dry-run",
  "--force",
  "--print",
  "--version",
  "-v",
  "--help",
  "-h",
]);

export function parseFlags(argv: readonly string[]): CliFlags {
  const flags: CliFlags = {
    dryRun: false,
    force: false,
    print: false,
    command: undefined,
    unknown: [],
  };

  for (const arg of argv) {
    if (GLOBAL_FLAGS.has(arg)) {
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
      }
      continue;
    }

    if (!arg.startsWith("-")) {
      // First positional = subcommand name; any further positional is unknown.
      if (flags.command === undefined) {
        flags.command = arg;
      } else {
        flags.unknown.push(arg);
      }
      continue;
    }

    // Unknown flag
    flags.unknown.push(arg);
  }

  return flags;
}
