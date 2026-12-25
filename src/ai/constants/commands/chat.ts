/**
 * `zhi-ai` domain — constants for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

/** Timeout (ms) for one `zhi-ai chat` LLM call (chat.md §6). */
export const AI_CHAT_TIMEOUT_MS: number = 30_000;

/** Extra attempts after a timeout (chat.md §6.5: total 1 + 3 = 4 attempts). */
export const AI_CHAT_TIMEOUT_RETRIES: number = 3;

/** Loading indicator shown while waiting for the LLM (chat.md §6.4). */
export const AI_CHAT_LOADING_TEXT: string = "Loading ...,..,.";

/** Directory (relative to `.zhi/`) holding chat session JSON files. */
export const AI_CHAT_SESSIONS_DIR: string = "ai-chat-sessions";

/** Prompt shown when stdin is a TTY. */
export const AI_CHAT_PROMPT: string = "> ";

/** Inputs that end the chat loop (case-insensitive). */
export const AI_CHAT_EXIT_COMMANDS = ["exit", "quit", "/exit"] as const;
