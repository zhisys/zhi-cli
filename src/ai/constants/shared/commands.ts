/**
 * `zhi-ai` domain — single source of truth for subcommand base names.
 *
 * `zhi-ai` has 2 actions: `init` and `test` (1 positional arg, no nested
 * subcommands — docs/id/ai/proposals/commands/{init,test}.md).
 *
 * Consumed by `src/ai/index.ts` (data-driven dispatch via
 * `AI_COMMAND_FLAG_MATRIX` + `AI_MODULES` + `AI_COMMAND_HANDLER_EXPORTS`).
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

/**
 * Handler export-name lookup (string-based dispatch).
 *
 * Maps each AI command base name to the exported handler symbol in
 * `src/ai/functions/commands/<module>.js`. `src/ai/index.ts` keeps a
 * static import table (`AI_MODULES`) and resolves the named export through
 * this map — `constants/` carries no `functions/*` import (rule §4).
 */
export const AI_COMMAND_HANDLER_EXPORTS: Record<AiCommandBaseName, string> = {
  init: "handleAiInit",
  test: "handleAiTest",
  "chat": "chatHandle",
};
