/**
 * Single source of truth: the base names of every zhi flag, whether
 * or not it has a dedicated `flags/` module yet.
 *
 * - `fix`, `folder`, `limit`, `print`, `save` — have placeholder
 *   modules in `src/{functions,constants,types}/flags/` (rule 1:1
 *   with `docs/id/flags/<base-name>.md`, src-structure.md §5 #3).
 * - `ext`, `root`, `paths` (scan-file) and `force`, `since` (log) —
 *   parsed inline by their handler; no dedicated module yet.
 *
 * Consumed by `zhi health --fix` (docs/id/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/flags/` for the entries that have a `docs/id/flags/`
 * proposal, and by `COMMAND_FLAG_MATRIX` (commands.ts) to declare
 * which flags each subcommand accepts.
 */
export const FLAG_BASE_NAMES = [
  "ext",
  "fix",
  "folder",
  "force",
  "limit",
  "paths",
  "print",
  "root",
  "save",
  "since",
] as const;

export type FlagBaseName = (typeof FLAG_BASE_NAMES)[number];
