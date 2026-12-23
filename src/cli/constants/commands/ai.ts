/**
 * Constants for `zhi-ai init` (setup) — see docs/id/ai/proposals/commands/init.md.
 * (Domain `zhi-ai` terpisah dari `zhi-cli`; file ini tetap di `zhi-cli`
 * karena operasi init juga dijalankan dari `zhi-cli ai setup` selama
 * transisi. Setelah `zhi-ai` berdiri sendiri, konstanta ini dipindahkan
 * ke `src-zhi-ai/constants/commands/ai.ts`.)
 */

/** Default snapshot folder for `zhi-ai init` (same as ts-scan/ts-functions). */
export const AI_DEFAULT_FOLDER: string = "src";

/**
 * Default `ai` block written to `.zhi.json` by `zhi-ai init` when the
 * block is missing (docs/id/ai/proposals/commands/init.md §3 #12, §6).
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

