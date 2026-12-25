/**
 * `zhi-ai` domain — session types for `zhi-ai chat`.
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

/** Roles persisted in a chat session. */
export type AiChatRole =
  | "system"
  | "developer"
  | "user"
  | "assistant"
  | "tool";

/** One tool call requested by an assistant message. */
export interface AiChatToolCall {
  readonly id: string;
  readonly name: string;
  readonly arguments: string;
}

/** One persisted chat message. */
export interface AiChatMessage {
  readonly role: AiChatRole;
  readonly content: string;
  readonly ts: string;
  /** Present for `role: "tool"`; mapped to `tool_call_id` in the LLM request. */
  readonly toolCallId?: string;
  /** Present on an assistant message that requested tool calls. */
  readonly toolCalls?: readonly AiChatToolCall[];
}

/** Session document stored at `.zhi/ai-chat-sessions/<id>.json`. */
export interface AiChatSession {
  readonly id: string;
  readonly model: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly messages: readonly AiChatMessage[];
}
