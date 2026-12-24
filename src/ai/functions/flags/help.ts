/**
 * `--help` / `-h` flag for `zhi-ai` — see
 * docs/id/ai/proposals/flags/help.md.
 *
 * Master / formatter: `src/cli/functions/shared/help.ts` (shared with
 * `zhi-cli`). This module only supplies the `zhi-ai` domain options
 * (`AI_HELP_OPTIONS`), decides which help to show, and returns
 * `ExitCode.OK` so the caller skips the requested action.
 */

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import {
  generateCommandHelp,
  generateFlagHelp,
} from "../../../cli/functions/shared/help.js";
import {
  AI_HELP_FLAG_TOKENS,
  AI_HELP_OPTIONS,
  AI_HELP_SUBCOMMAND,
} from "../../constants/flags/help.js";
import type { AiHelpRequest } from "../../types/flags/help.js";

/**
 * Whether a raw token is a help flag (`--help` or `-h`).
 *
 * @param token - one CLI argument
 * @returns `true` when the token requests help
 */
export function isAiHelpFlagToken(token: string): boolean {
  return (AI_HELP_FLAG_TOKENS as readonly string[]).includes(token);
}

/**
 * Whether `argv` contains a help flag anywhere (`--help` / `-h`).
 *
 * @param argv - action arguments
 * @returns `true` when a help flag is present
 */
export function hasAiHelpFlag(argv: readonly string[]): boolean {
  return argv.some((arg) => isAiHelpFlagToken(arg));
}

/**
 * Parses the arguments of `zhi-ai help ...` into an `AiHelpRequest`.
 *
 * - positionals → `action` (first one only)
 * - flags (`--folder`, `--save=…`) → `flags` (names without leading dashes)
 * - the literal `help` token and `--help` / `-h` are ignored
 *
 * @param args - arguments after the `help` subcommand
 * @returns the parsed help request
 */
export function parseAiHelpArgs(args: readonly string[]): AiHelpRequest {
  const positionals: string[] = [];
  const flags: string[] = [];

  for (const arg of args) {
    if (arg.startsWith("-")) {
      if (isAiHelpFlagToken(arg)) continue;
      const name = arg.replace(/^--?/, "").split("=")[0] ?? "";
      if (name !== "" && name !== AI_HELP_SUBCOMMAND) flags.push(name);
      continue;
    }
    if (arg !== AI_HELP_SUBCOMMAND) positionals.push(arg);
  }

  const action = positionals[0];
  return action === undefined ? { flags } : { action, flags };
}

/**
 * Prints help for `zhi-ai help ...` arguments:
 * - no args → global help
 * - `<action>` → action help
 * - `--<flag>` → flag help across actions
 * - `<action> --<flag>` → flag help scoped to one action
 *
 * @param args - arguments after the `help` subcommand
 * @returns nothing (writes to stdout)
 */
export function printAiHelpArgs(args: readonly string[]): void {
  const { action, flags } = parseAiHelpArgs(args);
  if (flags.length === 0) {
    console.log(generateCommandHelp(action, AI_HELP_OPTIONS));
    return;
  }
  console.log(
    flags
      .map((flag) => generateFlagHelp(flag, action, AI_HELP_OPTIONS))
      .join("\n\n"),
  );
}

/**
 * Handles the `help` subcommand (and bare no-arg invocation / global
 * `--help`): prints the requested help and skips every action.
 *
 * @param args - arguments after `help` (empty for global help)
 * @returns `ExitCode.OK` — help never fails the run
 */
export function handleAiHelpCommand(args: readonly string[]): ExitCode {
  printAiHelpArgs(args);
  return ExitCode.OK;
}

/**
 * Help gate for an action's arguments.
 *
 * - When `action` is given: if `argv` contains `--help` / `-h`, prints that
 *   action's help and returns `ExitCode.OK` (the caller MUST skip the
 *   action). Otherwise returns `undefined`.
 * - When `action` is omitted: if `argv` contains a help flag, prints the
 *   help requested by the remaining arguments and returns `ExitCode.OK`.
 *
 * @param argv - arguments to inspect
 * @param action - action base name, or `undefined` for global position
 * @returns `ExitCode.OK` when help was printed, `undefined` when the action
 *          should proceed
 */
export function handleAiHelpFlag(
  argv: readonly string[],
  action?: string,
): ExitCode | undefined {
  if (action !== undefined) {
    if (!hasAiHelpFlag(argv)) return undefined;
    console.log(generateCommandHelp(action, AI_HELP_OPTIONS));
    return ExitCode.OK;
  }

  const helpIndex = argv.findIndex((arg) => isAiHelpFlagToken(arg));
  if (helpIndex === -1) return undefined;
  printAiHelpArgs(argv.filter((_, index) => index !== helpIndex));
  return ExitCode.OK;
}
