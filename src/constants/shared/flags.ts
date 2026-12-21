/**
 * Single source of truth: the base names of every zhi flag that has
 * (or will have) a flags/ module.
 *
 * A file in `src/{functions,constants,types}/flags/` is only valid
 * when a proposal exists at `docs/id/flags/<base-name>.md`
 * (docs/id/src-structure.md §5 #3). This list mirrors that rule.
 *
 * Consumed by `zhi health --fix` (docs/id/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/flags/`.
 *
 * Keep in sync with `docs/id/flags/*.md` — every entry here must
 * have a matching proposal file there.
 */
export const FLAG_BASE_NAMES = [
  "fix",
  "folder",
  "limit",
  "print",
  "save",
] as const;

export type FlagBaseName = (typeof FLAG_BASE_NAMES)[number];
