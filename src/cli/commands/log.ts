/**
 * Handler for `zhi log` — see docs/id/commands/log.md for the full design.
 */

import { ExitCode } from "../../constants/exit-codes.js";
import { LOG_DEFAULT_LIMIT } from "../../constants/log-limits.js";
import { clearLog, readLast, readSince } from "../../functions/log.js";
import type { LogEntry, LogSubFlags } from "../../types/log.js";

/**
 * Parses `zhi log` arguments (everything after `log` in the raw argv).
 * Recognises: `clear`, a bare number, `--limit <n>`, `--since <iso>`,
 * `--print`, `--force`.
 */
export function parseLogArgs(argv: readonly string[]): LogSubFlags {
  const flags: LogSubFlags = {
    subcommand: undefined,
    limit: LOG_DEFAULT_LIMIT,
    since: undefined,
    print: false,
    force: false,
    unknown: [],
  };

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i] as string;
    switch (arg) {
      case "clear":
        flags.subcommand = "clear";
        i += 1;
        break;
      case "--print":
        flags.print = true;
        i += 1;
        break;
      case "--force":
        flags.force = true;
        i += 1;
        break;
      case "--limit": {
        i += 1;
        const value = i < argv.length ? argv[i] : undefined;
        i += 1;
        const parsed = value === undefined ? Number.NaN : Number(value);
        if (Number.isNaN(parsed) || !Number.isInteger(parsed) || parsed < 1) {
          flags.unknown.push(arg);
          if (value !== undefined) flags.unknown.push(value);
        } else {
          flags.limit = parsed;
        }
        break;
      }
      case "--since": {
        i += 1;
        const value = i < argv.length ? argv[i] : undefined;
        i += 1;
        if (value === undefined || Number.isNaN(Date.parse(value))) {
          flags.unknown.push(arg);
          if (value !== undefined) flags.unknown.push(value);
        } else {
          flags.since = value;
        }
        break;
      }
      default:
        if (flags.subcommand === undefined && !arg.startsWith("-")) {
          const parsed = Number(arg);
          if (Number.isInteger(parsed) && parsed >= 1) {
            flags.limit = parsed;
          } else {
            flags.unknown.push(arg);
          }
        } else {
          flags.unknown.push(arg);
        }
        i += 1;
    }
  }

  return flags;
}

function formatEntryLine(entry: LogEntry): string {
  const ts = new Date(entry.ts).toISOString().replace("T", " ").slice(0, 19);
  const command = `zhi ${entry.cmd}${entry.args.length > 0 ? " " + entry.args.join(" ") : ""}`;
  return ` ${ts}  exit=${entry.exit}   ${command}`;
}

export async function handleLog(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseLogArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi log] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi log [<n>|clear] [--limit <n>] [--since <iso>] [--print] [--force]`,
    );
    return ExitCode.USAGE;
  }

  if (flags.subcommand === "clear") {
    if (!flags.force) {
      console.error(
        "[zhi log] Refusing to clear history without --force. " +
          "Re-run with `zhi log clear --force` to confirm.",
      );
      return ExitCode.USAGE;
    }
    clearLog();
    console.log("[zhi log] history cleared.");
    return ExitCode.OK;
  }

  let entries: LogEntry[];
  try {
    if (flags.since !== undefined) {
      entries = readSince(flags.since).slice(-flags.limit);
    } else {
      entries = readLast(flags.limit);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[zhi log] ${message}`);
    return ExitCode.FAIL;
  }

  if (entries.length === 0) {
    console.log("[zhi log] (no recorded commands yet)");
    return ExitCode.OK;
  }

  if (flags.print) {
    console.log(JSON.stringify(entries, null, 2));
  } else {
    for (const entry of entries) {
      console.log(formatEntryLine(entry));
    }
  }

  return ExitCode.OK;
}
