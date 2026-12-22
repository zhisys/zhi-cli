/**
 * Types for `zhi ai` — AI context builder & validation.
 * Type-only module: no runtime values.
 * See docs/id/proposals/commands/ai.md §4.
 */

/** Status satu langkah setup (mirip step style `zhi init`). */
export type AiSetupStepStatus = "ok" | "skip" | "error";

/** Langkah setup yang dijalankan + statusnya. */
export interface AiSetupStep {
  /**
   * - `verify-envelope`    — envelope ts-functions/ts-scan parseable
   * - `verify-ai-config`   — `.zhi.json` ai.baseUrl/model + `.env` AI_API_KEY
   * - `write-state`        — tulis `.zhi/ai.json`
   * - `write-context`      — tulis `.output/ai-context.json`
   */
  readonly name: string;
  readonly status: AiSetupStepStatus;
  readonly message: string;
}

/**
 * Snapshot ringkas struktur file (dari ts-scan `extractSymbols`) —
 * tanpa isi file mentah (§6: hindari context window blowup).
 */
export interface AiFileRef {
  /** Path relatif POSIX terhadap project root. */
  readonly path: string;
  /** Jumlah symbol per kategori (hanya kategori yang ada). */
  readonly counts: {
    readonly functions?: number;
    readonly types?: number;
    readonly constants?: number;
  };
}

/** Rujukan hasil audit satu file (dari ts-functions `AuditFileReport`). */
export interface AiAuditRef {
  /** Path relatif POSIX terhadap project root. */
  readonly file: string;
  /** Status terburuk file. */
  readonly status: "ok" | "warn" | "error" | "info";
  /** Jumlah temuan per status. */
  readonly counts: {
    readonly ok: number;
    readonly warn: number;
    readonly error: number;
    readonly info: number;
  };
}

/** Ringkasan status repo dari `zhi health`. */
export interface AiHealthSummary {
  readonly ok: number;
  readonly warn: number;
  readonly error: number;
  readonly skip: number;
}

/** Status git (read-only) — tidak menyentuh working tree. */
export interface AiGitStatus {
  /** Nama branch aktif, atau `detached` bila detached HEAD. */
  readonly branch: string;
  /** Apakah ada perubahan belum ter-commit (file berubah/baru/deleted). */
  readonly dirty: boolean;
  /** Hash commit terakhir (short, 7 char) — `""` bila tidak ada commit. */
  readonly lastCommit: string;
}

/** Snapshot ringkas repo untuk AI (tanpa isi file mentah). */
export interface AiContextPayload {
  /** Folder scan (mis. "src" / "src/functions"). */
  readonly root: string;
  /** ISO 8601 — waktu snapshot dibuat. */
  readonly generatedAt: string;
  /** Struktur file (dari ts-scan). */
  readonly structure: readonly AiFileRef[];
  /** Hasil audit (dari ts-functions). */
  readonly audit: readonly AiAuditRef[];
  /** Ringkasan status repo (dari health). */
  readonly health: AiHealthSummary;
  /** Status git (read-only). */
  readonly git: AiGitStatus;
}

/** Hasil `zhi ai setup` — ditulis ke stdout (`--print`) / `.output/` (`--save`). */
export interface AiSetupResult {
  /** Folder snapshot (mis. "src"). */
  readonly root: string;
  /** ISO 8601 — waktu snapshot dibuat. */
  readonly generatedAt: string;
  /** Langkah setup yang dijalankan + statusnya. */
  readonly steps: readonly AiSetupStep[];
  /** Path state yang ditulis (relatif project root). */
  readonly statePath: string;
  /** Path entrypoint yang ditulis (relatif project root). */
  readonly entrypointPath: string;
  /** Snapshot ringkas (entrypoint) — tanpa isi file mentah. */
  readonly context: AiContextPayload;
}

/** State AI per-project yang ditulis `setup` ke `.zhi/ai.json`. */
export interface AiState {
  /** Folder snapshot. */
  readonly root: string;
  /** ISO 8601 — waktu snapshot dibuat. */
  readonly generatedAt: string;
  /** Path entrypoint (relatif project root). */
  readonly entrypoint: string;
  /** Versi bentuk envelope (stabil: "1"). */
  readonly envelopeVersion: string;
}

