/**
 * `zhi-ai` domain — constants for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

/** Timeout (ms) for one `zhi-ai chat` LLM call (chat.md §6). */
export const AI_CHAT_TIMEOUT_MS: number = 30_000;

/** Directory (relative to `.zhi/`) holding chat session JSON files. */
export const AI_CHAT_SESSIONS_DIR: string = "ai-chat-sessions";

/** Prompt shown when stdin is a TTY. */
export const AI_CHAT_PROMPT: string = "> ";

/** Inputs that end the chat loop (case-insensitive). */
export const AI_CHAT_EXIT_COMMANDS = ["exit", "quit", "/exit"] as const;
