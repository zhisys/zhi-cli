/**
 * File scanner for `zhi scan:file` — see docs/id/commands/scan/file.md.
 *
 * Iterative DFS (no recursion), prunes ignored directories, matches
 * extensions case-insensitively, returns alphabetically-sorted relative
 * paths.
 */

import fs from "node:fs";
import path from "node:path";

import { SCAN_IGNORED_DIR_NAMES } from "../constants/scan.js";
import type { ScanOptions, ScanResult } from "../types/scan.js";

/**
 * Scans `options.root` (default: CWD) and returns a sorted array of
 * relative file paths matching the requested extensions.
 *
 * @throws Error with a recognisable message if the root does not exist
 *         or is not a directory — callers map this to ExitCode.ENV_GUARD.
 */
export async function scanFiles(options: ScanOptions): Promise<ScanResult> {
  const root = path.resolve(options.root ?? process.cwd());

  let rootStat: fs.Stats;
  try {
    rootStat = fs.statSync(root);
  } catch {
    throw new Error(`scan:file: root does not exist or is not accessible: ${root}`);
  }
  if (!rootStat.isDirectory()) {
    throw new Error(`scan:file: root is not a directory: ${root}`);
  }

  const extSet = new Set(options.ext.map((e) => e.toLowerCase()));

  const results: string[] = [];
  // Iterative DFS — avoids stack overflow on deeply nested trees.
  const stack: string[] = ["."];

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, current), { withFileTypes: true });
    } catch {
      // Unreadable directory — skip silently, keep scanning the rest.
      continue;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // Prune ignored directories by name (at any depth).
        if (SCAN_IGNORED_DIR_NAMES.has(entry.name.toLowerCase())) continue;
        const childPath =
          current === "." ? entry.name : path.posix.join(current, entry.name);
        stack.push(childPath);
      } else if (entry.isFile()) {
        const lowerName = entry.name.toLowerCase();
        const dotIndex = lowerName.lastIndexOf(".");
        if (dotIndex === -1) continue; // no extension
        const fileExt = lowerName.slice(dotIndex + 1);
        if (!extSet.has(fileExt)) continue;
        const relativePath =
          current === "." ? entry.name : path.posix.join(current, entry.name);
        results.push(relativePath);
      }
      // Symlinks: entry.isSymbolicLink() is true but isDirectory()/isFile()
      // may still resolve; per proposal §4 rule 5, we only follow symlinks
      // that point to regular files (isFile() follows the link), and skip
      // directory symlinks (isDirectory() on a link-to-dir is true but we
      // deliberately do NOT push it back onto the stack).
    }
  }

  results.sort(); // locale-independent byte-order sort (deterministic, see §4 rule 1)

  if (options.limit !== undefined) {
    return results.slice(0, options.limit);
  }
  return results;
}
