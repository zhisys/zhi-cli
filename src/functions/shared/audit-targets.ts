/**
 * Target resolution for `zhi ts-functions` — see
 * docs/id/commands/ts/functions.md §4 (Prasyarat: input JSON).
 *
 * Reads `.output/ts-scan-paths.json` (produced by
 * `zhi ts-scan --root <dir> --paths --save` — `--ext` was removed
 * 2026-12-22; extension set `{ts,tsx,mts}` is hardcoded in
 * `DEFAULT_SCAN_EXTS`, docs/id/commands/ts/scan.md §2 #2; input file
 * renamed `scan-file-paths.json` → `ts-scan-paths.json` update
 * 2026-12-22, mengikuti rename command Fix #18) and turns
 * its flat file names into absolute target paths under `src/functions/`.
 *
 * I/O here is read-only (readFileSync + readDir of the project root),
 * same pattern as `ts-scan.ts` & `doctor.ts` (handlers now live in
 * `functions/commands/`).
 */

import fs from "node:fs";
import path from "node:path";

import { findProjectRoot } from "./ensure-zhi-dir.js";

export const AUDIT_FUNCTIONS_ROOT = "src/functions";
// `zhi ts-scan --root <dir> --paths --save` writes this exact name
// (suffix-free, since `--root` never gets a folder suffix — see
// `scanSaveName` in ts-scan.ts). The file is a flat `string[]`.
const SCAN_INPUT_NAME = "ts-scan-paths.json";

export type AuditTargetsResult =
  | { status: "ok"; targets: string[]; projectRoot: string }
  | { status: "missing" }
  | { status: "invalid"; offending: string[] };

/**
 * Resolves audit targets from `.output/ts-scan-paths.json`.
 *
 * Every entry must be a flat file name (no `/`) — the input is expected
 * to come from `ts-scan --root src/functions`. Entries containing
 * `/` indicate the JSON was generated with a different root; they are
 * rejected.
 *
 * @returns a discriminated union:
 *          `ok` → absolute paths of `src/functions/<name>` for each valid
 *          entry (existing files only) plus the resolved project root;
 *          `missing` → input file absent or project root not found;
 *          `invalid` → at least one entry contains `/` (or malformed JSON).
 */
export function resolveAuditTargets(
  cwd: string = process.cwd(),
): AuditTargetsResult {
  const root = findProjectRoot(cwd);
  if (root === undefined) return { status: "missing" };

  const inputPath = path.join(root, ".output", SCAN_INPUT_NAME);
  let raw: string;
  try {
    raw = fs.readFileSync(inputPath, "utf8");
  } catch {
    return { status: "missing" };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    // Malformed input is treated the same as a wrong-root scan.
    return { status: "invalid", offending: ["<malformed JSON>"] };
  }
  if (!Array.isArray(parsed)) {
    return { status: "invalid", offending: ["<not an array>"] };
  }

  const entries: string[] = parsed.filter((item): item is string =>
    typeof item === "string",
  );
  const offending = entries.filter((name) => name.includes("/"));
  if (offending.length > 0) {
    return { status: "invalid", offending };
  }

  const targets: string[] = [];
  for (const name of entries) {
    if (name === "") continue;
    const abs = path.join(root, AUDIT_FUNCTIONS_ROOT, name);
    // Skip entries whose file no longer exists (stale scan output).
    if (fs.existsSync(abs)) targets.push(abs);
  }
  return { status: "ok", targets, projectRoot: root };
}
