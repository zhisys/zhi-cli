# Proposal: `zhi-ai init` — Setup AI-Ready untuk Repo

> Status: **TERIMPLEMENTASI** (domain `zhi-ai`, `src/ai/*`).
> Domain baru: `zhi-ai` adalah CLI terpisah (`@zhisystem/zhi-ai`), **bukan**
> subcommand `zhi-cli ai` (subcommand transisi `zhi-cli ai` dihapus
> 2026-12-24 — `src/cli/*ai*` dipindah ke domain `src/ai/*`).
> Bentuk CLI: `zhi-ai init [--folder <dir>] [--print] [--json] [--save]`
> — 1 argumen posisi (`init` | `test`), tanpa subcommand nested.
> Dibuat: 2026-12-24 (dipecah dari `docs/id/cli/proposals/commands/ai.md`,
> yang dihapus saat `zhi-ai` dipisahkan dari `zhi-cli`).
> Implementasi: `src/ai/functions/commands/init.ts` (`handleAiInit`),
> `src/ai/constants/commands/init.ts`, `src/ai/types/commands/init.ts`.
> Terkait: `docs/id/ai/proposals/commands/test.md` (operasi test),
> `docs/id/cli/proposals/commands/ts-functions.md` §4b (`--fix` pipeline),
> `docs/id/cli/proposals/flags/print.md`, `docs/id/cli/proposals/flags/save.md`.

## 1. Konteks & Masalah

`zhi-cli` adalah tool *self-documenting* untuk repo TypeScript-nya sendiri
(audit `ts-functions`, scan `ts-scan`, struktur `health`, environment
`doctor`, log `log`). Data tersebut tersimpan sebagai **envelope JSON
machine-parseable** (`TsFunctionsJsonOutput`, `ScanFileJsonOutput`) —
tepat bentuk yang dibutuhkan **AI / LLM** untuk memahami repo.

Tapi AI saat ini (Claude Code, atau agen lain) tidak punya cara standar
untuk:

1. **Mendapatkan context repo** — struktur + audit + simbol + git status
   dalam satu payload ringkas & deterministik.
2. **Menyiapkan lingkungan AI-ready** — config `.zhi.json` `ai` block,
   `.env` `AI_API_KEY`, state `.zhi/ai.json`, entrypoint
   `.output/ai-context.json`.

`zhi-ai init` adalah perintah yang menyiapkan semua itu secara
deterministik — tanpa memanggil LLM apa pun. Bisa di-pin, di-diff,
di-run offline dalam CI tanpa key.

## 2. Ringkasan

`zhi-ai init [--folder <dir>] [--print] [--json] [--save]` menjalankan
empat langkah deterministik:

| Langkah | Fungsi |
|---|---|
| `verify-envelope` | Output JSON `ts-scan`/`ts-functions` (`--print`) 100% `JSON.parse()`-able |
| `verify-ai-config` | `.zhi.json` blok `ai.{baseUrl,model}` → tulis default bila kosong; `.env` `AI_API_KEY` → cek keberadaan (nilai tak pernah dicetak); `.env` tak ada → buat placeholder `AI_API_KEY=` |
| `write-state` | Tulis `.zhi/ai.json` (`AiState`: folder, generatedAt, entrypoint, envelopeVersion) |
| `write-context` | Generate `.output/ai-context.json` (snapshot `AiContextPayload` — struktur + audit + health + git, tanpa isi file) |

Output default: teks P1 (satu baris per langkah, `[ok]`/`[skip]`/`[error]`).
`--print` = JSON `AiSetupResult`. `--json` = JSON compact. `--save` = simpan
ke `.output/ai-setup_<folder>.json` / `.txt`.

