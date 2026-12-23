/**
 * `zhi-ai` domain — types for `zhi-ai test` (validation + LLM echo).
 *
 * Proposal: docs/id/ai/proposals/commands/test.md §4.
 *
 * Shared payload types (`AiTestCheck`, `AiTestResult`, …) live in
 * `../init.js` — `test` re-exports them so each action keeps its own
 * 1:1 module (`src-structure.md` §3). Type-only module: no runtime values.
 */

export type {
  AiAction,
  AiAuditRef,
  AiContextPayload,
  AiFileRef,
  AiGitStatus,
  AiHealthSummary,
  AiSetupResult,
  AiSetupStep,
  AiSetupStepStatus,
  AiState,
  AiTestCheck,
  AiTestResult,
} from "./init.js";
