/**
 * Types for `zhi scan:file` — see docs/id/commands/scan/file.md.
 * Type-only module: no runtime values.
 */

/** Options accepted by `scanFiles()`. */
export interface ScanOptions {
  /** Extensions to match (no leading dot). Case-insensitive on match. */
  readonly ext: readonly string[];
  /** Root directory to scan. Defaults to `process.cwd()`. */
  root?: string;
  /** Max number of results to return. `undefined` = unlimited. */
  limit?: number;
}

/** A single scan result: relative file paths, sorted alphabetically. */
export type ScanResult = readonly string[];
