/**
 * `zhi-ai` domain — constants for `zhi-ai test` (validation + LLM echo).
 *
 * Proposal: docs/id/ai/proposals/commands/test.md
 *
 * The shared AI constants (default folder, api-key env name, envelope
 * version) live in `./init.js` — `test` imports them from there so there
 * is a single source of truth (init.md §6). This module adds only the
 * constants that are specific to the `test` action.
 */

/**
 * LLM echo prompt used by the `llm-echo` check (test.md §4.2) — a
 * trivial prompt with a small `max_tokens` budget (minimal cost).
 */
export const AI_LLM_ECHO_PROMPT: string = "Reply with exactly: pong";

/**
 * `max_tokens` budget for the `llm-echo` call (test.md §4.2).
 */
export const AI_LLM_ECHO_MAX_TOKENS: number = 8;

/**
 * Timeout (ms) for the `llm-echo` LLM call (test.md §4.2: "Timeout
 * wajar (mis. 30s) → lewat dari itu = fail").
 */
export const AI_LLM_ECHO_TIMEOUT_MS: number = 30_000;

/**
 * `AiTestCheck.name` values, in stable execution order (test.md §2).
 * Used to keep the check list and the text output aligned.
 */
export const AI_TEST_CHECK_NAMES = [
  "envelope-parseable",
  "summary-consistent",
  "no-llm-dep",
  "destructive-guard",
  "ai-config-secret-free",
  "llm-echo",
] as const;

export type AiTestCheckName = (typeof AI_TEST_CHECK_NAMES)[number];
