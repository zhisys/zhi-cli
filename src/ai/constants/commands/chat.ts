/**
 * `zhi-ai` domain — constants for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

/** Timeout (ms) for one `zhi-ai chat` LLM call (chat.md §6). */
export const AI_CHAT_TIMEOUT_MS: number = 30_000;

/** Extra attempts after a timeout (chat.md §6.5: total 1 + 3 = 4 attempts). */
export const AI_CHAT_TIMEOUT_RETRIES: number = 3;

/** Directory (relative to `.zhi/`) holding chat session JSON files. */
export const AI_CHAT_SESSIONS_DIR: string = "ai-chat-sessions";

/** Prompt shown when stdin is a TTY. */
export const AI_CHAT_PROMPT: string = "> ";

/** Slash commands offered by `TextInput` suggestions/autocomplete (chat.md §3). */
export const AI_CHAT_COMMANDS = ["/quit"] as const;
