/**
 * Read/write operations for the per-project command history (`.zhi/log.json`).
 * See docs/id/proposals/commands/log.md for the full design.
 *
 * All reads/writes go through this module — no other file should touch
 * `.zhi/log.json` directly, so the format stays consistent.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { LOG_DEFAULT_LIMIT, LOG_MAX_ENTRIES } from "../../constants/commands/log.js";
import type { LogEntry, LogSubFlags } from "../../types/commands/log.js";
import { ensureZhiDir } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";

const LOG_FILE_NAME = "log.json";
const TMP_FILE_NAME = "log.json.tmp";

/** Absolute path to this project's `.zhi/log.json` (creates `.zhi/` if missing). */
export function logFilePath(cwd: string = process.cwd()): string | undefined {
  const zhiDir = ensureZhiDir(cwd);
  if (zhiDir === undefined) return undefined;
  return path.join(zhiDir, LOG_FILE_NAME);
}

/**
 * Reads `.zhi/log.json`. Returns `[]` if the file doesn't exist yet.
 * Throws on malformed JSON — callers that want best-effort behaviour
 * (e.g. the auto-append in `src/cli/index.ts`) should catch and ignore.
 */
export function readLog(cwd: string = process.cwd()): LogEntry[] {
  const filePath = logFilePath(cwd);
  if (filePath === undefined || !fs.existsSync(filePath)) return [];

  const raw = fs.readFileSync(filePath, "utf8");
  if (raw.trim() === "") return [];

  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) {
    throw new Error("zhi log: log.json is not a JSON array");
  }

  return parsed.map((item) => {
    if (
      typeof item !== "object" ||
      item === null ||
      !("cmd" in item) ||
      typeof item.cmd !== "string" ||
      !("args" in item) ||
      !Array.isArray(item.args) ||
      !item.args.every((a: unknown) => typeof a === "string") ||
      !("ts" in item) ||
      typeof item.ts !== "string" ||
      !("exit" in item) ||
      (item.exit !== 0 && item.exit !== 1 && item.exit !== 2 && item.exit !== 3)
    ) {
      throw new Error("zhi log: log.json contains a malformed entry");
    }
    const entry = item as { cmd: string; args: string[]; ts: string; exit: 0 | 1 | 2 | 3 };
    return {
      cmd: entry.cmd,
      args: entry.args,
      ts: entry.ts,
      exit: entry.exit,
    };
  });
}

/**
 * Appends one entry to the history and trims to `LOG_MAX_ENTRIES`.
 *
 * Atomic write: the new content is written to a sibling `.tmp` file first,
 * then renamed over `log.json` — rename is atomic on NTFS/ext4, so a crash
 * mid-write never leaves a half-written log file behind.
 */
export function appendLog(entry: LogEntry, cwd: string = process.cwd()): void {
  const filePath = logFilePath(cwd);
  if (filePath === undefined) return;

  const existing = fs.existsSync(filePath) ? readLog(cwd) : [];
  const next = [...existing, entry].slice(-LOG_MAX_ENTRIES);

  const tmpPath = path.join(path.dirname(filePath), TMP_FILE_NAME);
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
}

/** Returns the last `limit` entries (newest last). */
export function readLast(limit: number, cwd: string = process.cwd()): LogEntry[] {
  return readLog(cwd).slice(-limit);
}

/** Returns entries at or after the given ISO 8601 timestamp. */
export function readSince(sinceIso: string, cwd: string = process.cwd()): LogEntry[] {
  const since = Date.parse(sinceIso);
  if (Number.isNaN(since)) {
    throw new Error(`zhi log: invalid --since timestamp: ${sinceIso}`);
  }
  return readLog(cwd).filter((entry) => Date.parse(entry.ts) >= since);
}

/** Clears the history (writes `[]`). */
export function clearLog(cwd: string = process.cwd()): void {
  const filePath = logFilePath(cwd);
  if (filePath === undefined) return;
  const tmpPath = path.join(path.dirname(filePath), TMP_FILE_NAME);
  fs.writeFileSync(tmpPath, "[]\n", "utf8");
  fs.renameSync(tmpPath, filePath);
}



// ==========================================================================

/**
 * Handler for `zhi log` — see docs/id/proposals/commands/log.md for the full design.
 */


/**
 * Parses `zhi log` arguments (everything after `log` in the raw argv).
 * Recognises: `clear`, a bare number, `--limit <n>`, `--since <iso>`,
 * `--print`, `--save`, `--force`.
 */
export function parseLogArgs(argv: readonly string[]): LogSubFlags {
  const flags: LogSubFlags = {
    subcommand: undefined,
    limit: LOG_DEFAULT_LIMIT,
    since: undefined,
    print: false,
    json: false,
    save: false,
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
      case "--json":
        flags.json = true;
        i += 1;
        break;
      case "--save":
        flags.save = true;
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

/** P1 — LLM-focused text rendering of entries (`--print` stdout & `--save` .txt). */
function formatLogText(entries: readonly LogEntry[]): string {
  return entries.map(formatEntryLine).join("\n") + "\n";
}

export async function handleLog(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseLogArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi log] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi log [<n>|clear] [--limit <n>] [--since <iso>] [--print] [--json] [--save] [--force]`,
    );
    return ExitCode.USAGE;
  }

  if (flags.subcommand === "clear") {
    if (flags.save) {
      // `clear` is a side effect, not data — `--save` is not valid here
      // (docs/id/proposals/flags/save.md §2, decision #10).
      console.error(
        `[zhi log] --save is not valid with "clear" (nothing to save).` +
          `\n  Usage: zhi log clear [--force]`,
      );
      return ExitCode.USAGE;
    }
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

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(entries));
  } else if (flags.print) {
    process.stdout.write(formatLogText(entries));
  } else {
    for (const entry of entries) {
      console.log(formatEntryLine(entry));
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      if (flags.json) {
        saved = saveJsonFile("log.json", entries);
      } else {
        // `--print` (or no format flag) → save the P1 text payload.
        saved = saveTextFile("log.txt", formatLogText(entries));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi log] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi log] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi log] saved ${saved} (${entries.length} entries)`);
  }

  return ExitCode.OK;
}
