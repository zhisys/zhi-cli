/**
 * Central handler registry — maps each command base name to its
 * exported handler function in `src/functions/commands/<name>.ts`.
 *
 * Since Fix #19, handlers live in `functions/commands/` (the
 * `cli/commands/` layer was removed). This registry is the single
 * lookup table consumed by `src/cli/index.ts` for dispatch.
 *
 * Add a new subcommand = add the handler import below + add the
 * base name to `COMMAND_BASE_NAMES` (commands.ts) + update
 * `COMMAND_FLAG_MATRIX` (commands.ts).
 */

import type { CommandBaseName } from "./commands.js";
import type { ExitCode } from "./exit-codes.js";

import { handleAuditFunctions } from "../../functions/commands/ts-functions.js";
import { handleDoctor } from "../../functions/commands/doctor.js";
import { handleHealth } from "../../functions/commands/health.js";
import { handleInit } from "../../functions/commands/init.js";
import { handleLog } from "../../functions/commands/log.js";
import { handleScanFile } from "../../functions/commands/ts-scan.js";

/**
 * Handler signature: parse subcommand-local args, run the command,
 * return an ExitCode. All handlers accept `readonly string[]`.
 */
export type Handler = (argv: readonly string[]) => Promise<ExitCode>;

/**
 * Command base name → handler. One entry per subcommand.
 *
 * - `ts-functions` → `handleAuditFunctions` (zhi ts-functions)
 * - `doctor`       → `handleDoctor`
 * - `health`       → `handleHealth`
 * - `init`         → `handleInit`
 * - `log`          → `handleLog`
 * - `ts-scan`      → `handleScanFile` (zhi ts-scan)
 */
export const HANDLERS: Record<CommandBaseName, Handler> = {
  "ts-functions": handleAuditFunctions,
  doctor: handleDoctor,
  health: handleHealth,
  init: handleInit,
  log: handleLog,
  "ts-scan": handleScanFile,
};
