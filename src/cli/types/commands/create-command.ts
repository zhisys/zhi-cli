/**
 * Types for `zhi create-command` — scaffold a new subcommand.
 * Type-only module: no runtime values.
 * See docs/id/cli/proposals/commands/create/command.md §7.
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
  /** Domain to scaffold into (`cli` default, `ai`). See domain.md §2 #2. */
  domain: string | undefined;
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}

/** JSON shape for `--print` / `--save` output. */
export interface CreateCommandJsonOutput {
  command: string;
  created: string[];
  updated: string[];
}
