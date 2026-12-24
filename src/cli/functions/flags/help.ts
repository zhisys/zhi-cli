/**
 * `--help` / `-h` flag for `zhi-cli` — see
 * docs/id/cli/proposals/flags/help.md.
 *
 * Formatting lives in the master generator `functions/shared/help.ts`;
 * this module only decides WHICH help to show (global, one command, one
 * flag) and returns `ExitCode.OK` so the caller skips the requested
 * action. Invoking the help flag never runs the command's handler.
 */

import {
  HELP_FLAG_TOKENS,
  HELP_SUBCOMMAND,
} from "../../constants/flags/help.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import type { HelpRequest } from "../../types/flags/help.js";
import {
  generateCommandHelp,
  generateFlagHelp,
} from "../shared/help.js";

/**
 * Whether a raw token is a help flag (`--help` or `-h`).
 *
 * @param token - one CLI argument
 * @returns `true` when the token requests help
 */
export function isHelpFlagToken(token: string): boolean {
  return (HELP_FLAG_TOKENS as readonly string[]).includes(token);
}

/**
 * Whether `argv` contains a help flag anywhere (`--help` / `-h`).
 *
 * @param argv - command arguments
 * @returns `true` when a help flag is present
 */
export function hasHelpFlag(argv: readonly string[]): boolean {
  return argv.some((arg) => isHelpFlagToken(arg));
}

/**
 * Parses the arguments of `zhi-cli help ...` into a `HelpRequest`.
 *
 * - positionals → `command` (first one only)
 * - flags (`--folder`, `--file=…`) → `flags` (names without leading dashes)
 * - the literal `help` token and `--help` / `-h` are ignored (they mean
 *   "show global help" when nothing else is given)
 *
 * @param args - arguments after the `help` subcommand
 * @returns the parsed help request
 */
export function parseHelpArgs(args: readonly string[]): HelpRequest {
  const positionals: string[] = [];
  const flags: string[] = [];

  for (const arg of args) {
    if (arg.startsWith("-")) {
      if (isHelpFlagToken(arg)) continue;
      const name = arg.replace(/^--?/, "").split("=")[0] ?? "";
      if (name !== "" && name !== HELP_SUBCOMMAND) flags.push(name);
      continue;
    }
    if (arg !== HELP_SUBCOMMAND) positionals.push(arg);
  }

  const command = positionals[0];
  return command === undefined ? { flags } : { command, flags };
}

/**
 * Prints help for `zhi-cli help ...` arguments:
 * - no args → global help
 * - `<command>` → command help
 * - `--<flag>` → flag help across commands
 * - `<command> --<flag>` → flag help scoped to one command
 *
 * @param args - arguments after the `help` subcommand
 * @returns nothing (writes to stdout)
 */
export function printHelpArgs(args: readonly string[]): void {
  const { command, flags } = parseHelpArgs(args);
  if (flags.length === 0) {
    console.log(generateCommandHelp(command));
    return;
  }
  console.log(
    flags
      .map((flag) => generateFlagHelp(flag, command))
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
export function handleHelpCommand(args: readonly string[]): ExitCode {
  printHelpArgs(args);
  return ExitCode.OK;
}

/**
 * Help gate for a command's arguments.
 *
 * - When `command` is given: if `argv` contains `--help` / `-h`, prints that
 *   command's help and returns `ExitCode.OK` (the caller MUST skip the
 *   action). Otherwise returns `undefined`.
 * - When `command` is omitted: if `argv` contains a help flag, prints the
 *   help requested by the remaining arguments and returns `ExitCode.OK`.
 *
 * @param argv - arguments to inspect
 * @param command - command base name, or `undefined` for global position
 * @returns `ExitCode.OK` when help was printed, `undefined` when the action
 *          should proceed
 */
export function handleHelpFlag(
  argv: readonly string[],
  command?: string,
): ExitCode | undefined {
  if (command !== undefined) {
    if (!hasHelpFlag(argv)) return undefined;
    console.log(generateCommandHelp(command));
    return ExitCode.OK;
  }

  const helpIndex = argv.findIndex((arg) => isHelpFlagToken(arg));
  if (helpIndex === -1) return undefined;
  printHelpArgs(argv.filter((_, index) => index !== helpIndex));
  return ExitCode.OK;
}
