/**
 * Types for `zhi create-command` — scaffold a new subcommand.
 * Type-only module: no runtime values.
 * See docs/id/proposals/commands/create/command.md §7.
 */

/**
 * Result of a single scaffold operation.
 * - `created` — file was written
 * - `updated` — file was modified (added entry to a registry)
 * - `error`   — could not be executed (causes exit 1)
 */
export type CreateCommandStatus = "created" | "updated" | "error";

export interface CreateCommandResult {
  /** Stable slug, used for structured output. */
  id: string;
  status: CreateCommandStatus;
  detail: string;
}

/** Parsed arguments for the `zhi create-command` subcommand. */
export interface CreateCommandFlags {
  /** The kebab-case command name to scaffold. */
  name: string | undefined;
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  force: boolean;
  /** Optional flags to attach to the new command's COMMAND_FLAG_MATRIX row. */
  extraFlags: string[];
  unknown: string[];
}

/** JSON shape for `--print` / `--save` output. */
export interface CreateCommandJsonOutput {
  command: string;
  created: string[];
  updated: string[];
  flags: string[];
}
