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

// ---------------------------------------------------------------------------
// Command ↔ flag combination
// ---------------------------------------------------------------------------

/**
 * One row of `COMMAND_FLAG_MATRIX`.
 *
 * - `flag: FlagBaseName` — the flag is accepted by this command
 *   (parsed by its handler).
 * - `flag: null` — the flag is NOT accepted by this command;
 *   `note` explains why (removed, rejected by design, …).
 *
 * An optional `comingFlag` (only meaningful when `flag` names a
 * flag that is not yet implemented) carries the same reference as
 * `COMING_FLAGS[].comingFlag` in `src/constants/shared/flags.ts`.
 */
export type CommandFlagEntry =
  | {
      flag: FlagBaseName;
      /** Why this flag is unavailable for this command (required when `flag` names a coming flag). */
      note?: string;
      /** Reference to the proposal / changelog entry for a not-yet-implemented flag. */
      comingFlag?: string;
    }
  | {
      flag: null;
      /** Explanation of why the (unnamed) flag is unavailable. */
      note: string;
      comingFlag?: undefined;
    };

export interface CommandFlagCombination {
  command: CommandBaseName;
  /** One-line description for help output. */
  description: string;
  flags: readonly CommandFlagEntry[];
}

// ---------------------------------------------------------------------------
// Matrix
// ---------------------------------------------------------------------------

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
    description:
      "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi scan:file)",
    flags: [
      { flag: "folder" },
      { flag: "print" },
      { flag: "save" },
      {
        flag: null,
        note: "--ext not applicable (audit:functions audits .ts files in a given folder, no extension filter)",
      },
    ],
  },
  {
    command: "doctor",
    description: "Diagnose the environment (Node, build tooling, layout)",
    flags: [
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "health",
    description: "Verify src/ structure against docs/id/src-structure.md",
    flags: [
      {
        flag: "fix",
        note: "not yet implemented",
        comingFlag: "docs/id/flags/fix.md (proposal — zhi health --fix)",
      },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "init",
    description:
      "Scaffold per-project zhi state (.zhi.json, .zhi/, .gitignore, CHANGELOG_FIXES.md)",
    flags: [
      { flag: "print" },
      {
        flag: null,
        note: "--save rejected by design (init.md decision #5: init produces state, not data to save)",
      },
    ],
  },
  {
    command: "log",
    description: "Show recorded command history (see .zhi/log.json)",
    flags: [
      { flag: "force" },
      { flag: "limit" },
      { flag: "print" },
      { flag: "save" },
      { flag: "since" },
      {
        flag: null,
        note: "--clear is a subcommand, not a flag; not listed here",
      },
    ],
  },
  {
    command: "scan-file",
    description: "Scan for .ts/.tsx files (or --ext …) in the project",
    flags: [
      { flag: "ext" },
      { flag: "folder" },
      { flag: "limit" },
      { flag: "paths" },
      { flag: "print" },
      { flag: "root" },
      { flag: "save" },
      {
        flag: null,
        note: "--symbols removed on 2026-12-22 (detail-symbol mode is now the default; --paths is the opt-out)",
      },
    ],
  },
] as const;
