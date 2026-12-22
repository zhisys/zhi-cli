import type { FlagBaseName } from "./flags.js";

/**
 * Single source of truth: the base names of every `zhi` subcommand
 * whose logic lives in (or will live in) a commands/ module.
 *
 * Consumed by `zhi health --fix` (docs/id/proposals/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/commands/`.
 *
 * Keep in sync with `src/cli/commands/` — every entry here must have
 * a matching handler file there (rule 1:1, docs/id/proposals/src-structure.md
 * §3). Adding a new subcommand = adding its base name here.
 */
export const COMMAND_BASE_NAMES = [
  "create-command",
  "create-flag",
  "doctor",
  "health",
  "init",
  "log",
  "ts-functions",
  "ts-scan",
  "ai",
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

/**
 * Handler export-name lookup (string-based dispatch).
 *
 * Maps each command base name to the exported handler symbol in
 * `src/functions/commands/<module>.js`. `src/cli/index.ts` keeps a static
 * import table of every module and resolves the named export through this
 * map — so `constants/` carries no `functions/*` import (rule §4), while
 * dispatch stays centralized in `cli/`.
 *
 * The module path is intentionally NOT stored here: it is always
 * `src/functions/commands/${command}.js`, which `cli/` can derive from the
 * base name. Only the export symbol varies (e.g. `ts-scan` → `handleScanFile`).
 */
export const COMMAND_HANDLER_EXPORTS: Record<CommandBaseName, string> = {
  "create-command": "handleCreateCommand",
  "create-flag": "handleCreateFlag",
  doctor: "handleDoctor",
  health: "handleHealth",
  init: "handleInit",
  log: "handleLog",
  "ts-functions": "handleAuditFunctions",
  "ts-scan": "handleScanFile",
  "ai": "aiHandle",
};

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
    command: "create-command",
    description:
      "Scaffold a new subcommand (3 placeholder modules + COMMAND_BASE_NAMES/COMMAND_FLAG_MATRIX update)",
    flags: [
      { flag: "force" },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "create-flag",
    description:
      "Scaffold a new flag (3 placeholder modules + proposal doc + IMPLEMENTED_FLAGS update)",
    flags: [
      { flag: "force" },
      { flag: "print" },
      { flag: "save" },
    ],
  },
  {
    command: "ts-functions",
    description:
      "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi ts-scan)",
    flags: [
      { flag: "folder" },
      {
        flag: "file",
        comingFlag: "docs/id/proposals/flags/file.md",
        note: "--file (single-file audit target) — proposed, not yet implemented (mutually exclusive with --folder)",
      },
      { flag: "print" },
      { flag: "save" },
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
    description: "Verify src/ structure against docs/id/proposals/src-structure.md",
    flags: [
      { flag: "fix" },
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
    command: "ts-scan",
    description: "Scan for .ts/.tsx/.mts files (extension set hardcoded) in the project",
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
  {
    command: "ai",
    description: "<TODO>",
    flags: [
      { flag: "print" },
      { flag: "save" },
    ],
  },

] as const;
