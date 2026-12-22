/**
 * Types for `zhi create-flag` — scaffold a new flag.
 * Type-only module: no runtime values.
 * See docs/id/proposals/commands/create/flag.md §2.
 */

/** Parsed arguments for the `zhi create-flag` subcommand. */
export interface CreateFlagFlags {
  /** The kebab-case flag base name to scaffold (without `--`). */
  name: string | undefined;
  /** Optional target command base name (`--command <cmd>`). */
  command: string | undefined;
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}

/** JSON shape for `--print` / `--save` output (flag.md §2 decision #7). */
export interface CreateFlagJsonOutput {
  flag: string;
  created: string[];
  updated: string[];
  skipped: boolean;
}
