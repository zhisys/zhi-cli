/**
 * Single source of truth: the base names of every `zhi-cli` subcommand
 * whose logic lives in (or will live in) a commands/ module.
 *
 * Consumed by `zhi-cli doctor --domain <domain> --fix` (docs/id/cli/proposals/flags/fix.md §4) to
 * auto-create placeholder modules under `src/{functions,constants,
 * types}/commands/`.
 *
 * Keep in sync with `src/cli/functions/commands/` — every entry here must have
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
  "create-domain",
] as const;

export type CommandBaseName = (typeof COMMAND_BASE_NAMES)[number];
