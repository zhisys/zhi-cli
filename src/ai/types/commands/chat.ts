/**
 * `zhi-ai` domain — session types for `zhi-ai chat`.
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

/** Roles persisted in a chat session. */
export type AiChatRole = "user" | "assistant";

/** One persisted chat message. */
export interface AiChatMessage {
  readonly role: AiChatRole;
  readonly content: string;
  readonly ts: string;
}

/** Session document stored at `.zhi/ai-chat-sessions/<id>.json`. */
export interface AiChatSession {
  readonly id: string;
  readonly model: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly AiChatMessage[];
}
