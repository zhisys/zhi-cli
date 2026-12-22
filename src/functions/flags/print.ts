/**
 * print flag — see docs/id/proposals/flags/print.md.
 *
 * v2 (2026-12-22): `--print` outputs **compact single-line JSON** to stdout
 * (was multi-line pretty JSON) and `--save` writes the **compact** payload
 * to a `.txt` file in `.output/` (was pretty JSON in `.json`). Shared helper
 * `saveTextFile()` below — all data-output commands call it instead of
 * `saveJsonFile()`.
 */

import fs from "node:fs";
import path from "node:path";

import { ensureOutputDir } from "./save.js";

const OUTPUT_DIR_NAME = ".output";

/**
 * Saves `data` as a compact single-line JSON string to a `.txt` file inside
 * the project's `.output/` dir, overwriting any previous version.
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
  data: unknown,
  cwd: string = process.cwd(),
): string | undefined {
  const outDir = ensureOutputDir(cwd);
  if (outDir === undefined) return undefined;
  const filePath = path.join(outDir, name);
  fs.writeFileSync(filePath, JSON.stringify(data), "utf8");
  return path.join(OUTPUT_DIR_NAME, name);
}
