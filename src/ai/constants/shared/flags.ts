import type {
  ImplementedFlag,
  ValueFlag,
} from "../../../cli/constants/shared/flags.js";

/**
 * `zhi-ai` domain — single source of truth for flags actually parsed by
 * `zhi-ai` handlers (verified against `src/ai/functions/commands/*.ts`,
 * 2026-12-24).
 *
 * These are the flags `zhi-ai init` / `zhi-ai test` accept. The *types*
 * (`ImplementedFlag`, `ValueFlag`) are shared with `src/cli/*` (single
 * source of truth in `src/cli/constants/shared/flags.ts`) — these lists
 * are the domain-scoped SUBSET, not a duplicate.
 *
 * Consumed by `AI_COMMAND_FLAG_MATRIX` (`./command-flag-matrix.js`) to
 * declare which flags each action accepts, and by `src/ai/index.ts` help
 * output.
 *
 * Note: `zhi-ai` uses the shared `resolverFlags` (from `src/cli/*`) which
 * is driven by the full `IMPLEMENTED_FLAGS`/`VALUE_FLAGS`. These lists are
 * documentation + the matrix's data source, not the parser's registry —
 * the parser still accepts any `IMPLEMENTED_FLAGS` entry. An unknown flag
 * reaches a `zhi-ai` handler only via the shared resolver, so per-action
 * validation (`parsed.unknown` → USAGE) is what enforces these lists.
 */

// ---------------------------------------------------------------------------
// Implemented flags (parsed by at least one `zhi-ai` handler today)
// ---------------------------------------------------------------------------

export const AI_IMPLEMENTED_FLAGS: readonly ImplementedFlag[] = [
  "folder",
  "json",
  "print",
  "save",
  "help",
  "text",
];

// ---------------------------------------------------------------------------
// Value flags (take a value; subset of `VALUE_FLAGS`)
// ---------------------------------------------------------------------------

/**
 * Flags that take a value, scoped to `zhi-ai`. Mirrors
 * `VALUE_FLAGS` in `src/cli/constants/shared/flags.ts` but lists only
 * the entries `zhi-ai` handlers actually read (`folder` via
 * `parseAiInitArgs`).
 */
export const AI_VALUE_FLAGS: readonly ValueFlag[] = [
  "folder",
  "text",
];

export type AiValueFlag = (typeof AI_VALUE_FLAGS)[number];

// ---------------------------------------------------------------------------
// Union
// ---------------------------------------------------------------------------

export type AiFlagBaseName =
  | (typeof AI_IMPLEMENTED_FLAGS)[number]
  | (typeof AI_VALUE_FLAGS)[number];
