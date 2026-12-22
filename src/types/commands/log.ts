/**
 * Log entry types for `zhi log` command history.
 * Type-only module: no runtime values.
 */

import type { ExitCode } from "../../constants/shared/exit-codes.js";

/** One recorded invocation of a `zhi` subcommand. */
export interface LogEntry {
  /** Subcommand name (e.g. `vcs`, `build`, `log`), or `""` for flag-only invocations. */
  cmd: string;
  /** Flags/positionals after the subcommand, not including `zhi` itself. */
  readonly args: readonly string[];
  /** ISO 8601 UTC timestamp of when the command finished. */
  ts: string;
  /** Resulting exit code. */
  exit: ExitCode;
}

/** Parsed arguments for the `zhi log` subcommand itself. */
export interface LogSubFlags {
  subcommand: "list" | "clear" | undefined;
  limit: number;
  since: string | undefined;
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}
