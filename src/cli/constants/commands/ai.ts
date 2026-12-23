/**
 * Constants for `zhi-cli ai` — see docs/id/cli/proposals/commands/ai.md.
 */

/** Default snapshot folder for `zhi-cli ai setup` (same as ts-scan/ts-functions). */
export const AI_DEFAULT_FOLDER: string = "src";

/**
 * Default `ai` block written to `.zhi.json` by `zhi-cli ai setup` when the
 * block is missing (docs/id/cli/proposals/commands/ai.md §3 #13, §11).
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

