/**
 * Types for `zhi ts-scan` — see docs/id/cli/proposals/commands/ts-scan.md.
 * Type-only module: no runtime values.
 */

/** Options accepted by `scanFiles()`. */
export interface ScanOptions {
  /** Extensions to match (no leading dot). Case-insensitive on match. */
  readonly ext: readonly string[];
  /**
   * Subdirectory filter (docs/id/cli/proposals/flags/folder.md). When set, the scan is
   * limited to the subtree rooted at this folder, but all returned paths
   * stay relative to the **project root** (not to the folder itself).
   * `undefined` = filter not active (scan starts from CWD).
   */
  folder?: string;
  /** Max number of results to return. `undefined` = unlimited. */
  limit?: number;
}

/** A single scan result: relative file paths, sorted alphabetically. */
export type ScanResult = readonly string[];

// ---------------------------------------------------------------------------
// Detail symbol mode (the only output mode, §4.2) — see
// docs/id/cli/proposals/commands/ts-scan.md §4.2
// `--paths` was removed 2026-12-22 (Fix #23).
// ---------------------------------------------------------------------------

export type SymbolKind = "type" | "interface";

/**
 * Shared metadata for every symbol entry (function, type, or
 * constant): the declaration's name, whether it is `export`ed, and
 * its source-line range (1-based, both endpoints inclusive).
 */
export interface ScannedSymbolBase {
  readonly name: string;
  /** Present only when the declaration carries the `export` keyword. */
  readonly exported?: true;
  /** 1-based line of the declaration. */
  readonly startLine: number;
  /**
   * 1-based line of the declaration's closing delimiter (`}` / `;` /
   * end-of-expression). For single-line declarations, `startLine ===
   * endLine`. Best-effort in v1 (regex, not AST — see §7).
   */
  readonly endLine: number;
}

export interface ScannedFunction extends ScannedSymbolBase {
  /**
   * Present only when the declaration is `async` — either an
   * `async function`/`export async function` declaration or an arrow
   * constant of the form `const f = async (…) => …`.
   */
  readonly isAsync?: true;
  /**
   * Present only when the declaration is an arrow-function constant,
   * e.g. `const f = (x) => …` / `const f = async (x) => …`
   * (top-level, column-0). Function declarations never set this.
   */
  readonly isArrow?: true;
}

export interface ScannedType extends ScannedSymbolBase {
  /** `"type"` for `type X = …`, `"interface"` for `interface X { … }`. */
  readonly kind: SymbolKind;
}

export interface ScannedConstant extends ScannedSymbolBase {
  /**
   * Explicit type annotation text, when present and short (≤ 40 chars).
   * Absent (key omitted) when the constant has no annotation — full
   * type inference is v2/AST (§7).
   */
  readonly inferredType?: string;
}

export interface ScannedFileSymbols {
  /** Path relative to the scan base (`--folder` value, or CWD). */
  readonly path: string;
  /** Present only when at least one function declaration was found. */
  readonly functions?: readonly ScannedFunction[];
  /** Present only when at least one type/interface declaration was found. */
  readonly types?: readonly ScannedType[];
  /** Present only when at least one top-level constant was found. */
  readonly constants?: readonly ScannedConstant[];
}

/**
 * Top-level JSON envelope for `zhi ts-scan --print`
 * (detail symbol mode, default). Carries the scan context alongside
 * the per-file symbol inventory so consumers can verify the scan
 * matched the parameters they requested.
 */
export interface ScanFileJsonOutput {
  /** The scan base actually used (`--folder` value, or CWD; resolved to a
   *  project-root-relative path, same convention as `path` in
   *  `ScannedFileSymbols`). */
  readonly root: string;
  /** Always `["ts", "tsx", "mts"]` — the extension set is hardcoded in
   *  `DEFAULT_SCAN_EXTS` (`--ext` removed 2026-12-22). */
  readonly ext: readonly string[];
  /** Total number of files that matched the scan (before `--limit`). */
  readonly total: number;
  /**
   * `true` when `--limit` was given and the actual match count
   * exceeded it — `files` then contains only the first `limit`
   * entries (stable sort order, §2 #8), and `total` reflects the
   * pre-truncation count.
   */
  readonly truncated: boolean;
  /** Per-file symbol inventory (only files with ≥1 symbol found). */
  readonly files: readonly ScannedFileSymbols[];
}