**Prinsip: `zhi-ai init` tidak memanggil LLM apa pun.** Semua langkah
deterministik & aman untuk CI tanpa `AI_API_KEY`.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi-ai init` memanggil LLM? | **Tidak** — hanya menyiapkan state & memvalidasi output (deterministik, aman tanpa API-key di CI). LLM call hanya di `zhi-ai test` (`llm-echo`, `test.md` §4). |
| 2 | Apa bentuk CLI? | `zhi-ai <action> [flags]` — 1 argumen posisi: `init` (setup) atau `test` (validasi). **Bukan** subcommand nested (`zhi-cli ai setup` style). Domain terpisah `@zhisystem/zhi-ai`. |
| 3 | Apa yang `init` lakukan? | (a) verifikasi envelope `ts-scan`/`ts-functions` bisa di-generate & `JSON.parse()`-able; (b) **verify-ai-config**: `.zhi.json` tak punya `ai.{baseUrl,model}` → **langsung tulis default** (merge, field lain tak disentuh); `.env` tak ada → **buat placeholder** `AI_API_KEY=`; cek `AI_API_KEY` via `dotenv` (missing → step error, tak bisa di-generate); (c) tulis state `.zhi/ai.json`; (d) generate `.output/ai-context.json`. |
| 4 | `--folder`? | Ya — membatasi snapshot ke subtree (default `src`), konsisten dengan `ts-scan`/`ts-functions` (`functions.md` §4a). |
| 5 | `--print`? | Ya — output JSON `AiSetupResult` (kontrak `print.md` §2 #3). Default teks P1. |
| 6 | `--json`? | Ya — ubah format output menjadi JSON compact. `--json` menang bila digabung `--print --json` (kontrak Fix #35). |
| 7 | `--save`? | Ya — `.output/ai-setup_<folder>.json` (JSON) / `.output/ai-setup_<folder>.txt` (teks P1) (kontrak `save.md` §4a). Hasilnya *data*, bukan prompt, jadi `--save` valid. |
| 8 | Exit code? | `init`: exit 0 (state ditulis, semua step ok/skip) / 1 (ada step error, mis. `AI_API_KEY` missing) / 2 (argumen salah, mis. `--folder` kosong) / 3 (no project root, ENV_GUARD). |
| 9 | Mengubah state? | **Ya** — menulis `.zhi/ai.json` + `.output/ai-context.json` (fungsi "init"). `.zhi.json` di-merge (field lain utuh). `.env` hanya dibuat bila tak ada (placeholder, tak pernah ditimpa). |
| 10 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global `zhi-cli`). |
| 11 | Ukuran payload? | Terbatas — snapshot hanya merangkum (path, symbol, status, count); tidak menyertakan isi file mentah (§6 `test.md`). |
| 12 | Config `AI_BASE_URL`/`AI_MODEL` di mana? | **`.zhi.json`** (committed, metadata per-project) — blok `ai: { baseUrl, model }`. `zhi-ai init` **menulis default** bila blok tak ada / belum lengkap. Tipe: `ZhiManifest` di `types/shared/manifest.ts` diperluas (`AiConfig`). |
| 13 | `AI_API_KEY` di mana? | **Hanya `.env`** (gitignored, `GITIGNORE_MANDATORY`) — rahasia tak boleh masuk `.zhi.json`. Dikonsumsi via `process.env.AI_API_KEY` setelah `dotenv.config()`. |
| 14 | Bagaimana `.env` dibaca? | Install package **`dotenv`** — portable, tanpa flag launch. `zhi-ai init` memuat `.env` via `dotenv.config()` lalu **hanya mengecek keberadaan** `AI_API_KEY` — nilai key tak pernah dicetak/di-log. |
| 15 | Package apa untuk LLM? | **`openai`** (OpenAI SDK) — dipakai `zhi-ai test` (`llm-echo`, `test.md` §4) dan v2 (`ask`/`summarize`). Kompatibel dengan endpoint apa pun via `baseURL` (`AI_BASE_URL`), jadi provider selain OpenAI (adaCODE, Ollama) tetap didukung. |

## 4. Bentuk Output

### 4.1 `zhi-ai init` — `AiSetupResult`

`init` mempersiapkan repo untuk dipakai AI: memastikan envelope JSON
`ts-scan`/`ts-functions` tersedia & valid, memeriksa konfigurasi AI
(`AI_BASE_URL`/`AI_MODEL` di `.zhi.json`, `AI_API_KEY` di `.env`),
menulis state `.zhi/ai.json`, dan menghasilkan entrypoint
`.output/ai-context.json` (snapshot ringkas `AiContextPayload`).

Langkah `verify-ai-config`:
- `.zhi.json` → bila blok `ai` **belum ada atau belum lengkap**
  (`baseUrl` / `model` kosong), `init` **langsung menuliskan default**
  `{ "ai": { "baseUrl": "https://api.openai.com/v1", "model": "gpt-4o-mini" } }`
  ke `.zhi.json` (merge, tanpa menyentuh field lain).
  Pesan step: `added default ai config to .zhi.json`.
  Step hanya `error` bila `.zhi.json` sama sekali tak bisa dibaca/ditulis.
- `.env` → bila `.env` **belum ada**, `init` **membuatnya** dengan
  placeholder `AI_API_KEY=` (satu baris kosong). `.env` yang sudah ada
  **tidak pernah dihapus/ditimpa**.
  Pesan step: `.env created with AI_API_KEY= — fill in your key`.
  Bila `.env` ada → `AI_API_KEY` dicek via `dotenv`; **nilainya tidak
  pernah dicetak** — pesan hanya `AI_API_KEY present` /
  `AI_API_KEY missing in .env`.
  Key kosong/missing → step `error` (key tak bisa di-generate otomatis).

```ts
export interface AiSetupResult {
  /** Folder snapshot (mis. "src" / "src/functions"). */
  readonly root: string;
  /** ISO 8601 — waktu snapshot dibuat. */
  readonly generatedAt: string;
  /** Langkah init yang dijalankan + statusnya. */
  readonly steps: readonly AiSetupStep[];
  /** Path state & entrypoint yang ditulis (relatif project root). */
  readonly statePath: string;       // ".zhi/ai.json"
  readonly entrypointPath: string;  // ".output/ai-context.json"
  /** Snapshot ringkas (entrypoint) — tanpa isi file mentah. */
  readonly context: AiContextPayload;
}

