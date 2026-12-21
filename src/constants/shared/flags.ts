/**
 * Single source of truth: every zhi flag base name, split by status.
 *
 * - `IMPLEMENTED_FLAGS` — parsed by at least one subcommand handler
 *   today (verified against `src/cli/commands/*.ts`, 2026-12-22).
 * - `COMMING_FLAGS` — proposed but not yet implemented; each entry
 *   carries a `commingFlag` reference (proposal doc / changelog fix).
 *
 * A flag is "implemented" when its base name appears in at least one
 * `case "--X"` branch of a `src/cli/commands/*.ts` parser. A flag is
 * "comming" when a proposal exists in `docs/id/flags/` but no handler
 * parses it yet.
 *
 * Both lists are consumed by `COMMAND_FLAG_MATRIX` (commands.ts) to
 * declare which flags each subcommand accepts, and by `zhi health --fix`
 * (docs/id/flags/fix.md §4) to auto-create placeholder modules for
 * `COMMING_FLAGS` entries.
 */

// ---------------------------------------------------------------------------
// Implemented flags (have a `case "--X"` in some handler today)
// ---------------------------------------------------------------------------

export const IMPLEMENTED_FLAGS = [
  "ext",
  "force",
  "folder",
  "limit",
  "paths",
  "print",
  "root",
  "save",
  "since",
] as const;

export type ImplementedFlag = (typeof IMPLEMENTED_FLAGS)[number];

// ---------------------------------------------------------------------------
// Comming flags (proposed, no handler parses them yet)
// ---------------------------------------------------------------------------

export interface CommingFlag {
  flag: string;
  /**
   * Reference to the proposal or decision that introduces this flag.
   * Format: `docs/id/flags/<name>.md` (proposal) or `Fix #N`
   * (changelog entry that will implement it).
   */
  commingFlag: string;
}

export const COMMING_FLAGS: readonly CommingFlag[] = [
  {
    flag: "fix",
    commingFlag: "docs/id/flags/fix.md (proposal — zhi health --fix)",
  },
] as const;

export type CommingFlagName = (typeof COMMING_FLAGS)[number]["flag"];

// ---------------------------------------------------------------------------
// Union of all known flag base names
// ---------------------------------------------------------------------------

export type FlagBaseName = ImplementedFlag | CommingFlagName;
