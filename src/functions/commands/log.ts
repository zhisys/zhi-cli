/**
 * Read/write operations for the per-project command history (`.zhi/log.json`).
 * See docs/id/commands/log.md for the full design.
 *
 * All reads/writes go through this module — no other file should touch
 * `.zhi/log.json` directly, so the format stays consistent.
 */

import fs from "node:fs";
import path from "node:path";

import type { LogEntry } from "../../types/commands/log.js";
import { LOG_MAX_ENTRIES } from "../../constants/commands/log.js";
import { ensureZhiDir } from "../shared/ensure-zhi-dir.js";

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
