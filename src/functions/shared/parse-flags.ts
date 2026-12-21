/**
 * Pure top-level flag parser for zhi-cli.
 *
 * Recognised flags: --dry-run, --force, --version/-v, --help/-h.
 * Anything else (including a second positional arg) lands in `unknown`.
 *
 * Subcommands that take their own arguments (e.g. `zhi log 2`,
 * `zhi log clear --force`) bypass this parser entirely — see
 * `src/cli/index.ts`, which dispatches on `argv[0]` first and only
 * calls `parseFlags` on the remaining global flags.
 */

import type { CliFlags } from "../../types/shared/cli.js";

/** Global-only flags that are valid regardless of subcommand. */
const GLOBAL_FLAGS = new Set([
  "--dry-run",
  "--force",
  "--version",
  "-v",
  "--help",
  "-h",
]);

/**
 * Parses global CLI flags.
 *
 * @param argv - raw CLI arguments (without the program name)
 * @returns the parsed flags
 */
export function parseFlags(argv: readonly string[]): CliFlags {
  const flags: CliFlags = {
    dryRun: false,
    force: false,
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
