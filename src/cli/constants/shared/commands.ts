import type { FlagBaseName } from "./flags.js";

/**
 * Single source of truth: the base names of every `zhi-cli` subcommand
 * whose logic lives in (or will live in) a commands/ module.
 *
 * Consumed by `zhi-cli health --fix` (docs/id/cli/proposals/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/commands/`.
 *
 * Keep in sync with `src/cli/commands/` — every entry here must have
 * a matching handler file there (rule 1:1, docs/id/cli/proposals/src-structure.md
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
 * Every entry carries:
 * - `description` — human-readable summary for help output.
 * - `required` — whether the flag must be supplied when invoking this command
 *   (`false` for `flag: null` entries).
 *
 * An optional `comingFlag` (only meaningful when `flag` names a
 * flag that is not yet implemented) carries the same reference as
 * `COMING_FLAGS[].comingFlag` in `src/constants/shared/flags.ts`.
 */
export type CommandFlagEntry =
  | {
      flag: FlagBaseName;
      /** Human-readable summary for help output. */
      description: string;
      /** Whether the flag must be supplied when invoking this command. */
      required: boolean;
      /** Why this flag is unavailable for this command (required when `flag` names a coming flag). */
      note?: string;
      /** Reference to the proposal / changelog entry for a not-yet-implemented flag. */
      comingFlag?: string;
    }
  | {
      flag: null;
      /** Human-readable summary for help output. */
      description: string;
      /** Unavailable flags are never required. */
      required: boolean;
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
};

// ---------------------------------------------------------------------------
// Matrix
// ---------------------------------------------------------------------------

/**
 * Which flags each subcommand actually accepts, per its parser
 * (verified against `src/cli/commands/*.ts`, 2026-12-22).
 *
 * This is the single source of truth for
 * `zhi-cli health`'s flag-combination checks (`--only`, `--skip` v2) and
 * for `zhi-cli ts-functions`'s `unknown-flag` detection.
 */
export const COMMAND_FLAG_MATRIX: readonly CommandFlagCombination[] = [
  {
    command: "create-command",
    description:
      "Scaffold a new subcommand (3 placeholder modules + COMMAND_BASE_NAMES/COMMAND_FLAG_MATRIX update)",
    flags: [
      {
        flag: "force",
        description: "Override existing placeholder files",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
    ],
  },
  {
    command: "create-flag",
    description:
      "Scaffold a new flag (3 placeholder modules + proposal doc + IMPLEMENTED_FLAGS update)",
    flags: [
      {
        flag: "force",
        description: "Override existing placeholder files",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
    ],
  },
  {
    command: "ts-functions",
    description:
      "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi-cli ts-scan)",
    flags: [
      {
        flag: "folder",
        description: "Limit the audit to a subtree (required unless --file is given)",
        required: false,
      },
      {
        flag: "file",
        description: "Audit a single file (alternative to --folder)",
        required: false,
      },
      {
        flag: "fix",
        description: "Auto-repair findings (deterministic rewriters + LLM)",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
    ],
  },
  {
    command: "doctor",
    description: "Diagnose the environment (Node, build tooling, layout)",
    flags: [
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
    ],
  },
  {
    command: "health",
    description: "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
    flags: [
      {
        flag: "fix",
        description: "Auto-repair structural warnings (create placeholder modules)",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
    ],
  },
  {
    command: "init",
    description:
      "Scaffold per-project zhi state (.zhi.json, .zhi/, .gitignore, CHANGELOG_FIXES.md)",
    flags: [
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: null,
        description: "Save the result to .output/",
        required: false,
        note: "--save rejected by design (init.md decision #5: init produces state, not data to save)",
      },
    ],
  },
  {
    command: "log",
    description: "Show recorded command history (see .zhi/log.json)",
    flags: [
      {
        flag: "force",
        description: "Override safety guards",
        required: false,
      },
      {
        flag: "limit",
        description: "Limit the number of returned log entries",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
      {
        flag: "since",
        description: "Only show entries recorded since an ISO timestamp",
        required: false,
      },
      {
        flag: null,
        description: "Clear the recorded history",
        required: false,
        note: "--clear is a subcommand, not a flag; not listed here",
      },
    ],
  },
  {
    command: "ts-scan",
    description: "Scan for .ts/.tsx/.mts files (extension set hardcoded) in the project",
    flags: [
      {
        flag: "folder",
        description: "Limit the scan to a subtree (default: src)",
        required: false,
      },
      {
        flag: "file",
        description: "Scan a single file",
        required: false,
      },
      {
        flag: "limit",
        description: "Limit the number of returned files",
        required: false,
      },
      {
        flag: "print",
        description: "Print LLM-focused text (P1) output to stdout",
        required: false,
      },
      {
        flag: "save",
        description: "Save the result to .output/",
        required: false,
      },
      {
        flag: null,
        description: "Filter by file extension",
        required: false,
        note: "--ext removed on 2026-12-22 (extension set {ts,tsx,mts} is hardcoded in DEFAULT_SCAN_EXTS)",
      },
      {
        flag: null,
        description: "Set the scan root / output path list",
        required: false,
        note: "--root & --paths removed on 2026-12-22 (Fix #23, non-standard flags; --folder is the standard)",
      },
      {
        flag: null,
        description: "Toggle symbol-detail output mode",
        required: false,
        note: "--symbols removed on 2026-12-22 (detail-symbol mode is now the default)",
      },
    ],
  },
] as const;