/** Status satu check `zhi ai test`. */
export interface AiTestCheck {
  /**
   * - `envelope-parseable`    — output ts-functions/ts-scan --print 100% JSON.parse()
   * - `summary-consistent`    — summary.files ≡ reports.length, dll.
   * - `no-llm-dep`            — hanya openai+dotenv yang diizinkan
   * - `destructive-guard`     — aturan AGENTS.md §6 ter-maintain
   * - `ai-config-secret-free` — .zhi.json ai block tak ada field API-key
   * - `llm-echo`              — 1 call LLM nyata via openai (skip bila tak ada AI_API_KEY)
   */
  readonly name: string;
  /** false bila check di-skip (mis. llm-echo tanpa AI_API_KEY). */
  readonly ok: boolean;
  /** true = check tidak dijalankan (mis. llm-echo tanpa AI_API_KEY). */
  readonly skip: boolean;
  readonly message: string;
}

/** Hasil `zhi ai test`. */
export interface AiTestResult {
  readonly passed: boolean;
  readonly checks: readonly AiTestCheck[];
  readonly total: {
    readonly pass: number;
    readonly fail: number;
    readonly skip: number;
  };
}

/** Subcommand `zhi ai` (docs/id/proposals/commands/ai.md §2, §8a). */
export type AiSubcommand = "setup" | "test" | "fix-ts-functions";

/** Severity temuan (mirip `AuditStatus`, tanpa `ok`). */
export type FixSeverity = "warn" | "error" | "info";

/** Satu temuan rule + saran fix (lookup tabel §5, bukan LLM). */
export interface FixPlanDetail {
  /** Slug aturan (mis. "function-prefix"). */
  readonly rule: string;
  readonly status: FixSeverity;
  /** Baris absolut 1-based; 0 bila tidak spesifik. */
  readonly line: number;
  /** Pesan audit asli (dari JSON) / placeholder (dari teks P1). */
  readonly message: string;
  /** Saran fix dari tabel §5. */
  readonly fix: string;
  /** "manual" untuk error (harus di-review); "auto-able" untuk warn/info. */
  readonly fixType: "manual" | "auto-able";
}

/** Satu function yang punya temuan. */
export interface FixPlanItem {
  readonly function: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly severity: "ok" | "warn" | "error" | "info";
  readonly details: readonly FixPlanDetail[];
}

/** Per file yang punya temuan. */
export interface FixPlanFile {
  /** Path relatif POSIX terhadap project root. */
  readonly path: string;
  /** Status terburuk file. */
  readonly status: "ok" | "warn" | "error" | "info";
  readonly fixes: readonly FixPlanItem[];
}

/** Output `zhi ai fix-ts-functions` — ditulis ke `.output/ai-fix-ts-functions_*`. */
export interface FixPlan {
  readonly command: "ai fix-ts-functions";
  /** ISO 8601 — waktu plan dibuat. */
  readonly generatedAt: string;
  /** Path `.output/` relatif yang dikonsumsikan. */
  readonly source: string;
  /** Cakupan input (`--file` value atau `--folder` value). */
  readonly root: string;
  /** Jumlah total fix instruction (sum `details.length` semua item). */
  readonly totalFixes: number;
  readonly files: readonly FixPlanFile[];
}

/** Hasil apply satu rule pada satu function (§8a "AI dapat mengupdate real code"). */
export interface FixApplyResult {
  /** Path file relatif project root (target edit). */
  readonly file: string;
  /** Nama function (unit audit). */
  readonly function: string;
  /** Slug rule yang di-apply. */
  readonly rule: string;
  /** Status rule (error → selalu `skipped`; hanya warn yang di-apply). */
  readonly ruleStatus: "warn" | "error" | "info";
  readonly status: "applied" | "skipped";
  /**
   * `applied` — perubahan yang dilakukan (mis. "renamed main → cliMain,
   * 2 call site(s) updated"); `skipped` — alasan (mis. "error rule —
   * manual review required", "AI API key missing — run `zhi ai setup`").
   */
  readonly note: string;
}

/** Hasil `zhi ai fix-ts-functions` (mode apply, §8a) — stdout `--print` / `--json`, file `--save`. */
export interface FixApplyReport {
  readonly command: "ai fix-ts-functions";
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

/** Flag lokal command `zhi ai <setup|test|fix-ts-functions>`. */
export interface AiFlags {
  readonly subcommand: AiSubcommand;
  /** Folder snapshot (default `src`). */
  readonly folder: string | undefined;
  /** `--file <path>` — single-file target untuk `fix-ts-functions` (§8a). */
  readonly file: string | undefined;
  readonly print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  readonly json: boolean;
  readonly save: boolean;
  readonly unknown: readonly string[];
}
