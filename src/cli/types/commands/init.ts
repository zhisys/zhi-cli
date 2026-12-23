/**
 * Types for `zhi init` — per-project scaffolding.
 * Type-only module: no runtime values.
 * See docs/id/cli/proposals/commands/init.md §5.
 */

/**
 * Result of a single init step.
 * - `ok`      — already present / nothing to do
 * - `created` — created by this `zhi init` run
 * - `error`   — could not be executed (causes exit 1)
 */
export type InitStatus = "ok" | "created" | "error";

export interface InitStep {
  /** Stable slug, used by agents/CI for diffing results. */
  id: string;
  status: InitStatus;
  /** Human-readable explanation (what was done, or what went wrong). */
  detail: string;
}

/** Parsed arguments for the `zhi init` subcommand. */
export interface InitFlags {
  readonly print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  readonly json: boolean;
}
