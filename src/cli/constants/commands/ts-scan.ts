/**
 * Constants for `zhi-cli ts-scan` — see docs/id/cli/proposals/commands/ts/scan.md.
 */

import {
  GITIGNORE_MANDATORY,
  GITIGNORE_RECOMMENDED,
} from "../shared/gitignore-entries.js";

/**
 * Fixed set of extensions scanned by `zhi-cli ts-scan`
 * (docs/id/cli/proposals/commands/ts/scan.md §2 decision #2). The `--ext` flag was
 * removed on 2026-12-22 — the set is hardcoded and cannot be changed
 * from the CLI.
 */
export const DEFAULT_SCAN_EXTS: readonly string[] = ["ts", "tsx", "mts"];

/**
 * Default folder when `--folder` is given without an explicit value
 * (docs/id/cli/proposals/flags/folder.md §5.1). The `--folder` flag is value-taking
 * with a default: `--folder` alone means "src", `--folder <path>`
 * means the given path, `--folder ""` is a USAGE error.
 */
export const DEFAULT_SCAN_FOLDER: string = "src";

/**
 * Directories always skipped, even though they are not (and never will be)
 * listed in `gitignore-entries.ts`:
 * - `.git` — git manages its own internal directory; a project never needs
 *   to gitignore it, so it is intentionally absent from GITIGNORE_* lists.
 *
 * Everything else (node_modules/, dist/, .output/, .zhi/, .env, *.log, …)
 * is sourced from `gitignore-entries.ts` so there is a single source of truth
 * — see docs/id/cli/proposals/commands/ts/scan.md §4 rule 3.
 */
export const SCAN_ALWAYS_IGNORED: readonly string[] = [".git"];

/**
 * Combined set of directory-name patterns to skip during the walk.
 * Built once at module load (not per call).
 *
 * Matching is by **directory name at any depth**, not by path-suffix glob:
 * e.g. the pattern `dist/` from gitignore-entries.ts skips any directory
 * literally named `dist` under the scan root, regardless of nesting.
 * This is the deliberate simplification documented in the proposal (§6):
 * it is deterministic and cheap; full glob support is a v2 item.
 */
export const SCAN_IGNORED_DIR_NAMES: ReadonlySet<string> = new Set(
  [
    ...GITIGNORE_MANDATORY.map((spec) => stripPattern(spec.pattern)),
    ...GITIGNORE_RECOMMENDED.map((spec) => stripPattern(spec.pattern)),
    ...SCAN_ALWAYS_IGNORED,
  ].filter((name) => name !== "" && name !== "."),
);

/**
 * Strips the trailing `/` from a directory pattern, and drops file-level
 * patterns (`.env`, `*.log`) that only apply to files, not directories —
 * those are handled by the extension filter, not by directory pruning.
 * Returns "" for patterns that are purely file-level globs.
 */
function stripPattern(pattern: string): string {
  if (pattern.endsWith("/")) {
    return pattern.slice(0, -1);
  }
  if (pattern.startsWith(".")) {
    // Dotfile patterns like `.env` / `.env.*` target files, not directories.
    return "";
  }
  if (pattern.includes("*")) {
    // File-glob patterns like `*.log` do not represent a directory to prune.
    return "";
  }
  return pattern;
}
