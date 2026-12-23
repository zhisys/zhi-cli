import type { CommandBaseName } from "./commands.js";
import * as createCommandModule from "../../functions/commands/create-command.js";
import * as createFlagModule from "../../functions/commands/create-flag.js";
import * as doctorModule from "../../functions/commands/doctor.js";
import * as healthModule from "../../functions/commands/health.js";
import * as initModule from "../../functions/commands/init.js";
import * as logModule from "../../functions/commands/log.js";
import * as tsFunctionsModule from "../../functions/commands/ts-functions.js";
import * as tsScanModule from "../../functions/commands/ts-scan.js";
import * as aiModule from "../../functions/commands/ai.js";

/**
 * Static import table: command base name → its module.
 *
 * `cli/` may import `functions/*` (rule §4), but `constants/` may NOT —
 * so this table lives in `constants/shared/modules.ts` and re-exports the
 * module namespace objects for `functions/shared/handlers.ts` to look up
 * handler exports (resolved by name via `COMMAND_HANDLER_EXPORTS`).
 *
 * Partial, not full `Record<CommandBaseName, unknown>`:
 * `zhi-cli create-command` can add new base names to `COMMAND_BASE_NAMES`
 * at runtime (writing `commands.ts`), but this static table is built at
 * compile time. A scaffolded command has no entry until the user adds
 * its import and rebuilds — `resolveHandler` returns `undefined` for
 * missing modules → "Unknown command" until then.
 */
export const MODULES: Partial<Record<CommandBaseName, unknown>> = {
  "create-command": createCommandModule,
  "create-flag": createFlagModule,
  doctor: doctorModule,
  health: healthModule,
  init: initModule,
  log: logModule,
  "ts-functions": tsFunctionsModule,
  "ts-scan": tsScanModule,
  ai: aiModule,
};
