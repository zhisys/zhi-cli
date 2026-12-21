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

/**
 * Every flag base name that appears in any subcommand parser,
 * independent of whether a dedicated flags/ module exists.
 *
 * - `folder`, `limit`, `print`, `save` — have placeholder modules in
 *   `src/{functions,constants,types}/flags/` (see
 *   `src/constants/shared/flags.ts`).
 * - `ext`, `root` (scan-file), `paths`, `force`, `since` (log) —
 *   parsed inline; no dedicated module yet.
 * - `fix` — proposed (docs/id/flags/fix.md), not yet implemented.
 *
 * Note: `--ext` and `--root` are repeatable/value-taking; `--limit`
 * and `--since` take an argument. All are listed here because they
 * participate in command/flag combinations.
 */
export const FLAG_BASE_NAMES_ALL = [
  "ext",
  "fix",
  "folder",
  "force",
  "limit",
  "paths",
  "print",
  "root",
  "save",
  "since",
] as const;

export type FlagBaseNameAll = (typeof FLAG_BASE_NAMES_ALL)[number];

export interface CommandFlagCombination {
  command: CommandBaseName;
  flags: readonly FlagBaseNameAll[];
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
    flags: ["folder", "print", "save"],
  },
  {
    command: "doctor",
    flags: ["print", "save"],
  },
  {
    command: "health",
    flags: ["fix", "print", "save"],
  },
  {
    command: "init",
    flags: ["print"],
  },
  {
    command: "log",
    flags: ["force", "limit", "print", "save", "since"],
  },
  {
    // --symbols was removed on 2026-12-22 (detail-symbol mode is now
    // the default; --paths is the opt-out). --root & --limit are
    // parsed inline. See src/cli/commands/scan-file.ts.
    command: "scan-file",
    flags: ["ext", "folder", "limit", "paths", "print", "root", "save"],
  },
] as const;
