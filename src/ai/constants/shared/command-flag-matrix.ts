/**
 * Command ↔ flag matrix for `zhi-ai` — which flags each action actually
 * accepts, keyed by action base name and then by flag base name.
 *
 * Shape mirrors `COMMAND_FLAG_MATRIX` in
 * `src/cli/constants/shared/command-flag-matrix.ts`:
 * `CommandFlagMatrix<AiCommandBaseName, AiFlagBaseName>` — the generic
 * matrix type lives in `src/cli/types/shared/command-flag.ts` and is
 * parameterised by this domain's command/flag unions. `src/ai/*`
 * references `src/cli/*`, never duplicates.
 *
 * Single source of truth for `zhi-ai` help output (`src/ai/index.ts`).
 */
import type { CommandFlagMatrix } from "../../../cli/types/shared/command-flag.js";
import type { AiCommandBaseName } from "./commands.js";
import type { AiFlagBaseName } from "./flags.js";

/**
 * Which flags each `zhi-ai` action actually accepts, per its parser
 * (verified against `src/ai/functions/commands/{init,test}.ts`).
 *
 * - `init`: `--folder <dir>`, `--print`, `--json`, `--save`
 *   (`parseAiInitArgs`, init.md §3).
 * - `test`: `--print`, `--json`, `--save`
 *   (`parseAiTestArgs`, test.md §3).
 */
export const AI_COMMAND_FLAG_MATRIX: CommandFlagMatrix<
  AiCommandBaseName,
  AiFlagBaseName
> = {
  init: {
    description:
      "Prepare repo for AI consumption (deterministic, no LLM call)",
    flags: {
      folder: {
        description: "Limit the operation to a subtree",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
    },
  },
  test: {
    description:
      "Validate AI-ready environment + run 1 LLM echo check",
    flags: {
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
    },
  },
  "chat": {
    description: "Chat with the initialized AI (one-shot, requires --text)",
    flags: {
      text: {
        description: "Prompt text to send to the AI (required)",
      },
    },
  },
};
