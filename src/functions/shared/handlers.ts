import {
  COMMAND_HANDLER_EXPORTS,
} from "../../constants/shared/commands.js";
import type { CommandBaseName } from "../../constants/shared/commands.js";
import { MODULES } from "../../constants/shared/modules.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";

export type Handler = (a: readonly string[]) => Promise<ExitCode>;

/**
 * Resolve a subcommand to its handler: pull the module from the static
 * table in `constants/shared/modules.ts`, read the handler export name
 * from `COMMAND_HANDLER_EXPORTS`, and look it up on the module.
 * Returns `undefined` when the command is unknown.
 */
export function resolveHandler(command: string): Handler | undefined {
  const exportName = (
    COMMAND_HANDLER_EXPORTS as Record<string, string>
  )[command];
  if (exportName === undefined) {
    return undefined;
  }
  const mod = MODULES[command as CommandBaseName] as
    | Record<string, unknown>
    | undefined;
  if (mod === undefined) return undefined;
  const handler = mod[exportName] as Handler | undefined;
  return typeof handler === "function" ? handler : undefined;
}
