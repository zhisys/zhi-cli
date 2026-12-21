/**
 * Types for `zhi audit:functions` — function quality audit.
 * Type-only module: no runtime values.
 * See docs/id/commands/audit/functions.md §4 "--print (JSON)".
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
  /** Human-readable message (not a raw code snippet). */
  message: string;
}

/**
 * Audit result for a single **function** — the per-function unit.
 * `details` holds findings from the **function-scoped** rules only
 * (tipe, I/O, penamaan, dokumentasi, state); file-scoped rules live
 * in the parent report's `moduleDetails`.
 */
export interface AuditFunctionFinding {
  /** Name of the function. */
  func: string;
  /** 1-based line of the function declaration. */
  startLine: number;
  /** 1-based line of the function's closing delimiter (end of block). */
  endLine: number;
  /** Highest-severity status across this function's rules. */
  status: AuditStatus;
  /** Function-scoped rule findings. Empty array when status is `ok`. */
  details: AuditDetail[];
}

/**
 * Audit result for a **file**: the unit of the `--print`/`--save`
 * JSON output (`AuditFileReport[]`). One report per file that has
 * at least one function declaration — files without any function
 * declaration are dropped from the report list (§1 Granularitas).
 *
 * `status` = worst of `moduleDetails` ∪ every `functions[].status`.
 */
export interface AuditFileReport {
  /** Path relative to the project root, e.g. `src/functions/scan.ts`. */
  file: string;
  /** File-level worst status. */
  status: AuditStatus;
  /** File-scoped rule findings (konvensi modul & konstanta). Empty when none. */
  moduleDetails: AuditDetail[];
  /** Per-function findings, in source order. */
  functions: AuditFunctionFinding[];
}

/** Parsed arguments for the `zhi audit:functions` subcommand. */
export interface AuditFunctionsFlags {
  print: boolean;
  save: boolean;
  /**
   * Subdirectory to auto-scan before auditing
   * (docs/id/commands/audit/functions.md §4a).
   * `undefined` = flag not given → legacy `.output/scan-file.json` path.
   * `--folder` without a value defaults to `"src"` (DEFAULT_SCAN_FOLDER,
   * same as scan:file §5.1 folder.md).
   */
  folder: string | undefined;
  unknown: string[];
}
