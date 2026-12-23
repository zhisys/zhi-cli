/**
 * Writes JSON result artifacts to the per-project `.output/` scratch
 * directory (see AGENTS.md: "the scratch directory for generated/preview
 * artifacts — never imported or bundled").
 *
 * All `--save` writes go through this module so the directory-creation and
 * file-naming rules stay consistent across subcommands
 * (docs/id/cli/proposals/flags/save.md §4).
 */

import fs from "node:fs";
import path from "node:path";

import { findProjectRoot } from "../shared/ensure-zhi-dir.js";

const OUTPUT_DIR_NAME = ".output";

/**
 * Returns the absolute path to the project's `.output/` dir, creating it if
 * missing. Returns `undefined` when no project root is found (no `.git`
 * and no `package.json` anywhere up the tree) — callers then cannot save
 * and should surface a failure.
 */
export function ensureOutputDir(cwd: string = process.cwd()): string | undefined {
  const root = findProjectRoot(cwd);
  if (root === undefined) return undefined;
  const outDir = path.join(root, OUTPUT_DIR_NAME);
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  return outDir;
}

/**
 * Saves `data` as a compact single-line JSON file (trailing newline) inside
 * the project's `.output/` dir, overwriting any previous version.
 *
 * v2 (Fix #35, 2026-12-23): compact (was 2-space indent in v1) — matches the
 * `--json` stdout contract; `.json` files are machine-consumed, indentation
 * buys nothing for parsers.
 *
 * Returns the **relative** path (e.g. `.output/log.json`) on success —
 * matching zhi's text-output style. Returns `undefined` when no project
 * root was found. Throws on filesystem errors (permission, read-only
 * volume, …); callers convert that to an exit code.
 */
export function saveJsonFile(
  name: string,
  data: unknown,
  cwd: string = process.cwd(),
): string | undefined {
  const outDir = ensureOutputDir(cwd);
  if (outDir === undefined) return undefined;
  const filePath = path.join(outDir, name);
  fs.writeFileSync(filePath, JSON.stringify(data) + "\n", "utf8");
  return path.join(OUTPUT_DIR_NAME, name);
}
