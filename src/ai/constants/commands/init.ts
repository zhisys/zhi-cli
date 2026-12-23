/**
 * `zhi-ai` domain — AI context builder & validation (separate domain,
 * `@zhisystem/zhi-ai`; NOT a `zhi-cli` subcommand).
 *
 * Proposal:
 *   - init: docs/id/ai/proposals/commands/init.md
 *   - test: docs/id/ai/proposals/commands/test.md
 *
 * CLI shape: `zhi-ai <init|test> [flags]` — 1 positional argument
 * (`init` | `test`), no nested subcommands:
 *   - `zhi-ai init [--folder <dir>] [--print] [--json] [--save]`
 *     Prepares the repo for AI consumption (deterministic, no LLM call).
 *   - `zhi-ai test [--print] [--json] [--save]`
 *     5 deterministic checks + 1 real LLM call (`llm-echo` via `openai`);
 *     the echo check is skipped (not failed) when `AI_API_KEY` is absent.
 *
 * Layout follows the `src/cli/*` pattern (`docs/id/cli/proposals/src-structure.md`):
 *   src/ai/{functions,constants,types}/commands/{init,test}.ts
 * Existing `src/cli/*` modules are imported, never duplicated.
 */

// ---------------------------------------------------------------------------
// Constants — init (docs/id/ai/proposals/commands/init.md)
// ---------------------------------------------------------------------------

/** Default snapshot folder for `zhi-ai init` (same as ts-scan/ts-functions). */
export const AI_DEFAULT_FOLDER: string = "src";

/**
 * Default `ai` block written to `.zhi.json` by `zhi-ai init` when the
 * block is missing (init.md §3 #12, §6).
 */
export const AI_DEFAULT_CONFIG = {
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
} as const;

/**
 * Environment variable name for the AI API key. Lives ONLY in `.env`
 * (gitignored, GITIGNORE_MANDATORY) and is loaded via `dotenv`.
 * Never written to `.zhi.json` or any output.
 */
export const AI_API_KEY_ENV: string = "AI_API_KEY";

/**
 * Stable identifier for the output envelope shape — recorded in
 * `.zhi/ai.json` so v2 can detect staleness when the shape changes.
 */
export const AI_ENVELOPE_VERSION: string = "1";
