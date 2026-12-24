import type { FlagBaseName } from "./flags.js";

/**
 * Single source of truth: the base names of every `zhi-cli` subcommand
 * whose logic lives in (or will live in) a commands/ module.
 *
 * Consumed by `zhi-cli doctor --health --fix` (docs/id/cli/proposals/flags/fix.md §4) to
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
 * One flag entry of `COMMAND_FLAG_MATRIX` (`command-flag-matrix.ts`).
 *
 * The entry is keyed by the flag base name in `CommandFlagCombination.flags`
 * (`Partial<Record<FlagBaseName, Omit<CommandFlagEntry, "flag">>>`), so
 * `flag` is carried here only for standalone references to the full entry
 * shape.
 *
 * - `description` — human-readable summary for help output.
 * - `requiredFlags` — flag that MUST accompany this flag when it is supplied
 *   (e.g. doctor's `fix` requires `health`). Absent = no requirement.
 * - `note` — why this flag is unavailable for this command (removed, rejected
 *   by design, only meaningful for another command, …).
 * - `comingFlag` — reference to the proposal / changelog entry for a
 *   not-yet-implemented flag (same reference as `COMING_FLAGS[].comingFlag`
 *   in `src/cli/constants/shared/flags.ts`).
 */
export interface CommandFlagEntry {
  flag: FlagBaseName;
  /** Human-readable summary for help output. */
  description: string;
  /** Flag that must be supplied together with this flag. */
  requiredFlags?: FlagBaseName;
  /** Why this flag is unavailable for this command (when it is not accepted). */
  note?: string;
  /** Reference to the proposal / changelog entry for a not-yet-implemented flag. */
  comingFlag?: string;
}

export interface CommandFlagCombination {
  command: CommandBaseName;
  /** One-line description for help output. */
  description: string;
  /**
   * Flags accepted by this command, keyed by flag base name. A flag that the
   * command does NOT accept is either omitted or present with a `note`
   * explaining why.
   */
  flags: Partial<Record<FlagBaseName, Omit<CommandFlagEntry, "flag">>>;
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
  init: "handleInit",
  log: "handleLog",
  "ts-functions": "handleAuditFunctions",
  "ts-scan": "handleScanFile",
};
