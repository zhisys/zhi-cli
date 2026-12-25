/**
 * Single source of truth: every zhi flag base name.
 *
 * - `IMPLEMENTED_FLAGS` — parsed by at least one subcommand handler
 *   today (verified against `src/cli/functions/commands/*.ts`, 2026-12-22).
 *
 * A flag is "implemented" when its base name appears in at least one
 * `case "--X"` branch of a `src/cli/functions/commands/*.ts` parser. A flag whose
 * proposal exists in `docs/id/cli/proposals/flags/` but no handler parses
 * it yet is recognised through the proposal doc alone (`zhi-cli doctor
 * --domain <domain>` reads proposals directly), so no separate "coming" list is
 * needed.
 *
 * Consumed by `COMMAND_FLAG_MATRIX` (command-flag-matrix.ts) to declare
 * which flags each subcommand accepts, and by `zhi-cli doctor --domain <d> --fix`
 * (docs/id/cli/proposals/flags/fix.md §4) to auto-create placeholder modules.
 */

// ---------------------------------------------------------------------------
// Implemented flags (have a `case "--X"` in some handler today)
// ---------------------------------------------------------------------------

export const IMPLEMENTED_FLAGS = [
  "file",
  "fix",
  "folder",
  "limit",
  "print",
  "save",
  "json",
  "name",
  "domain",
  "help",
  "text",
] as const;

export type ImplementedFlag = (typeof IMPLEMENTED_FLAGS)[number];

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
  "text",
] as const;

export type ValueFlag = (typeof VALUE_FLAGS)[number];

// ---------------------------------------------------------------------------
// Union of all known flag base names
// ---------------------------------------------------------------------------

export type FlagBaseName = ImplementedFlag;
