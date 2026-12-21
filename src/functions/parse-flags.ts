/**
 * Pure flag parser for zhi-cli top-level options.
 * No I/O, no state — only transforms argv into CliFlags.
 */

import type { CliFlags } from "../types/cli.js";

export function parseFlags(argv: readonly string[]): CliFlags {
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
        } else {
          flags.unknown.push(arg);
        }
        break;
    }
  }

  return flags;
}
