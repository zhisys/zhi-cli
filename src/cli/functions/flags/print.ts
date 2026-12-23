/**
 * print flag — see docs/id/cli/proposals/flags/print.md.
 *
 * v3 (Fix #35, 2026-12-23): contract split by flag —
 *   `--print`  → LLM-focused **plain text** (P1) to stdout, `.txt` via `--save`
 *   `--json`   → compact single-line JSON to stdout, `.json` via `--save`
 *   `--print --json` → JSON (the explicit format flag wins)
 *
 * v2 (Fix #34, 2026-12-22): `--print` produced compact single-line JSON and
 * `--save` wrote it to `.txt` — this conflated "text for LLM" with "JSON".
 *
 * Shared helper `saveTextFile()` below writes a plain-text payload to a
 * `.txt` file in `.output/`; `saveJsonFile()` (in `flags/save.ts`) writes
 * compact JSON to a `.json` file.
 */

import fs from "node:fs";
import path from "node:path";

import { ensureOutputDir } from "./save.js";

const OUTPUT_DIR_NAME = ".output";

/**
 * Saves `text` verbatim to a `.txt` file inside the project's `.output/`
 * dir, overwriting any previous version.
 *
 * `name` is the file name as printed, e.g. `log.txt` (callers pass the
 * `.txt` suffix; this function does not append it).
 *
 * Returns the **relative** path (e.g. `.output/log.txt`) on success —
 * matching zhi's text-output style. Returns `undefined` when no project
 * root is found. Throws on filesystem errors (permission, read-only
 * volume, …); callers convert that to an exit code.
 */
export function saveTextFile(
  name: string,
  text: string,
  cwd: string = process.cwd(),
): string | undefined {
  const outDir = ensureOutputDir(cwd);
  if (outDir === undefined) return undefined;
  const filePath = path.join(outDir, name);
  fs.writeFileSync(filePath, text, "utf8");
  return path.join(OUTPUT_DIR_NAME, name);
}
