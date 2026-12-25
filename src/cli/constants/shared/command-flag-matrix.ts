/**
 * Command ↔ flag matrix for `zhi-cli` — which flags each subcommand
 * actually accepts, keyed by command base name and then by flag base name.
 *
 * Shape: `Record<CommandBaseName, Omit<CommandFlagCombination, "command">>`
 * where each command's `flags` is
 * `Partial<Record<FlagBaseName, Omit<CommandFlagEntry, "flag">>>`
 * (both types from `./commands.ts`). A flag that the command does NOT
 * accept is omitted, or present with a `note` explaining why (removed,
 * rejected by design, only valid on another command, …).
 *
 * Flag requirements (declarative — the matrix records them; handlers are
 * not changed by them):
 * - `requiredFlags` — OR-of-groups (see `RequiredFlagGroups`): at least
 *   one group must be fully present. `save` → `[["print"], ["print", "json"]]`
 *   (minimal `print`, or `print` + `json`); `file` → `[["folder"]]`;
 *   doctor's `fix` → `[["health"]]`.
 * - `valueIn` — the flag whose value is a folder that this flag's value
 *   must reside in: `file` → `"folder"` (the `--file` path must be inside
 *   the `--folder` subtree).
 *
 * This is the single source of truth for:
 * - `zhi-cli help` / `zhi-cli help <command>` flag listings (`src/cli/index.ts`)
 * - `zhi-cli doctor --health` flag-combination checks (v2 `--only`/`--skip`)
 * - `zhi-cli ts-functions` `unknown-flag` detection
 *
 * Verified against each handler's parser (2026-12-24): `resolverFlags()`-based
 * handlers accept every flag in `IMPLEMENTED_FLAGS`; `log` uses its own
 * `parseLogArgs()` and accepts only the flags listed below.
 */
import type { FlagBaseName } from "./flags.js";
import type { CommandBaseName } from "./commands.js";
import type { CommandFlagMatrix } from "./../../types/shared/command-flag.js";

