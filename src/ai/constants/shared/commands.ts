/**
 * `zhi-ai` domain — single source of truth for subcommand base names.
 *
 * `zhi-ai` has 2 actions: `init` and `test` (1 positional arg, no nested
 * subcommands — docs/id/ai/proposals/commands/{init,test}.md).
 *
 * Consumed by `src/ai/index.ts` (data-driven dispatch via
 * `AI_COMMAND_FLAG_MATRIX` + `AI_MODULES` + `AI_COMMAND_HANDLER_EXPORTS`
 * — the last one lives in `./command-handler-exports.ts`).
 *
 * Mirror of `src/cli/constants/shared/commands.ts` COMMAND_BASE_NAMES —
 * this domain keeps its own list because `zhi-ai` is a separate CLI
 * (Fix #40–#42); adding a new action here requires an entry in
 * `AI_MODULES` + `AI_COMMAND_FLAG_MATRIX` (`./command-flag-matrix.ts`)
 * in the same commit.
 *
 * The command↔flag matrix types (`CommandFlagEntry`,
 * `CommandFlagCombination`, `CommandFlagMatrix`) live in
 * `src/cli/types/shared/command-flag.ts` — `src/ai/*` references
 * `src/cli/*`, never duplicates.
 */
export const AI_COMMAND_BASE_NAMES = [
  "init",
  "test",
  "chat",
] as const;

export type AiCommandBaseName = (typeof AI_COMMAND_BASE_NAMES)[number];
