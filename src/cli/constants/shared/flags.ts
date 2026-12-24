/**
 * Single source of truth: every zhi flag base name, split by status.
 *
 * - `IMPLEMENTED_FLAGS` — parsed by at least one subcommand handler
 *   today (verified against `src/cli/commands/*.ts`, 2026-12-22).
 * - `COMING_FLAGS` — proposed but not yet implemented; each entry
 *   carries a `comingFlag` reference (proposal doc / changelog fix).
 * - `REMOVED_FLAGS` — flags that existed and were implemented, but
 *   have been deleted from all handlers (Fix #23, 2026-12-22).
 *   Kept here for `zhi-cli doctor --health` audit trail only — not parsed by
 *   any handler; do NOT add placeholder modules for these.
 *
 * A flag is "implemented" when its base name appears in at least one
 * `case "--X"` branch of a `src/cli/commands/*.ts` parser. A flag is
 * "coming" when a proposal exists in `docs/id/cli/proposals/flags/` but no handler
 * parses it yet.
 *
 * Both lists are consumed by `COMMAND_FLAG_MATRIX` (commands.ts) to
 * declare which flags each subcommand accepts, and by `zhi-cli doctor --health --fix`
 * (docs/id/cli/proposals/flags/fix.md §4) to auto-create placeholder modules for
 * `COMING_FLAGS` entries.
 */

// ---------------------------------------------------------------------------
// Implemented flags (have a `case "--X"` in some handler today)
// ---------------------------------------------------------------------------

export const IMPLEMENTED_FLAGS = [
  "file",
  "fix",
  "force",
  "folder",
  "health",
  "limit",
  "print",
  "save",
  "json",
  "name",
  "domain",
] as const;

/**
 * Implemented flags that take a value (vs. boolean/toggle flags).
 * Consumed by `resolverFlags()` (`functions/shared/resolvers.ts`) to
 * decide whether a flag in the argument list consumes the next token
 * as its value. Boolean flags (all other `IMPLEMENTED_FLAGS` entries)
 * are simply recorded as `true` when present.
 */
export const VALUE_FLAGS = [
  "file",
  "folder",
  "limit",
  "name",
  "domain",
] as const;

export type ValueFlag = (typeof VALUE_FLAGS)[number];

/**
 * Flags removed 2026-12-22 (Fix #23) — non-standard `ts-scan` flags:
 * `--root` (legacy flat-path scan base) and `--paths` (legacy path-list
 * output mode). Replaced by `--folder` (standard) and detail-symbol
 * default output. Any occurrence in a handler → unknown flag → USAGE (2).
 */
export const REMOVED_FLAGS = [
  "paths",
  "root",
] as const;

export type RemovedFlag = (typeof REMOVED_FLAGS)[number];

export type ImplementedFlag = (typeof IMPLEMENTED_FLAGS)[number];

// ---------------------------------------------------------------------------
// Coming flags (proposed, no handler parses them yet)
// ---------------------------------------------------------------------------

export interface ComingFlag {
  flag: string;
  /**
   * Reference to the proposal or decision that introduces this flag.
   * Format: `docs/id/cli/proposals/flags/<name>.md` (proposal) or `Fix #N`
   * (changelog entry that will implement it).
   */
  comingFlag: string;
}

export const COMING_FLAGS: readonly ComingFlag[] = [] as const;

export type ComingFlagName = (typeof COMING_FLAGS)[number]["flag"];

// ---------------------------------------------------------------------------
// Union of all known flag base names
// ---------------------------------------------------------------------------

export type FlagBaseName = ImplementedFlag | ComingFlagName;
