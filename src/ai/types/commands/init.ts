/**
 * `zhi-ai` domain — AI context builder & validation (separate domain,
 * `@zhisystem/zhi-ai`; NOT a `zhi-cli` subcommand).
 *
 * Proposal: docs/id/ai/proposals/commands/init.md
 *
 * CLI shape: `zhi-ai <init|test> [flags]` — 1 positional argument
 * (`init` | `test`), no nested subcommands.
 *
 * This module holds the shared payload/state types of the `zhi-ai`
 * domain (init.md §4, test.md §4). Type-only module: no runtime values.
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

/** Hasil `zhi-ai init` — ditulis ke stdout (`--print`) / `.output/` (`--save`). */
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

/** State AI per-project yang ditulis `init` ke `.zhi/ai.json`. */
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

/** Status satu check `zhi-ai test`. */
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

/** Hasil `zhi-ai test`. */
export interface AiTestResult {
  readonly passed: boolean;
  readonly checks: readonly AiTestCheck[];
  readonly total: {
    readonly pass: number;
    readonly fail: number;
    readonly skip: number;
  };
}

/**
 * Action `zhi-ai` (1 argumen posisi: init | test —
 * docs/id/ai/proposals/commands/init.md §3 #2). Bukan subcommand
 * nested — bentuk CLI: `zhi-ai init` / `zhi-ai test`.
 */
export type AiAction = "init" | "test";
