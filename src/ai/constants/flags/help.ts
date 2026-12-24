/**
 * Constants for the `help` flag of `zhi-ai` — see
 * docs/id/ai/proposals/flags/help.md.
 *
 * The formatting/usage text is produced by the master generator
 * `src/cli/functions/shared/help.ts`; this module only supplies the
 * `zhi-ai` domain configuration (binary name, labels, built-in rows,
 * matrix, value flags).
 */

import type { HelpDomainOptions } from "../../../cli/types/shared/help.js";
import { AI_COMMAND_FLAG_MATRIX } from "../shared/command-flag-matrix.js";
import { AI_VALUE_FLAGS, type AiFlagBaseName } from "../shared/flags.js";
import type { AiCommandBaseName } from "../shared/commands.js";

/** Flag tokens that request help, accepted before or after an action. */
export const AI_HELP_FLAG_TOKENS = ["--help", "-h"] as const;

/** Built-in subcommand that only prints help. */
export const AI_HELP_SUBCOMMAND = "help" as const;

/** Built-in rows shown in the `zhi-ai` global help. */
export const AI_HELP_BUILTINS: readonly (readonly [string, string])[] = [
  ["(none)", "Show this help"],
  ["help", "Show help (global, one action, or one flag)"],
  ["version", "Show version"],
];

/**
 * Domain options for `zhi-ai` help — passed to the master generators in
 * `src/cli/functions/shared/help.ts`.
 */
export const AI_HELP_OPTIONS: HelpDomainOptions<
  AiCommandBaseName,
  AiFlagBaseName
> = {
  binary: "zhi-ai",
  title: "zhi-ai — Zhi AI Domain CLI (@zhisystem/zhi-ai)",
  rowLabel: "Actions",
  rowNoun: "action",
  optionsLabel: "flags",
  matrix: AI_COMMAND_FLAG_MATRIX,
  valueFlags: AI_VALUE_FLAGS,
  builtins: AI_HELP_BUILTINS,
};