export const COMMAND_FLAG_MATRIX: CommandFlagMatrix<CommandBaseName, FlagBaseName> = {
  "create-command": {
    description:
      "Scaffold a new subcommand (3 placeholder modules + COMMAND_BASE_NAMES/COMMAND_FLAG_MATRIX update)",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        note: "not accepted by create-command (no file is scanned)",
      },
      fix: {
        description: "Auto-repair findings",
        note: "not accepted by create-command (nothing to repair)",
      },
      folder: {
        description: "Limit the operation to a subtree",
        note: "not accepted by create-command (writes to fixed src/ paths)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by create-command (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned items",
        note: "not accepted by create-command",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of the new command (kebab-case)",
      },
      domain: {
        description: "Target domain (cli | ai); required",
      },
    },
  },
  "create-flag": {
    description:
      "Scaffold a new flag (3 placeholder modules + proposal doc + IMPLEMENTED_FLAGS update)",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        note: "not accepted by create-flag (no file is scanned)",
      },
      fix: {
        description: "Auto-repair findings",
        note: "not accepted by create-flag (nothing to repair)",
      },
      folder: {
        description: "Limit the operation to a subtree",
        note: "not accepted by create-flag (writes to fixed src/ paths)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by create-flag (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned items",
        note: "not accepted by create-flag",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of the new flag (kebab-case)",
      },
      domain: {
        description: "Target domain (cli | ai); required",
      },
    },
  },
  doctor: {
    description:
      "Diagnose the environment (Node, build tooling, layout) and verify src/ structure with --health",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        note: "not accepted by doctor (no file is scanned)",
      },
      fix: {
        description:
          "Auto-repair structural warnings (only with --health; create placeholder modules)",
        requiredFlags: [["health"]],
      },
      folder: {
        description: "Limit the operation to a subtree",
        note: "not accepted by doctor (always inspects the project root)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
      },
      limit: {
        description: "Limit the number of returned items",
        note: "not accepted by doctor",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of a new command/flag",
        note: "not accepted by doctor (only valid on create-command/create-flag)",
      },
      domain: {
        description: "Target domain (cli | ai)",
        note: "not accepted by doctor (only valid on create-command/create-flag)",
      },
    },
  },
  init: {
    description:
      "Scaffold per-project zhi state (.zhi.json, .zhi/, .gitignore, CHANGELOG_FIXES.md)",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        note: "not accepted by init (no file is scanned)",
      },
      fix: {
        description: "Auto-repair findings",
        note: "not accepted by init (init writes fresh state, nothing to repair)",
      },
      folder: {
        description: "Limit the operation to a subtree",
        note: "not accepted by init (always targets the project root)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by init (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned items",
        note: "not accepted by init",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        note: "--save rejected by design (init.md decision #5: init produces state, not data to save)",
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of a new command/flag",
        note: "not accepted by init (only valid on create-command/create-flag)",
      },
      domain: {
        description: "Target domain (cli | ai)",
        note: "not accepted by init (only valid on create-command/create-flag)",
      },
    },
  },
  log: {
    description: "Show recorded command history (see .zhi/log.json)",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        note: "not accepted by log (no file is scanned)",
      },
      fix: {
        description: "Auto-repair findings",
        note: "not accepted by log",
      },
      folder: {
        description: "Limit the operation to a subtree",
        note: "not accepted by log",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by log (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned log entries",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of a new command/flag",
        note: "not accepted by log (only valid on create-command/create-flag)",
      },
      domain: {
        description: "Target domain (cli | ai)",
        note: "not accepted by log (only valid on create-command/create-flag)",
      },
    },
  },
  "ts-functions": {
    description:
      "Audit src/functions/ against zhi conventions (input: .output/scan-file.json from zhi-cli ts-scan)",
    flags: {
      file: {
        description: "Audit a single file (alternative to --folder)",
        requiredFlags: [["folder"]],
        valueIn: "folder",
      },
      fix: {
        description: "Auto-repair findings (deterministic rewriters + LLM)",
      },
      folder: {
        description:
          "Limit the audit to a subtree (required unless --file is given)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by ts-functions (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned items",
        note: "not accepted by ts-functions",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of a new command/flag",
        note: "not accepted by ts-functions (only valid on create-command/create-flag)",
      },
      domain: {
        description: "Target domain (cli | ai)",
        note: "not accepted by ts-functions (only valid on create-command/create-flag)",
      },
    },
  },
  "ts-scan": {
    description:
      "Scan for .ts/.tsx/.mts files (extension set hardcoded) in the project",
    flags: {
      file: {
        description: "Scan a single file",
        requiredFlags: [["folder"]],
        valueIn: "folder",
      },
      fix: {
        description: "Auto-repair findings",
        note: "not accepted by ts-scan (scan is read-only)",
      },
      folder: {
        description: "Limit the scan to a subtree (default: src)",
      },
      health: {
        description:
          "Verify src/ structure against docs/id/cli/proposals/src-structure.md",
        note: "not accepted by ts-scan (only valid on doctor)",
      },
      limit: {
        description: "Limit the number of returned files",
      },
      print: {
        description: "Print LLM-focused text (P1) output to stdout",
      },
      save: {
        description: "Save the result to .output/",
        requiredFlags: [["print"], ["print", "json"]],
      },
      json: {
        description: "Print compact JSON output to stdout",
      },
      name: {
        description: "Base name of a new command/flag",
        note: "not accepted by ts-scan (only valid on create-command/create-flag)",
      },
      domain: {
        description: "Target domain (cli | ai)",
        note: "not accepted by ts-scan (only valid on create-command/create-flag)",
      },
    },
  },
  "create-domain": {
    description: "<TODO>",
    flags: {
      "print": {
        description: "<TODO>",
      },
      "json": {
        description: "<TODO>",
      },
      "save": {
        description: "<TODO>",
      },
    },
  },
};