export interface AiSetupStep {
  readonly name: string;         // "verify-envelope" | "verify-ai-config" | "write-state" | "write-context"
  readonly status: "ok" | "skip" | "error";
  readonly message: string;
}

/** Konfigurasi AI per-project — disimpan di `.zhi.json` (bukan rahasia). */
export interface AiConfig {
  /** Endpoint OpenAI-compatible, mis. "https://api.openai.com/v1". */
  readonly baseUrl: string;
  /** Nama model, mis. "gpt-4o-mini". */
  readonly model: string;
}

/** Snapshot ringkas repo untuk AI (tanpa isi file mentah). */
export interface AiContextPayload {
  readonly root: string;
  readonly generatedAt: string;
  /** Struktur file (dari ts-scan): path + jumlah symbol per file. */
  readonly structure: readonly AiFileRef[];
  /** Hasil audit (dari ts-functions): status + summary per file. */
  readonly audit: readonly AiAuditRef[];
  /** Ringkasan status repo (dari health): error/warn count. */
  readonly health: AiHealthSummary;
  /** Status git (read-only): branch, dirty, last commit. */
  readonly git: AiGitStatus;
}

/** State AI per-project yang ditulis `init` ke `.zhi/ai.json`. */
export interface AiState {
  readonly root: string;
  readonly generatedAt: string;
  readonly entrypoint: string;      // ".output/ai-context.json"
  readonly envelopeVersion: string; // versi bentuk TsFunctionsJsonOutput
}
```

## 5. Integrasi dengan `zhi-cli vcs` & `AGENTS.md`

- `zhi-ai init` menyertakan `git` (branch/dirty/last-commit) di
  `context` — data yang sama dipakai `zhi-cli vcs` (`vcs.md` §2 #6:
  integrasi handoff & changelog).
- `zhi-cli vcs` adalah antarmuka *aksi*; `zhi-ai init` adalah
  antarmuka *penyiapan*. Keduanya melengkapi satu sama lain
  (`vcs.md` §2 #2: pengguna = developer **dan** agen).

## 6. Konfigurasi AI & Dependensi

Tiga nilai, dua tempat — pemisahan **rahasia vs metadata**:

```
.zhi.json  (committed, metadata)          .env  (gitignored, rahasia)
┌────────────────────────────────┐        ┌──────────────────────────┐
│ "ai": {                        │        │ AI_API_KEY=sk-...        │
│   "baseUrl": "https://api.…", │        └──────────────────────────┘
│   "model": "gpt-4o-mini"      │
│ }                              │
└────────────────────────────────┘
```

| Nilai | Lokasi | Kenapa di situ |
|---|---|---|
| `AI_BASE_URL` | `.zhi.json` → `ai.baseUrl` | Bukan rahasia; perlu bisa di-sync antar mesin. Endpoint OpenAI-compatible (SDK `openai` memakai `baseURL`). |
| `AI_MODEL` | `.zhi.json` → `ai.model` | Sama — metadata, bisa di-commit. |
| `AI_API_KEY` | `.env` (via `process.env` setelah `dotenv`) | **Hanya** di `.env`. `.env` termasuk `GITIGNORE_MANDATORY`; memasukkan key ke `.zhi.json` = kebocoran ke git. |

**Dependensi:**

```bash
npm i openai dotenv
```

- `openai` — OpenAI SDK (dipakai `zhi-ai test`, bukan `init`).
- `dotenv` — memuat `.env` ke `process.env` tanpa flag launch.

**Alur baca config di `zhi-ai init`:**

```ts
import { config as loadDotenv } from "dotenv";

