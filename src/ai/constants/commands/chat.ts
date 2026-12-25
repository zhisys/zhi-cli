/**
 * `zhi-ai` domain — constants for `zhi-ai chat` (interactive session chat).
 *
 * Proposal: docs/id/ai/proposals/commands/chat.md
 */

import type { ChatCompletionTool } from "openai/resources/chat/completions";

/** Timeout (ms) for one `zhi-ai chat` LLM call (chat.md §6). */
export const AI_CHAT_TIMEOUT_MS: number = 30_000;

/** Extra attempts after a timeout (chat.md §6.5: total 1 + 3 = 4 attempts). */
export const AI_CHAT_TIMEOUT_RETRIES: number = 3;

/** Directory (relative to `.zhi/`) holding chat session JSON files. */
export const AI_CHAT_SESSIONS_DIR: string = "ai-chat-sessions";

/** Prompt shown when stdin is a TTY. */
export const AI_CHAT_PROMPT: string = "> ";

/** Slash commands recognised by the chat session (chat.md §3). */
export const AI_CHAT_COMMANDS = [
  "/system",
  "/developer",
  "/tool",
  "/quit",
] as const;

/** Pilihan MultiSelect saat command baru masuk (chat.md §3 no. 11). */
export const AI_CHAT_QUIT_OPTIONS = [
  { value: "/quit", label: "/quit" },
] as const;

/** Allowlist tool names the model may request (chat.md §5.5). */
export const AI_CHAT_TOOLS: readonly ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "curl",
      description: "Run curl with an argv array (no shell). Use for URLs/links.",
      parameters: {
        type: "object",
        properties: {
          argv: {
            type: "array",
            items: { type: "string" },
            description: "Arguments after `curl` (e.g. ['-s','https://example.com']).",
          },
        },
        required: ["argv"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "node",
      description:
        "Run node with an argv array (no shell). Use for reading/writing files and scripts.",
      parameters: {
        type: "object",
        properties: {
          argv: {
            type: "array",
            items: { type: "string" },
            description: "Arguments after `node` (e.g. ['-e','console.log(1)']).",
          },
        },
        required: ["argv"],
        additionalProperties: false,
      },
    },
  },
];

/** Timeout (ms) for one tool execution (chat.md §6.7). */
export const AI_CHAT_TOOL_TIMEOUT_MS: number = 30_000;

/** Maximum characters of combined stdout+stderr kept from one tool call. */
export const AI_CHAT_TOOL_MAX_OUTPUT: number = 20_000;

/** Maximum tool-call rounds per user turn (chat.md §6.7). */
export const AI_CHAT_TOOL_MAX_ROUNDS: number = 4;

/** Reference system prompts offered by the system wizard (chat.md §6.8). */
export const AI_CHAT_SYSTEM_REFERENCES = [
  {
    value: "frontend",
    label: "frontend",
    content:
      "Kamu adalah asisten frontend. Fokus pada UI/UX, aksesibilitas, dan performa web.",
  },
  {
    value: "backend",
    label: "backend",
    content:
      "Kamu adalah asisten backend. Fokus pada API, basis data, keamanan, dan skalabilitas.",
  },
  {
    value: "fullstack",
    label: "fullstack",
    content:
      "Kamu adalah asisten fullstack. Bantu alur end-to-end dari UI sampai API dan basis data.",
  },
  {
    value: "devops",
    label: "devops",
    content:
      "Kamu adalah asisten devops. Fokus pada otomasi, CI/CD, deployment, dan observabilitas.",
  },
  {
    value: "data",
    label: "data",
    content:
      "Kamu adalah asisten data. Fokus pada analisis data, pipeline, dan kualitas data.",
  },
  {
    value: "mobile",
    label: "mobile",
    content:
      "Kamu adalah asisten mobile. Fokus pada pengalaman pengguna dan performa aplikasi mobile.",
  },
] as const;
