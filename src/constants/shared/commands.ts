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
  "doctor",
  "health",
  "init",
  "log",
  "ts-functions",
  "ts-scan",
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
  /**
   * Name of the exported handler function in
   * `src/functions/commands/${command}.ts` (e.g. `"handleScanFile"`).
   * Used by `zhi health` to verify the handler is actually exported.
   */
  run: string;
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
 * for `zhi ts-functions`'s `unknown-flag` detection.
 */
export const COMMAND_FLAG_MATRIX: readonly CommandFlagCombination[] = [
  {
    command: "ts-functions",
    description:
      "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi ts-scan)",
    run: "handleAuditFunctions",
    flags: [
      { flag: "folder" },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "doctor",
    description: "Diagnose the environment (Node, build tooling, layout)",
    run: "handleDoctor",
    flags: [
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "health",
    description: "Verify src/ structure against docs/id/src-structure.md",
    run: "handleHealth",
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
    run: "handleInit",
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
    run: "handleLog",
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
    command: "ts-scan",
    description: "Scan for .ts/.tsx/.mts files (extension set hardcoded) in the project",
    run: "handleScanFile",
    flags: [
      { flag: "folder" },
      { flag: "limit" },
      { flag: "print" },
      { flag: "save" },
      {
        flag: null,
        note: "--ext removed on 2026-12-22 (extension set {ts,tsx,mts} is hardcoded in DEFAULT_SCAN_EXTS)",
      },
      {
        flag: null,
        note: "--root & --paths removed on 2026-12-22 (Fix #23, non-standard flags; --folder is the standard)",
      },
      {
        flag: null,
        note: "--symbols removed on 2026-12-22 (detail-symbol mode is now the default)",
      },
    ],
  },
] as const;
