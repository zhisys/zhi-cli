import type { FlagBaseName } from "../../../cli/constants/shared/flags.js";

/**
 * `zhi-ai` domain — single source of truth for subcommand base names.
 *
 * `zhi-ai` has 2 actions: `init` and `test` (1 positional arg, no nested
 * subcommands — docs/id/ai/proposals/commands/{init,test}.md).
 *
 * Consumed by `src/ai/index.ts` (data-driven dispatch via
 * `COMMAND_FLAG_MATRIX` + `MODULES` + `COMMAND_HANDLER_EXPORTS`) and
 * `zhi-cli health --fix` (auto-create placeholder modules under
 * `src/ai/{functions,constants,types}/commands/`).
 *
 * Mirror of `src/cli/constants/shared/commands.ts` COMMAND_BASE_NAMES —
 * this domain keeps its own list because `zhi-ai` is a separate CLI
 * (Fix #40–#42); adding a new action here requires an entry in
 * `MODULES` + `COMMAND_FLAG_MATRIX` in the same commit.
 */
export const AI_COMMAND_BASE_NAMES = [
  "init",
  "test",
] as const;

export type AiCommandBaseName = (typeof AI_COMMAND_BASE_NAMES)[number];

// ---------------------------------------------------------------------------
// Command ↔ flag combination
// ---------------------------------------------------------------------------

/**
 * One row of `AI_COMMAND_FLAG_MATRIX` (same shape as
 * `CommandFlagEntry` in `src/cli/constants/shared/commands.ts`).
 *
 * - `flag: FlagBaseName` — the flag is accepted by this command
 *   (parsed by its handler via the shared `resolverFlags`).
 * - `flag: null` — the flag is NOT accepted; `note` explains why.
 *
 * The flag *type* (`FlagBaseName`) is shared with `src/cli/*` — a flag
 * name like `folder` or `json` is the same token regardless of domain
 * (Fix #40: `src/ai/*` imports from `src/cli/*`, never duplicates).
 * The *matrix* is domain-specific: `zhi-ai init` accepts `--folder`,
 * `zhi-ai test` does not.
 */
export type AiCommandFlagEntry =
  | {
      flag: FlagBaseName;
      /** Why this flag is unavailable for this command. */
      note?: string;
      /** Reference to a not-yet-implemented flag (proposal / changelog). */
      comingFlag?: string;
    }
  | {
      flag: null;
      note: string;
      comingFlag?: undefined;
    };

export interface AiCommandFlagCombination {
  command: AiCommandBaseName;
  /** One-line description for help output. */
  description: string;
  flags: readonly AiCommandFlagEntry[];
}

/**
 * Handler export-name lookup (string-based dispatch).
 *
 * Maps each AI command base name to the exported handler symbol in
 * `src/ai/functions/commands/<module>.js`. `src/ai/index.ts` keeps a
 * static import table (`MODULES`) and resolves the named export through
 * this map — `constants/` carries no `functions/*` import (rule §4).
 */
export const AI_COMMAND_HANDLER_EXPORTS: Record<AiCommandBaseName, string> = {
  init: "handleAiInit",
  test: "handleAiTest",
};

// ---------------------------------------------------------------------------
// Matrix
// ---------------------------------------------------------------------------

/**
 * Which flags each `zhi-ai` action actually accepts, per its parser
 * (verified against `src/ai/functions/commands/{init,test}.ts`).
 *
 * - `init`: `--folder <dir>`, `--print`, `--json`, `--save`
 *   (`parseAiInitArgs`, init.md §3).
 * - `test`: `--print`, `--json`, `--save`
 *   (`parseAiTestArgs`, test.md §3).
 *
 * Single source of truth for `zhi-ai` help output (domain-specific
 * variant of `src/cli/index.ts` `printHelp`).
 */
export const AI_COMMAND_FLAG_MATRIX: readonly AiCommandFlagCombination[] = [
  {
    command: "init",
    description:
      "Prepare repo for AI consumption (deterministic, no LLM call)",
    flags: [
      { flag: "folder" },
      { flag: "print" },
      { flag: "json" },
      { flag: "save" },
    ],
  },
  {
    command: "test",
    description:
      "Validate AI-ready environment + run 1 LLM echo check",
    flags: [
      { flag: "print" },
      { flag: "json" },
      { flag: "save" },
    ],
  },
] as const;
