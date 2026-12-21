import type { FlagBaseName } from "./flags.js";

/**
 * Single source of truth: the base names of every `zhi` subcommand
 * whose logic lives in (or will live in) a commands/ module.
 *
 * Consumed by `zhi health --fix` (docs/id/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/commands/`.
 *
 * Keep in sync with `src/cli/commands/` — every entry here must have
 * a matching handler file there (rule 1:1, docs/id/src-structure.md
 * §3). Adding a new subcommand = adding its base name here.
 */
export const COMMAND_BASE_NAMES = [
  "audit-functions",
  "doctor",
  "health",
  "init",
  "log",
  "scan-file",
] as const;

export type CommandBaseName = (typeof COMMAND_BASE_NAMES)[number];

export type CommandFlagEntry =
  | { flag: FlagBaseName; note?: string }
  | { flag: null; note: string };

export interface CommandFlagCombination {
  command: CommandBaseName;
  /**
   * Flags this command accepts. An entry with `flag: null` marks a
   * flag that is NOT available for this command; its `note` explains
   * why (e.g. removed, not implemented, rejected by design).
   */
  flags: readonly CommandFlagEntry[];
}

/**
 * Which flags each subcommand actually accepts, per its parser
 * (verified against `src/cli/commands/*.ts`, 2026-12-22).
 *
 * This is the single source of truth for
 * `zhi health`'s flag-combination checks (`--only`, `--skip` v2) and
 * for `zhi audit:functions`'s `unknown-flag` detection.
 */
export const COMMAND_FLAG_MATRIX: readonly CommandFlagCombination[] = [
  {
    command: "audit-functions",
    flags: [
      { flag: "folder" },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "doctor",
    flags: [
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "health",
    flags: [
      { flag: "fix", note: "proposed (docs/id/flags/fix.md), not yet implemented" },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "init",
    flags: [
      { flag: "print" },
    ],
  },
  {
    command: "log",
    flags: [
      { flag: "force" },
      { flag: "limit" },
      { flag: "print" },
      { flag: "save" },
      { flag: "since" },
    ],
  },
  {
    // --symbols was removed on 2026-12-22 (detail-symbol mode is now
    // the default; --paths is the opt-out). --root & --limit are
    // parsed inline. See src/cli/commands/scan-file.ts.
    command: "scan-file",
    flags: [
      { flag: "ext" },
      { flag: "folder" },
      { flag: "limit" },
      { flag: "paths" },
      { flag: "print" },
      { flag: "root" },
      { flag: "save" },
    ],
  },
] as const;
