/**
 * Detects the project root and ensures the per-project `.zhi/` state
 * directory exists (created on demand, never committed — see AGENTS.md).
 */

import fs from "node:fs";
import path from "node:path";

/**
 * Walks up from `cwd` looking for `.git/` first, then `package.json` as a
 * fallback. Returns the directory that contains it.
 */
export function findProjectRoot(cwd: string = process.cwd()): string | undefined {
  let dir = path.resolve(cwd);
  // Bounded walk: stop at the drive root to avoid infinite loops on symlinks.
  for (let i = 0; i < 32; i++) {
    if (fs.existsSync(path.join(dir, ".git")) || fs.existsSync(path.join(dir, "package.json"))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return undefined; // reached filesystem root
    dir = parent;
  }
  return undefined;
}

/** Returns the absolute path to the project's `.zhi/` dir, creating it if missing. */
export function ensureZhiDir(cwd: string = process.cwd()): string | undefined {
  const root = findProjectRoot(cwd);
  if (root === undefined) return undefined;
  const zhiDir = path.join(root, ".zhi");
  if (!fs.existsSync(zhiDir)) {
    fs.mkdirSync(zhiDir, { recursive: true });
  }
  return zhiDir;
}
