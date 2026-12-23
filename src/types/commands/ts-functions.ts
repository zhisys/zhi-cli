/**
 * Types for `zhi ts-functions` — function quality audit.
 * Type-only module: no runtime values.
 * See docs/id/proposals/commands/ts/functions.md §4 "--print (JSON)".
 */

/** Status kepatuhan aturan audit. */
export type AuditStatus = "ok" | "warn" | "error" | "info";

/**
 * Detail satu temuan aturan.
 * Properti opsional menggunakan literal `undefined`-free agar kompatibel
 * dengan `exactOptionalPropertyTypes: true`.
 */
export interface AuditDetail {
  /** Slug aturan (mis. "jsdoc", "function-prefix", "no-any"). */
  readonly rule: string;
  /** Severity spesifik dari temuan ini (bukan hanya status gabungan). */
  readonly status: AuditStatus;
  /** Baris absolut 1-based; 0 jika tidak spesifik ke satu baris. */
  readonly line: number;
  /** Pesan singkat & actionable. */
  readonly message: string;
}

/** Temuan audit untuk satu function declaration / arrow function. */
export interface AuditFunctionFinding {
  /** Nama function. */
  readonly name: string;
  /** Baris deklarasi (1-based, langsung dari ts-scan). */
  readonly startLine: number;
  /** Baris akhir blok (1-based, langsung dari ts-scan). */
  readonly endLine: number;
  /** Penanda opsional hanya ditulis jika true (hemat JSON). */
  readonly exported?: true;
  readonly isAsync?: true;
  readonly isArrow?: true;
  /** Status terburuk dari `details`. */
  readonly status: AuditStatus;
  /** Hanya ada bila terdapat temuan (di-omit bila `status === "ok"`). */
  readonly details?: readonly AuditDetail[];
}

/** Laporan audit per file TypeScript. */
export interface AuditFileReport {
  /** Path relatif POSIX terhadap project root. */
  readonly file: string;
  /** Status terburuk dari `moduleDetails` dan `functions`. */
  readonly status: AuditStatus;
  /** Temuan aturan level-file (di-omit bila kosong). */
  readonly moduleDetails?: readonly AuditDetail[];
  /** Daftar temuan per function. */
  readonly functions: readonly AuditFunctionFinding[];
}

/** Ringkasan hitungan status untuk kebutuhan CI / AI agent. */
export interface AuditSummary {
  readonly files: number;
  readonly functions: number;
  readonly ok: number;
  readonly warn: number;
  readonly error: number;
  readonly info: number;
}

/**
 * Envelope JSON utama untuk `--print` dan `--save`
 * (`.output/ts-functions_<folder>.json`).
 */
export interface TsFunctionsJsonOutput {
  /** Folder target scan (mis. "src" atau "src/functions"). */
  readonly root: string;
  /** Ringkasan cepat tanpa perlu iterasi seluruh `reports`. */
  readonly summary: AuditSummary;
  /** Daftar laporan per file (file tanpa function tidak dimasukkan). */
  readonly reports: readonly AuditFileReport[];
}

/** Flag lokal command `zhi ts-functions`. */
export interface AuditFunctionsFlags {
  readonly print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  readonly json: boolean;
  readonly save: boolean;
  /**
   * Subdirectory to auto-scan before auditing
   * (docs/id/proposals/commands/ts/functions.md §4a).
   * `undefined` = flag tidak diberikan → USAGE (Fix #23).
   * `--folder` tanpa nilai default `"src"` (DEFAULT_SCAN_FOLDER).
   */
  readonly folder: string | undefined;
  /**
   * Single-file audit target (docs/id/proposals/flags/file.md).
   * Mutually exclusive with `folder`.
   * `undefined` = flag tidak diberikan.
   */
  readonly file: string | undefined;
  /**
   * `--fix` (docs/id/proposals/commands/ts/functions.md §4b):
   * run the 2-stage apply pipeline on the audit result (deterministic
   * rewriters + LLM pass), then write back only the files that changed.
   */
  readonly fix: boolean;
  readonly unknown: readonly string[];
}

// ---------------------------------------------------------------------------
// `--fix` apply pipeline types (docs/id/proposals/commands/ts/functions.md §4b)
// ---------------------------------------------------------------------------

/** Hasil apply satu rule pada satu function (§4b "AI dapat mengupdate real code"). */
export interface FixApplyResult {
  /** Path file relatif project root (target edit). */
  readonly file: string;
  /** Nama function (unit audit). */
  readonly function: string;
  /** Slug rule yang di-apply. */
  readonly rule: string;
  /** Status rule (error → selalu `skipped`; hanya warn/info yang di-apply). */
  readonly ruleStatus: "warn" | "error" | "info";
  readonly status: "applied" | "skipped";
  /**
   * `applied` — perubahan yang dilakukan (mis. "renamed main → cliMain");
   * `skipped` — alasan (mis. "error rule — manual review required").
   */
  readonly note: string;
}

/** Hasil `zhi ts-functions --fix` — stdout `--print` / `--json`, file `--save`. */
export interface FixApplyReport {
  readonly command: "ts-functions --fix";
  /** ISO 8601 — waktu apply dijalankan. */
  readonly generatedAt: string;
  /** `--file` / `--folder` value. */
  readonly root: string;
  readonly applied: number;
  readonly skipped: number;
  readonly edits: readonly FixApplyResult[];
  /** Satu line per perubahan nyata di source (diff-friendly). */
  readonly changes: readonly string[];
}