// 1. .env: ADA → loadDotenv({ path, quiet: true }) → process.env.AI_API_KEY
//          TIDAK ADA → buat .env berisi "AI_API_KEY=\n" (placeholder)
// 2. baca .zhi.json → ai.baseUrl + ai.model (ZhiManifest.ai)
// 3. BILA blok `ai` belum ada / kosong:
//    → tulis default ke .zhi.json (merge, field lain utuh):
//        manifest.ai = { baseUrl: "https://api.openai.com/v1",
//                        model: "gpt-4o-mini" }
//    → step "verify-ai-config" status "ok",
//      pesan "added default ai config to .zhi.json"
// 4. cek AI_API_KEY !== undefined
//    - missing → step "verify-ai-config" status "error",
//      pesan "AI_API_KEY missing in .env" (nilai tak pernah dicetak)
```

**Aturan keamanan:**
- Nilai `AI_API_KEY` tidak pernah muncul di output teks, JSON,
  `.zhi/log.json`, atau `.output/*`.
- `.zhi.json` tidak boleh berisi key (validasi di `zhi-ai test`,
  check `ai-config-secret-free` — `test.md` §4).

## 7. Definition of Done (verifikasi `zhi-ai init`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-ai init --folder src` menulis `.zhi/ai.json` + `.output/ai-context.json` dan return `AiSetupResult` | `node dist/cli/index.js init --folder src` → 2 file dibuat, exit 0 |
| 2 | `zhi-ai init` step `verify-ai-config`: bila `.zhi.json` tak punya `ai.{baseUrl,model}` → **auto-tulis default**; `.env` tanpa `AI_API_KEY` → step error | `steps[]` memuat `verify-ai-config`: default ditambahkan → "added default ai config to .zhi.json" + `.zhi.json` kini punya blok `ai`; `.env` tanpa key → step `error` "AI_API_KEY missing in .env", nilai tak dicetak |
| 3 | `zhi-ai init` (tanpa `--folder`) → `--folder` default `src`; `--folder ""` → exit 2 USAGE | `zhi-ai init` → exit 0 (default src); `zhi-ai init --folder ""` → exit 2 |
| 4 | `zhi-ai init --print` menghasilkan `AiSetupResult` JSON 100% parseable | stdout `JSON.parse()` sukses; `steps[]`, `context` terisi |
| 5 | `zhi-ai init --save` menulis `.output/ai-setup_src.json` (JSON) atau `.txt` (teks P1) | file dibuat sesuai `save.md` §4a |
| 6 | `zhi-ai` tanpa argumen posisi → exit 2 USAGE + pesan (`init`/`test` required) | `zhi-ai` → exit 2 |
| 7 | `tsc --noEmit` + `npm run build` hijau | build output |

## 8. Arah v2

- **Subcommand query** — `zhi-ai context` (mandiri), `zhi-ai summarize`
  (pakai tabel `test.md` §5), `zhi-ai ask "<q>"` (bangun prompt + context
  siap-diumpan ke LLM). Di v1, `init` sudah men-snapshot `context`
  sebagai entrypoint.
- **`--provider`/`--model`** — call LLM langsung dari `zhi-ai ask` memakai
  package **`openai`** (§6) dengan `AI_BASE_URL`/`AI_MODEL` dari `.zhi.json`
  dan `AI_API_KEY` dari `.env` (via `dotenv`); default tetap off.
  Bukan Anthropic API — endpoint OpenAI-compatible, bisa diarahkan ke
  provider mana pun via `AI_BASE_URL`.
- **`--fix-apply`** — terapkan saran (`test.md` §5) untuk `warn` tertentu
  (auto-fix, konfirmasi dulu; `error` tetap manual) — mirip `--fix` di
  `zhi-cli ts-functions`.
- **Staleness detection** — hash `AiContextPayload` + invalidasi bila
  source berubah; `.zhi/ai.json` merekam `generatedAt` +
  `envelopeVersion` untuk cek.
- **`zhi-ai explain "<rule>"`** — jelaskan satu aturan audit + contoh
  (dari tabel `test.md` §5 + doc).
- **Multi-repo context** — `--project <path>` untuk audit repo lain.

## 9. Pelajaran & Konsistensi

- `zhi-ai init` **tidak** menambah dependensi LLM baru selain `openai` +
  `dotenv` (§6); `init` belum memanggil LLM — ia *mengonsumsi* output
  `ts-scan`/`ts-functions`/`health` yang sudah ada (envelope JSON, Fix #27).
- Pemisahan **rahasia vs metadata**: `AI_BASE_URL`/`AI_MODEL` di
  `.zhi.json` (committed), `AI_API_KEY` hanya di `.env` (gitignored).
  Ini mencegah key bocor ke git & tetap memungkinkan config di-sync.
- **Pemisahan deterministik vs nyata**: `init` 100% deterministik (bisa
  di-run offline tanpa key, aman untuk CI). `test` menjalankan 5 check
  deterministik **plus** 1 call LLM nyata (`llm-echo`) — call ini
  *skip* (bukan fail) bila `AI_API_KEY` tak ada, sehingga CI tanpa key
  tetap lulus.
