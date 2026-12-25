import type { AiCommandBaseName } from "./commands.js";
import * as aiInitModule from "../../functions/commands/init.js";
import * as aiTestModule from "../../functions/commands/test.js";
import * as aiChatModule from "../../functions/commands/chat.js";

/**
 * Static import table: AI command base name → its module.
 *
 * Mirror of `src/cli/constants/shared/modules.ts` (`MODULES`).
 * `src/ai/` may import `functions/*` (rule §4), but `constants/` may NOT
 * import `functions/*` for its own domain — so this table lives in
 * `constants/shared/modules.ts` and re-exports the module namespace
 * objects for `src/ai/index.ts` to look up handler exports (resolved by
 * name via `AI_COMMAND_HANDLER_EXPORTS`).
 *
 * Partial, not full `Record<AiCommandBaseName, unknown>`: a newly
 * scaffolded action has no entry until the user adds its import and
 * rebuilds — `resolveHandler` returns `undefined` for missing modules
 * → "Unknown action" until then.
 */
export const AI_MODULES: Partial<Record<AiCommandBaseName, unknown>> = {
  init: aiInitModule,
  test: aiTestModule,
  chat: aiChatModule,
};
