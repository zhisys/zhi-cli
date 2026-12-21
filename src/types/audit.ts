/**
 * Types for `zhi audit:functions` — function quality audit.
 * Type-only module: no runtime values.
 * See docs/id/commands/audit/functions.md §5.
 */

/**
 * Result status of a single audited unit.
 * - `ok`    — all rules passed
 * - `warn`  — not ideal, but not a hard-rule violation
 * - `error` — violates AGENTS.md explicitly (causes exit 1)
 * - `info`  — observation only (not applicable, …)
 */
export type AuditStatus = "ok" | "warn" | "error" | "info";

/** One concrete observation inside an audited unit. */
export interface AuditDetail {
  /** Rule slug that produced this detail (e.g. `no-any`). */
  rule: string;
  /** 1-based line number, or `0` when not line-specific. */
  line: number;
  /** Short human-readable excerpt (e.g. `x: any`). */
  snippet: string;
}

/**
 * Audit result for a single **function** (the audit unit — see
 * docs/id/commands/audit/functions.md §1 "Granularitas: per-function").
 * One finding is emitted per function declaration found in a file;
 * file-level rules are attached to the first function of that file.
 * Files with no function declarations produce no findings at all.
 */
export interface AuditFinding {
  /** Path relative to the project root, e.g. `src/functions/scan.ts`. */
  file: string;
  /** Name of the function this finding belongs to (the audit unit). */
  func: string;
  /** Highest-severity status across all rules for this function. */
  status: AuditStatus;
  /** Rule slugs that were triggered (stable order, for CI diffing). */
  rules: string[];
  /** Per-finding detail. Empty array when status is `ok` or no detail. */
  details: AuditDetail[];
}

/** Parsed arguments for the `zhi audit:functions` subcommand. */
export interface AuditFunctionsFlags {
  print: boolean;
  save: boolean;
  unknown: string[];
}
