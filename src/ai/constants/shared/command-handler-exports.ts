import type { AiCommandBaseName } from "./commands.js";

/**
 * Handler export-name lookup (string-based dispatch).
 *
 * Maps each AI command base name to the exported handler symbol in
 * `src/ai/functions/commands/<module>.js`. `src/ai/index.ts` keeps a
 * static import table (`AI_MODULES`) and resolves the named export through
 * this map — `constants/` carries no `functions/*` import (rule §4).
 *
 * Mirror of `src/cli/constants/shared/command-handler-exports.ts`.
 */
export const AI_COMMAND_HANDLER_EXPORTS: Record<AiCommandBaseName, string> = {
  init: "handleAiInit",
  test: "handleAiTest",
  chat: "chatHandle",
};
