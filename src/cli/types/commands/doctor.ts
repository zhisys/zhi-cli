/**
 * Types for `zhi doctor` — environment diagnostics.
 * Type-only module: no runtime values.
 * See docs/id/cli/proposals/commands/doctor.md §5.
 */

/**
 * Result of a single diagnostic check.
 * - `ok`    — prerequisite met
 * - `warn`  — not ideal, but zhi still works
 * - `error` — core prerequisite unmet (causes exit 1)
 * - `skip`  — not applicable / cannot be tested in this environment
 */
export type DoctorStatus = "ok" | "warn" | "error" | "skip";

export interface DoctorCheck {
  /** Stable slug, used by agents/CI for diffing results. */
  id: string;
  status: DoctorStatus;
  /** Human-readable explanation (version, path, fix hint, …). */
  detail: string;
}

/** Parsed arguments for the `zhi doctor` subcommand. */
export interface DoctorFlags {
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  unknown: string[];
}
