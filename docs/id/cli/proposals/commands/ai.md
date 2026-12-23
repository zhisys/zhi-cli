# Proposal: `zhi-cli ai` — Context Builder & Query Interface untuk AI / LLM

> Status: **PROPOSAL** — belum diimplementasikan (v1: `setup` & `test`;
> `fix-ts-functions` v1 sudah diimplementasi 2026-12-23, namun
> **subcommand ini sudah DILIPUT** (2026-12-23) dan digantikan oleh
> flag `--fix` di `zhi-cli ts-functions` — lihat
> `docs/id/proposals/commands/ts/functions.md` §4b).
> Dibuat: 2026-12-22.
> Menggantikan stub `docs/id/proposals/commands/ai.md` ("Reserved placeholder").
> Update 2026-12-22: integrasi LLM memakai package `openai` (OpenAI
> SDK, kompatibel dengan endpoint apa pun via `baseURL`); config
> `AI_BASE_URL`/`AI_MODEL` di `.zhi.json`, `AI_API_KEY` hanya di
> `.env` (dibaca via `dotenv`). Lihat §3 (keputusan 8, 13–15) & §11.
> Update 2026-12-23: subcommand `fix-ts-functions` **dihapus** —
> fungsinya dipindah ke flag `--fix` di `zhi-cli ts-functions`
> (`docs/id/proposals/commands/ts/functions.md` §4b).
> Terkait: `docs/id/proposals/commands/vcs.md` (integrasi agen), `docs/id/proposals/flags/print.md`,
> `docs/id/proposals/flags/save.md`, `docs/id/proposals/commands/ts/functions.md` §7 (CI hook).

## 1. Konteks & Masalah

zhi-cli adalah tool *self-documenting* untuk repo TypeScript-nya sendiri
(audit `ts-functions`, scan `ts-scan`, struktur `health`, environment
`doctor`, log `log`). Data tersebut kini tersimpan sebagai **envelope JSON
machine-parseable** (`TsFunctionsJsonOutput`, `ScanFileJsonOutput`) —
tepat bentuk yang dibutuhkan **AI / LLM** untuk memahami repo ini.

Tapi AI saat ini (Claude Code, atau agen lain) tidak punya cara standar
untuk:

1. **Mendapatkan context repo** — struktur + audit + simbol + git status
   dalam satu payload ringkas & deterministik.
2. **Menjalankan perintah yang aman** — `zhi-cli` sudah punya aturan
   perusak (`AGENTS.md` §6), tapi tak ada lapisan "tanya AI" yang
   memvalidasi niat AI terhadap aturan itu.
3. **Membaca hasil audit** — 15 error + 130 warn di `ts-functions`
   adalah data, bukan narasi; AI butuh ringkasan *actionable* (apa yang
   melanggar, di file mana, saran fix).

`zhi-cli ai` adalah perintah jembatan antara **data audit zhi** dan **agen
LLM**: menyiapkan lingkungan AI-ready (`setup`) dan memvalidasi bahwa
output zhi-cli benar-benar dapat dikonsumsi AI (`test`).

> **Scope v1 = 2 subcommand saja: `setup` & `test`.** Subcommand lain
> (`context`, `summarize`, `ask`) ditunda ke v2 (§8) — v1 fokus pada
> memastikan `zhi-cli ai` bisa *diaktifkan* dengan benar dan output-nya
> *bisa diuji*, sebelum membangun feature query.

## 2. Ringkasan

`zhi-cli ai <sub>` menjalankan dua aksi di v1:

| Subcommand | Fungsi | Output |
|---|---|---|
| `zhi-cli ai setup` | Siapkan/verifikasi lingkungan AI-ready untuk repo: pastikan output JSON `ts-scan`/`ts-functions` (envelope `TsFunctionsJsonOutput`) tersedia & valid, catat ke `.zhi/ai.json` (state AI), dan (bila perlu) generate `.output/ai-context.json` sebagai entrypoint | `AiSetupResult` |
| `zhi-cli ai test` | Jalankan suite validasi: 5 check deterministik (envelope `--print` 100% `JSON.parse()`-able, `summary` konsisten `reports`, hanya deps `openai`+`dotenv`, aturan `AGENTS.md` §6 ter-maintain, `ai` block bebas secret) **+ 1 call LLM nyata** (`llm-echo` via `openai`; skip bila tak ada `AI_API_KEY`) | `AiTestResult` |

> **Catatan (2026-12-23):** Subcommand `zhi-cli ai fix-ts-functions` sudah
> **dihapus** — fungsinya (update real code dari data audit
> `ts-functions`) kini dimiliki oleh flag `--fix` di
> `zhi-cli ts-functions` (`docs/id/proposals/commands/ts/functions.md` §4b).

Prinsip: **`zhi-cli ai setup` tidak memanggil LLM apa pun.** Ia menyiapkan
*lingkungan* yang deterministik (bisa di-pin, di-diff, di-run offline
dalam CI tanpa key). **`zhi-cli ai test` melakukan satu LLM call nyata**
(lewat package `openai`, §11) untuk memverifikasi konfigurasi benar-benar
bisa mem-serve — check `llm-echo` di §4.2. Test lain tetap deterministik
& tanpa network.

**Konfigurasi AI (disediakan `setup`, dipakai `test`):**

| Nilai | Disimpan di | Keterangan |
|---|---|---|
| `AI_BASE_URL` | `.zhi.json` → `ai.baseUrl` (committed) | endpoint OpenAI-compatible, mis. `https://api.openai.com/v1` atau `https://api.adacode.ai/v1` |
| `AI_MODEL` | `.zhi.json` → `ai.model` (committed) | nama model, mis. `gpt-4o-mini` |
| `AI_API_KEY` | `.env` (gitignored) | rahasia — **hanya** di `.env`, dibaca via `dotenv` |

`zhi-cli ai setup` menyediakan ketiganya secara otomatis:
- `.zhi.json` tanpa blok `ai` / `ai.{baseUrl,model}` kosong → **langsung
  tulis default** `{ "ai": { "baseUrl": "https://api.openai.com/v1",
  "model": "gpt-4o-mini" } }` (merge, field lain tak disentuh).
- `.env` tidak ada → **dibuat** dengan placeholder `AI_API_KEY=`
  (user tinggal mengisi nilainya); `.env` yang sudah ada tidak pernah
  dihapus/ditimpa.

Nilai key tidak pernah dicetak/di-log ke output, `.zhi/log.json`, atau
`.output/*`. Lihat §11.

**Bentuk penggunaan:**

```bash
zhi-cli ai setup --folder src       # siapkan state AI + entrypoint .output/ai-context.json
zhi-cli ai test                     # validasi envelope & aturan (exit 0/1)
zhi-cli ai setup --print            # payload AiSetupResult (JSON)
zhi-cli ai test --save              # hasil test → .output/ai-test.json
```

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi-cli ai` memanggil LLM? | **`setup`: tidak** — hanya menyiapkan state & memvalidasi output (deterministik, aman tanpa API-key di CI). **`test`: ya, satu call nyata** (check `llm-echo`, §4.2) — memverifikasi konfigurasi (`AI_BASE_URL`/`AI_MODEL`/`AI_API_KEY`) benar-benar mem-serve. Bila tak ada `.env`/`AI_API_KEY` (mis. CI tanpa key) → check `llm-echo` **skip** (bukan fail). |
| 2 | Subcommand apa saja di v1? | **`setup` & `test` saja.** `setup` = siapkan lingkungan AI-ready; `test` = validasi output. Subcommand lain (`context`, `summarize`, `ask`) → v2 (§8). |
| 3 | Apa yang `setup` lakukan? | (a) verifikasi envelope `ts-scan`/`ts-functions` bisa di-generate & `JSON.parse()`-able; (b) **verify-ai-config**: bila `.zhi.json` tak punya blok `ai.{baseUrl,model}` (atau kosong) → **langsung tulis default** `ai: { baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" }` (merge, field lain tak disentuh); cek `AI_API_KEY` di `.env` (missing → step error, tak bisa di-generate); (c) tulis state `.zhi/ai.json` (`AiState`: folder, generatedAt, entrypoint); (d) generate `.output/ai-context.json` (entrypoint = snapshot `AiContextPayload` v1, ringkas — struktur + audit + git, tanpa isi file). |
| 4 | Apa yang `test` lakukan? | Suite uji: **5 check deterministik** (`envelope-parseable`, `summary-consistent`, `no-llm-dep`, `destructive-guard`, `ai-config-secret-free`) **+ 1 call LLM nyata** (`llm-echo`, via package `openai`): kirim prompt trivial ke `AI_BASE_URL`/`AI_MODEL` dengan `AI_API_KEY`, cek respons kembali. Exit 0 bila semua pass; exit 1 bila ada fail. Bila `AI_API_KEY` tak ada (CI tanpa key) → `llm-echo` **skip** (bukan fail) — test deterministik tetap jalan. |
| 5 | `--folder`? | Ya untuk `setup` — membatasi snapshot ke subtree (default `src`), konsisten dengan `ts-scan`/`ts-functions` (§4a `functions.md`). `test` tak perlu `--folder` (menguji codebase, bukan folder tertentu). |
| 6 | `--print`? | Ya — `setup` & `test` menghasilkan JSON bila `--print` (kontrak `print.md` §2 #3). Default teks. |
| 7 | `--save`? | Ya — `setup` → `.output/ai-setup_<folder>.json`; `test` → `.output/ai-test.json` (kontrak `save.md` §4a). Hasilnya *data* (bukan prompt), jadi `--save` valid untuk keduanya. |
| 8 | Package apa untuk LLM? | **`openai`** (OpenAI SDK) — dipakai `ai test` (`llm-echo`, §4.2) dan v2 (`ask`/`summarize`). SDK-nya kompatibel dengan endpoint apa pun via parameter `baseURL` (`AI_BASE_URL`), jadi provider selain OpenAI (mis. adaCODE, Ollama) tetap didukung. Client dibuat dari config: `new OpenAI({ baseURL: ai.baseUrl, apiKey: process.env.AI_API_KEY })`. |
| 9 | Exit code? | `setup`: exit 0 (state ditulis) / 3 (no project root, ENV_GUARD) / 2 (argumen salah). `test`: exit 0 (semua pass) / 1 (ada check gagal) / 2 (argumen salah). |
| 10 | Apakah mengubah state? | `setup` **ya** — menulis `.zhi/ai.json` + `.output/ai-context.json` (ini memang fungsi "setup"). `test` **tidak** — read-only (hanya `--save` tulis `.output/`). |
| 11 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global). |
| 12 | Ukuran payload? | Terbatas: `setup` snapshot hanya merangkum (path, symbol, status, count) — tidak menyertakan isi file mentah (hindari context window blowup). Lihat §6. |
| 13 | Config `AI_BASE_URL`/`AI_MODEL` di mana? | **`.zhi.json`** (committed, metadata per-project) — blok `ai: { baseUrl, model }`. Alasannya: (a) `.zhi.json` memang metadata committed (kebalikan `.zhi/` yang gitignored); (b) value-nya bukan rahasia, perlu bisa di-sync antar mesin sesuai `init.md` §2 #11; (c) `zhi-cli ai setup` **menulis default** bila blok `ai` belum ada / belum lengkap — user tak perlu mengisinya manual. Tipe: `ZhiManifest` di `types/shared/manifest.ts` diperluas (`AiConfig`). |
| 14 | `AI_API_KEY` di mana? | **Hanya `.env`** (gitignored, `GITIGNORE_MANDATORY`) — rahasia tak boleh masuk `.zhi.json`. Dikonsumsi lewat var `process.env.AI_API_KEY`. |
| 15 | Bagaimana `.env` dibaca? | Install package **`dotenv`** — satu-satunya cara standar Node untuk memuat `.env` ke `process.env` (Node 22 `--env-file` ada, tapi butuh flag launch; `dotenv` portable & tanpa side-effect bila file tak ada). `zhi-cli ai setup` memuat `.env` via `dotenv.config()` lalu **hanya mengecek keberadaan** `AI_API_KEY` — nilai key tidak pernah dicetak/di-log. Check `no-llm-dep` (§4.2) di-update: `openai` + `dotenv` **diperbolehkan** sebagai dependensi AI (bukan pelanggaran); yang tetap dilarang = dependensi LLM lain (`anthropic`, `@google/ai`, `fetch` ke API LLM). |

## 4. Bentuk Output

### 4.1 `zhi-cli ai setup` — `AiSetupResult`

`setup` mempersiapkan repo untuk dipakai AI: memastikan envelope JSON
`ts-scan`/`ts-functions` tersedia & valid, memeriksa konfigurasi AI
(`AI_BASE_URL`/`AI_MODEL` di `.zhi.json`, `AI_API_KEY` di `.env`), menulis
state `.zhi/ai.json`, dan menghasilkan entrypoint `.output/ai-context.json`
(snapshot ringkas `AiContextPayload`). Output teks default = satu baris per
langkah (`[ok]`/`[skip]`/`[error]`), mirip `zhi-cli init`.

Langkah `verify-ai-config`:
- `.zhi.json` → bila blok `ai` **belum ada atau belum lengkap** (`baseUrl`
  / `model` kosong), `setup` **langsung menuliskan default**
  `{ "ai": { "baseUrl": "https://api.openai.com/v1",
  "model": "gpt-4o-mini" } }` ke `.zhi.json` (merge, tanpa menyentuh field
  lain). Pesan step: `added default ai config to .zhi.json`.
  Step hanya `error` bila `.zhi.json` sama sekali tak bisa dibaca/ditulis
  (mis. file korup / tidak ada project root).
- `.env` → bila `.env` **belum ada**, `setup` **membuatnya** dengan
  placeholder `AI_API_KEY=` (satu baris kosong) agar user tinggal mengisi
  nilainya — `.env` yang sudah ada **tidak pernah dihapus/ditimpa**.
  Pesan step: `.env created with AI_API_KEY= — fill in your key`.
  Bila `.env` ada → `AI_API_KEY` dicek via `dotenv`; **nilainya tidak
  pernah dicetak** — pesan hanya `AI_API_KEY present` /
  `AI_API_KEY missing in .env`. Key kosong/missing → step `error`
  (key tidak bisa di-generate otomatis; user perlu mengisinya).

```ts
export interface AiSetupResult {
  /** Folder snapshot (mis. "src" / "src/functions"). */
  readonly root: string;
  /** ISO 8601 — waktu snapshot dibuat. */
  readonly generatedAt: string;
  /** Langkah setup yang dijalankan + statusnya. */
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

/** State AI per-project yang ditulis `setup` ke `.zhi/ai.json`. */
export interface AiState {
  readonly root: string;
  readonly generatedAt: string;
  readonly entrypoint: string;      // ".output/ai-context.json"
  readonly envelopeVersion: string; // versi bentuk TsFunctionsJsonOutput
}
```

### 4.2 `zhi-cli ai test` — `AiTestResult`

`test` menjalankan suite: **5 check deterministik** (tanpa network) +
**1 call LLM nyata** (`llm-echo`, lewat package `openai`). Setiap check
mengembalikan pass/fail/skip + pesan; `test` exit 0 bila semua pass,
exit 1 bila ada yang gagal. Bila `AI_API_KEY` tidak tersedia (mis. CI
tanpa `.env`) → `llm-echo` berstatus `skip` (bukan fail).

```ts
export interface AiTestResult {
  readonly passed: boolean;
  readonly checks: readonly AiTestCheck[];
  readonly total: { pass: number; fail: number; skip: number };
}

export interface AiTestCheck {
  readonly name: string;   // "envelope-parseable" | "summary-consistent" | "no-llm-dep" | "destructive-guard" | "ai-config-secret-free" | "llm-echo"
  readonly ok: boolean;
  /** true = check tidak dijalankan (mis. llm-echo tanpa AI_API_KEY) */
  readonly skip: boolean;
  readonly message: string;
}
```

Check minimum v1:

| Check | Network? | Kriteria pass |
|---|---|---|
| `envelope-parseable` | no | output `ts-functions --print` / `ts-scan --print` 100% `JSON.parse()`-able |
| `summary-consistent` | no | `summary.files` ≡ `reports.length`; `summary.functions` ≡ total `functions[]`; `summary.{ok,warn,error,info}` ≡ hitungan status function |
| `no-llm-dep` | no | `src/` hanya boleh memakai dependensi AI yang disetujui: `openai` + `dotenv`. Dependensi LLM lain (`anthropic`, `@google/ai`, `fetch` ke API LLM, API-key hardcode) → fail (keputusan #8, #15) |
| `destructive-guard` | no | daftar perintah perusak `AGENTS.md` §6 tetap ada & ter-maintain (bukan dihapus diam-diam) |
| `ai-config-secret-free` | no | `ZhiManifest.ai` (`.zhi.json`) hanya berisi `baseUrl` + `model` — tak ada field API-key (key hanya boleh di `.env`, §11) |
| `llm-echo` | **ya** | **1 call LLM nyata** via `openai`: `new OpenAI({ baseURL: ai.baseUrl, apiKey }).chat.completions.create({ model: ai.model, messages: [{ role: "user", content: "Reply with exactly: pong" }], max_tokens: 8 })` → respons diterima & non-kosong. Pass bila ada respons; fail bila error/empty. **Skip** bila `AI_API_KEY` tidak ada (CI tanpa key) |

Catatan `llm-echo`:
- Prompt trivial, `max_tokens` kecil (biaya minimal).
- Nilai `AI_API_KEY` tidak pernah dicetak — pesan pass/fail hanya
  `llm-echo: ok (<model>)` / `llm-echo: failed (<alasan singkat>)`.
- Bila `ai.baseUrl`/`ai.model` belum diisi → check fail dengan pesan
  "ai config missing — run `zhi-cli ai setup` first".
- Timeout wajar (mis. 30s) → lewat dari itu = fail.

## 5. Tabel Saran Fix per Aturan (lookup, deterministic)

> Catatan: tabel ini dipakai oleh `zhi-cli ai summarize` di **v2** (§8);
> dipertahankan di sini sebagai knowledge rujukan agar kontrak `AiSuggestion`
> tidak hilang saat `summarize` diimplementasikan.

`AiSuggestion.fix` diambil dari tabel statis berikut (bukan output LLM —
ini knowledge dari `docs/id/proposals/commands/ts/functions.md` §3):

| Slug | Saran fix |
|---|---|
| `no-any` | Ganti `x: any` → `x: unknown` + narrowing; atau tipe konkret. |
| `no-ts-ignore` | Ganti `@ts-ignore` → `@ts-expect-error` (dan pastikan benar-benar expect error). |
| `import-extensions` | Tambah `.js` di import relatif (NodeNext). |
| `esm-only` | Hapus `require`/`module.exports`; pakai `import`/`export`. |
| `io-write` | Pindahkan fs write ke exception set (`log.ts`/`save.ts`/`ensure-zhi-dir.ts`). |
| `fs-read-only` | Pindahkan read-only I/O ke `shared/` yang memang boleh baca (pola `scan.ts`). |
| `hardcoded-constants` | Import dari `src/constants/exit-codes.js`, jangan hardcode literal. |
| `file-kebab-case` | Rename file ke kebab-case. |
| `function-camelcase` | Rename function ke camelCase. |
| `function-prefix` | Tambah awalan sesuai folder (§3a): `cli*` di `src/cli/`, `<base>*` di `commands/<base>.ts`. |
| `fn-in-const-types` | Pindahkan function ke `src/functions/` (§3b): `commands/`, `flags/`, atau `shared/`. |
| `explicit-export` | Hapus default export; pakai named export. |
| `jsdoc` | Tambah JSDoc `/** */` di atas function exported. |
| `jsdoc-tags` | Lengkapi `@param`/`@returns` (atau `: void`). |
| `no-mutable-state` | Ganti `let` top-level → `const` + frozen; ganti `var` → `const`/`let`. |

## 6. Keterbatasan & Ukuran Payload

- **Tidak menyertakan isi file** — `setup` snapshot hanya merangkum (path,
  symbol name, status, count) untuk menjaga context window agen. Jika AI
  butuh isi file, ia membaca file itu sendiri (tool-nya ada di agen).
- **Snapshot, bukan live** — payload adalah foto saat `generatedAt`;
  staleness tidak terdeteksi otomatis (v2: hash-based invalidation).
- **git read-only** — hanya `git status`/`log -1`/`branch`; tidak
  menyentuh working tree.
- **Deterministik** — tanpa LLM, output untuk input yang sama selalu
  identik (cocok untuk diff di CI, lihat `functions.md` §7).

## 7. Integrasi dengan `zhi-cli vcs` & `AGENTS.md`

- `zhi-cli ai setup` menyertakan `git` (branch/dirty/last-commit) di
  `context` — data yang sama dipakai `zhi-cli vcs` (`vcs.md` §2 #6: integrasi
  handoff & changelog).
- `zhi-cli ai test` memvalidasi `destructive-guard` — daftar perintah perusak
  `AGENTS.md` §6 tetap ter-maintain. AI tak pernah menjalankan perintah
  perusak; hanya `zhi-cli` yang memvalidasi.
- CI: `zhi-cli ai test --print | jsonlint` — exit 1 bila ada check gagal
  (konsisten `functions.md` §7 "CI hook").

## 8. Arah v2

- ~~**Subcommand `fix-ts-functions` (ditambahkan 2026-12-23)**~~ —
  **Dihapus (2026-12-23).** Fungsinya (konsumsi data audit
  `ts-functions` → update real code) dipindahkan ke **flag `--fix` di
  `zhi-cli ts-functions`** — lihat
  `docs/id/proposals/commands/ts/functions.md` §4b.
- **Subcommand query** — `zhi-cli ai context` (mandiri), `zhi-cli ai summarize`
  (pakai tabel §5), `zhi-cli ai ask "<q>"` (bangun prompt + context
  siap-diumpan ke LLM). Di v1, `setup` sudah men-snapshot `context`
  sebagai entrypoint.

### 8a. `zhi-cli ai fix-ts-functions` — Apply Audit Fixes to Real Code (DILIPUT 2026-12-23)

> Status: **DILIPUT** (2026-12-23) — subcommand `fix-ts-functions`
> **dihapus** dari `zhi-cli ai`. Fungsinya kini dimiliki oleh **flag `--fix`
> di `zhi-cli ts-functions`** — lihat
> `docs/id/proposals/commands/ts/functions.md` §4b.
>
> **Riwayat (sebelum diliput):** Subcommand ini diimplementasi 2026-12-23
> (`handleAiFixTsFunctions()` di `src/functions/commands/ai.ts` + tipe
> `FixPlan`/`FixApplyReport` di `src/types/commands/ai.ts` + tabel
> `FIX_PLAN_RULE_ADVICE` di `src/constants/commands/ai.ts`).
> **Perubahan 2026-12-23 (update): subcommand kini *mengupdate real code*,
> bukan hanya menyiapkan plan.** Pipeline apply 2 tahap —
> (a) rewriter deterministik (`function-prefix` rename + `jsdoc-tags`
> JSDoc insert, tanpa LLM) lalu (b) 1 call LLM per file untuk sisa temuan
> `warn` (package `openai`, §11; **skip** bila `AI_API_KEY` absen). Data
> input diambil dari hasil `ts-functions --{file,folder} --print --save`
> (teks P1, Fix #36) / `--json --save` (envelope JSON, Fix #35),
> bukan di-generate ulang.

**Sumber data (wajib, flag `--file` atau `--folder`):**

| Flag | Input dibaca dari | Persyaratan |
|---|---|---|
| `--file <path>` | `.output/ts-functions_<basename>.txt` (teks P1, hasil `ts-functions --file <path> --print --save`) **atau** `.output/ts-functions_<basename>.json` (envelope `TsFunctionsJsonOutput`, hasil `ts-functions --file <path> --json --save`) | file harus sudah ada — di-generate dulu oleh `zhi-cli ts-functions --file <path> --print --save` / `--json --save`; bila file tak ada / tak bisa dibaca → `ENV_GUARD` (3), pesan `input file not found (run ts-functions --file <path> --print --save first)` |
| `--folder <dir>` | `.output/ts-functions_<suffix>.txt` / `.json` (suffix §4a `save.md`/`file.md`: `--folder src` → `ts-functions_src`, `--folder src/cli` → `ts-functions_src_cli`) | sama |

> **Catatan format (Fix #35/#36):** `--print --save` menulis **teks P1**
> (`.txt`, tabel `SEVERITY | FILE | LINE | FN_NAME | RULES` — tanpa pesan
> per rule), sedangkan `--json --save` menulis **JSON compact**
> (`TsFunctionsJsonOutput` lengkap dengan `details[].message`).
> `fix-ts-functions` menerima **keduanya**: `.txt` di-parse per baris
> (`severity|file|lines|function|rules`), `.json` di-parse langsung.
> Bila kedua file ada → `.json` diutamakan (data lebih kaya: pesan asli).
> Parsing `.txt`: `rules` = `rule:status[,rule:status2]` → tiap pair jadi
> `FixPlanDetail`; `message` diisi placeholder `"(see ts-functions --json for full message)"`
> karena teks P1 tak memuat pesan. Saran `fix` tetap dari tabel §5.

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--file` **eksklusif** dengan `--folder`? | **Ya** — sama persis dengan `ts-functions` (keputusan #2 `file.md`): keduanya diberikan → `USAGE` (2), tak satu pun diberikan → `USAGE` (2). |
| 2 | Output disimpan di mana? | `.output/ai-fix-ts-functions_<basename-or-suffix>.json` — suffix = `--file` basename tanpa ekstensi (`ai-fix-ts-functions_index.json`) atau `--folder` nilai efektif dengan `/`→`_` (`ai-fix-ts-functions_src_cli.json`), konsisten pola naming §4a `save.md`. **Ditulis walau 0 temuan** (fix plan kosong valid; exit `OK`). |
| 3 | Isi file (shape)? | Envelope `FixPlan` — lihat §8a.1. Isinya **hanya** data audit + saran fix per rule (lookup tabel §5) — bukan LLM output, sehingga deterministik. Setelah plan dibuat, **sumber asli ikut diperbarui** (lihat #4); report apply-nya = `FixApplyReport` (§8a.1b). |
| 4 | Apakah memanggil LLM / mengupdate code? | **Ya — `fix-ts-functions` mengupdate real code** (perubahan 2026-12-23, menggantikan keputusan lama "hanya menyiapkan plan"). Pipeline apply 2 tahap: **(a) deterministic pass-1** — rewriter tanpa LLM untuk rule yang jelas: `function-prefix` (rename deklarasi + semua call-site di file yang sama, prefix dari §3a) dan `jsdoc-tags` (insert `@param`/`@returns` di JSDoc di atas deklarasi); rule lain & semua rule `error` → **skipped** (manual review). **(b) LLM pass** — untuk sisa temuan `warn` yang tak punya rewriter: 1 call LLM per file via package `openai` (§11; `.zhi.json` `ai.baseUrl`/`ai.model` + `AI_API_KEY` dari `.env` via `dotenv`), prompt = temuan audit + source file, respons = source terbaru (hanya fence ```typescript). LLM **skip** (bukan fail) bila tak ada `AI_API_KEY`/config — konsisten kebijakan `llm-echo` di `ai test`. Hanya file yang isinya berubah yang di-`writeFile` (idempotent: re-run tanpa perubahan tak menulis ulang). |
| 5 | `--print`? | Ya — **print saja task AI**: stdout = report apply (`FixApplyReport` teks P1: `[ok]`/`[--]` per rule + daftar perubahan source, §8a.2), **tanpa** menulis file apa pun. Konsisten `print.md`. |
| 6 | `--json`? | Ya — ubah format output menjadi **JSON compact `FixApplyReport`** (bukan teks P1); `--json` menang bila digabung `--print --json` (kontrak Fix #35). |
| 7 | `--save`? | Ya — simpan report di `.output/`: ekstensi ikut format flag (Fix #35, `save.md` §2a): `--json --save` → `.output/ai-fix-ts-functions_<suffix>.json` (JSON compact); `--save` / `--print --save` (tanpa `--json`) → `.output/ai-fix-ts-functions_<suffix>.txt` (teks P1). Pesan `[zhi-cli ai fix-ts-functions] saved <path>` ke stderr. Tanpa flag `--save` report **tidak** disimpan — hanya update source yang tetap terjadi. |
| 8 | Exit code? | `OK` (0) — update source berhasil (termasuk 0 temuan / semua skip). `USAGE` (2) — flag cakupan tak valid. `ENV_GUARD` (3) — input file tak ada/tak bisa dibaca. `FAIL` (1) — gagal menulis report `--save` ke `.output/`. |
| 8 | Tercatat di log? | Ya — auto-append `.zhi/log.json` (mekanisme global, keputusan #11 `ai.md`). |
| 9 | Nama subcommand di parser? | `parseAiArgs()` menambah case `"fix-ts-functions"` (`AiSubcommand` → `"setup" \| "test" \| "fix-ts-functions"`), plus `--file` (`file: string \| undefined`) di `AiFlags`. `--folder` sudah ada (default `src` bila tanpa nilai). `aiHandle()` men-dispatch ke `handleAiFixTsFunctions()`. |

#### 8a.1. Shape `FixPlan` (file output)

```ts
/** Output `zhi-cli ai fix-ts-functions` — disimpan ke `.output/`. */
export interface FixPlan {
  /** Subcommand & versi bentuk envelope. */
  readonly command: "ai fix-ts-functions";
  /** ISO 8601 — waktu plan dibuat. */
  readonly generatedAt: string;
  /** Input source yang dikonsumsikan (path `.output/` relatif). */
  readonly source: string;            // mis. ".output/ts-functions_index.txt"
  /** Cakupan input. */
  readonly root: string;              // "--file" value / "--folder" value (dari input)
  /** Jumlah total fix instructions (sum `fixes.length` semua item). */
  readonly totalFixes: number;
  /** Per file yang punya temuan. */
  readonly files: readonly FixPlanFile[];
}

export interface FixPlanFile {
  readonly path: string;             // path file relatif project root
  /** worst status file (dari audit `status`). */
  readonly status: "ok" | "warn" | "error" | "info";
  readonly fixes: readonly FixPlanItem[];
}

export interface FixPlanItem {
  readonly function: string;         // nama function
  readonly startLine: number;
  readonly endLine: number;
  readonly severity: "ok" | "warn" | "error" | "info";
  /** Satu entry per rule yang temuan (details[] dari audit). */
  readonly details: readonly FixPlanDetail[];
}

export interface FixPlanDetail {
  readonly rule: string;            // slug aturan (mis. "function-prefix")
  readonly status: "warn" | "error" | "info";
  readonly line: number;
  readonly message: string;         // pesan audit asli (JSON) / placeholder (txt)
  readonly fix: string;            // saran fix dari tabel §5 (lookup, bukan LLM)
  readonly fixType: "manual" | "auto-able";
  // fixType: "error" → "manual" (harus di-review);
  //          "warn"/"info" → "auto-able" (siap untuk `--fix-apply` §8)
}
```

**Contoh output** (`zhi-cli ai fix-ts-functions --file src/cli/index.ts`
setelah `zhi-cli ts-functions --file src/cli/index.ts --json --save`):

```json
{
  "command": "ai fix-ts-functions",
  "generatedAt": "2026-12-23T14:30:00Z",
  "source": ".output/ts-functions_index.json",
  "root": "src/cli/index.ts",
  "totalFixes": 10,
  "files": [
    {
      "path": "src/cli/index.ts",
      "status": "warn",
      "fixes": [
        {
          "function": "resolveHandler",
          "startLine": 68,
          "endLine": 74,
          "severity": "warn",
          "details": [
            {
              "rule": "function-prefix",
              "status": "warn",
              "line": 68,
              "message": "function \"resolveHandler\" in src/cli/index.ts should start with \"cli\" (§3a folder-prefix naming, e.g. \"cli\" + \"ParseArgs\")",
              "fix": "Tambah awalan sesuai folder (§3a): `cli*` di `src/cli/`, `<base>*` di `commands/<base>.ts`.",
              "fixType": "auto-able"
            },
            {
              "rule": "jsdoc-tags",
              "status": "warn",
              "line": 68,
              "message": "resolveHandler: missing @returns",
              "fix": "Lengkapi `@param`/`@returns` (atau `: void`).",
              "fixType": "auto-able"
            }
          ]
        }
      ]
    }
  ]
}
```

**Contoh input nyata** (`ts-functions --file src/cli/index.ts --print --save`
→ `.output/ts-functions_index.txt`, P1, Fix #36):

```
severity|file                                  |lines   |function                  |rules
------|--------------------------------------|--------|--------------------------|----------------------------------------
warn  |src/cli/index.ts                      |68-74   |resolveHandler            |function-prefix:warn,jsdoc-tags:warn
warn  |src/cli/index.ts                      |87-107  |main                      |function-prefix:warn,jsdoc-tags:warn
warn  |src/cli/index.ts                      |139-143 |formatFlag                |function-prefix:warn,jsdoc-tags:warn
warn  |src/cli/index.ts                      |158-184 |printHelp                 |function-prefix:warn,jsdoc-tags:warn
warn  |src/cli/index.ts                      |204-228 |displayKey                |function-prefix:warn,jsdoc-tags:warn
----------------------------------------
  0 ok · 5 warn · 0 error · 0 info
```

→ `fix-ts-functions` mem-parse 5 baris di atas menjadi 5 `FixPlanItem`
(masing-masing 2 `FixPlanDetail`), total 10 fix instruction.

#### 8a.1b. Shape `FixApplyReport` (output apply — `--print`/`--json`/`--save`)

Setelah `FixPlan` dibuat, pipeline apply (§8a decision #4) memperbarui
**source asli** dan menghasilkan report:

```ts
/** Hasil apply satu rule pada satu function (§8a). */
export interface FixApplyResult {
  readonly file: string;            // path relatif project root (target edit)
  readonly function: string;        // nama function (unit audit)
  readonly rule: string;            // slug rule yang di-apply
  readonly ruleStatus: "warn" | "error" | "info";
  readonly status: "applied" | "skipped";
  /** applied: perubahan yang dilakukan; skipped: alasan. */
  readonly note: string;
}

/** Output `zhi-cli ai fix-ts-functions` (mode apply) — stdout `--print`/`--json`, file `--save`. */
export interface FixApplyReport {
  readonly command: "ai fix-ts-functions";
  readonly generatedAt: string;     // ISO 8601
  readonly root: string;            // --file / --folder value
  readonly applied: number;
  readonly skipped: number;
  readonly edits: readonly FixApplyResult[];
  /** Satu line per file yang benar-benar berubah di source. */
  readonly changes: readonly string[];
}
```

**Contoh `--json`** (compact, 1 baris; dipretty di sini):

```json
{
  "command": "ai fix-ts-functions",
  "generatedAt": "2026-12-23T14:35:00Z",
  "root": "src/cli/index.ts",
  "applied": 10,
  "skipped": 0,
  "edits": [
    {
      "file": "src/cli/index.ts",
      "function": "resolveHandler",
      "rule": "function-prefix",
      "ruleStatus": "warn",
      "status": "applied",
      "note": "renamed resolveHandler → cliResolveHandler (declaration + call sites)"
    },
    {
      "file": "src/cli/index.ts",
      "function": "resolveHandler",
      "rule": "jsdoc-tags",
      "ruleStatus": "warn",
      "status": "applied",
      "note": "JSDoc @returns line inserted (TODO marker — LLM pass refines)"
    }
  ],
  "changes": ["src/cli/index.ts updated (8093 → 8725 chars)"]
}
```

#### 8a.2. Teks stdout `--print` (task AI) & `--save`

`--print` mencetak **saja** task AI (report apply teks P1, tanpa menulis
file):

```
[zhi-cli ai fix-ts-functions] apply report — 10 applied, 0 skipped
[ok] src/cli/index.ts · resolveHandler · function-prefix — renamed resolveHandler → cliResolveHandler (declaration + call sites)
[ok] src/cli/index.ts · resolveHandler · jsdoc-tags — JSDoc @returns line inserted (TODO marker — LLM pass refines)
[ok] src/cli/index.ts · main · function-prefix — renamed main → cliMain (declaration + call sites)
...
   • src/cli/index.ts updated (8093 → 8725 chars)
```

**Semantik flag (ringkas):**

| Flag | Stdout | `.output/` | Source diupdate? |
|---|---|---|---|
| (tanpa flag) | — (diam) | — | **ya** (apply selalu jalan) |
| `--print` | teks P1 task AI | — | **ya** |
| `--json` | JSON compact `FixApplyReport` | — | **ya** |
| `--save` | — | `.output/ai-fix-ts-functions_<suffix>.txt` (teks P1) | **ya** |
| `--print --save` | teks P1 | `.output/ai-fix-ts-functions_<suffix>.txt` | **ya** |
| `--json --save` | JSON compact | `.output/ai-fix-ts-functions_<suffix>.json` (JSON compact) | **ya** |
| `--print --json` | JSON compact (`--json` menang) | — | **ya** |

**Bentuk penggunaan:**

```bash
zhi-cli ts-functions --file src/cli/index.ts --print --save   # input teks P1 (Fix #36)
zhi-cli ts-functions --file src/cli/index.ts --json --save    # input JSON lengkap (Fix #35)
zhi-cli ai fix-ts-functions --file src/cli/index.ts           # update source; diam
zhi-cli ai fix-ts-functions --file src/cli/index.ts --print   # print task AI saja
zhi-cli ai fix-ts-functions --file src/cli/index.ts --json    # JSON FixApplyReport
zhi-cli ai fix-ts-functions --folder src/cli --json --save    # → .output/ai-fix-ts-functions_src_cli.json
```

#### 8a.3. Definition of Done (verifikasi `fix-ts-functions`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `npx @zhisystem/zhi ai fix-ts-functions --file src/cli/index.ts` membaca `.output/ts-functions_index.{txt,json}`, **mengupdate source** (`function-prefix` rename + `jsdoc-tags` insert) dan exit 0 | `src/cli/index.ts` berubah (rename `resolveHandler`→`cliResolveHandler` dll., 10 applied); exit 0 |
| 2 | `--folder src/cli` membaca `ts-functions_src_cli.*` → update source file subtree | exit 0, `edits[].file` di `src/cli/**` |
| 3 | `--file` + `--folder` bersamaan → exit 2 (`USAGE`); tanpa keduanya → exit 2 (`USAGE`) | pesan `--file and --folder are mutually exclusive` / `--file or --folder is required` |
| 4 | Input file belum ada (mis. belum run `ts-functions --save`) → exit 3 (`ENV_GUARD`) | pesan `input file not found (...)` |
| 5 | `--print` → stdout teks P1 task AI (report apply), **tidak** menulis file | stdout berisi `[ok]`/`[--]` per rule + `changes`; `.output/ai-fix-ts-functions_*` tak dibuat |
| 6 | `--json` → stdout JSON compact `FixApplyReport` 100% parseable; `--print --json` → JSON menang | stdout `JSON.parse()` sukses |
| 7 | `--save` → simpan report di `.output/` (ekstensi ikut format: `--json --save` → `.json`, `--save`/`--print --save` → `.txt`) | file `.output/ai-fix-ts-functions_<suffix>.{txt,json}` dibuat |
| 8 | 0 temuan → exit 0, tidak ada perubahan source, `applied: 0` | verifikasi file `ts-functions` yang semua ok |
| 9 | `fix` diambil dari tabel §5 (lookup statis); LLM hanya untuk sisa `warn` tanpa rewriter — **skip** bila `AI_API_KEY` absen | tanpa `.env`/key → rule non-rewriter `skipped` note "LLM unavailable", exit 0 |
| 10 | `tsc --noEmit` + `npm run build` hijau | build output |
- **`--provider`/`--model`** — call LLM langsung dari `zhi-cli ai ask`
  memakai package **`openai`** (§11) dengan `AI_BASE_URL`/`AI_MODEL`
  dari `.zhi.json` dan `AI_API_KEY` dari `.env` (via `dotenv`); default
  tetap off (tanpa key → `ask` tidak jalan). Bukan Anthropic API —
  endpoint OpenAI-compatible, bisa diarahkan ke provider mana pun via
  `AI_BASE_URL`.
- **`--fix-apply`** — terapkan saran §5 untuk `warn` tertentu (auto-fix,
  konfirmasi dulu; `error` tetap manual) — mirip `--fix` di
  `ts-functions`.
- **Staleness detection** — hash `AiContextPayload` + invalidasi bila
  source berubah; `.zhi/ai.json` merekam `generatedAt` +
  `envelopeVersion` untuk cek.
- **`zhi-cli ai explain "<rule>"`** — jelaskan satu aturan audit + contoh
  (dari tabel §5 + doc).
- **Multi-repo context** — `--project <path>` untuk audit repo lain.

## 11. Konfigurasi AI & Dependensi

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
| `AI_BASE_URL` | `.zhi.json` → `ai.baseUrl` | Bukan rahasia; perlu bisa di-sync antar mesin (kontrak `init.md` §2 #11, `.zhi.json` committed). Endpoint OpenAI-compatible (bukan hanya OpenAI — SDK `openai` memakai `baseURL`). |
| `AI_MODEL` | `.zhi.json` → `ai.model` | Sama — metadata, bisa di-commit. |
| `AI_API_KEY` | `.env` (via `process.env` setelah `dotenv`) | **Hanya** di `.env`. `.env` termasuk `GITIGNORE_MANDATORY` (`gitignore-entries.ts`); memasukkan key ke `.zhi.json` = kebocoran ke git. |

**Dependensi (install):**

```bash
npm i openai dotenv
```

- `openai` — OpenAI SDK. Client dibuat (v2) dengan
  `new OpenAI({ baseURL, apiKey })`; `baseURL` dari `.zhi.json`,
  `apiKey` dari `process.env.AI_API_KEY`.
- `dotenv` — satu-satunya cara memuat `.env` ke `process.env`
  tanpa flag launch (`node --env-file` butuh perubahan cara
  menjalankan; `dotenv` tetap jalan dari dalam `zhi-cli`).
  `dotenv.config()` tanpa parameter memuat `.env` dari CWD;
  bila file tak ada → no-op (aman, tak error).

**Alur baca config di `zhi-cli ai`:**

```ts
import { config as loadDotenv } from "dotenv";
import OpenAI from "openai";

// --- `zhi-cli ai setup` (tanpa LLM call) ---
// 1. .env: ADA → loadDotenv({ path, quiet: true }) → process.env.AI_API_KEY
//          TIDAK ADA → buat .env berisi "AI_API_KEY=" (placeholder; user isi)
// 2. baca .zhi.json → ai.baseUrl + ai.model (ZhiManifest.ai, §3 #13)
// 3. BILA blok `ai` belum ada / baseUrl kosong / model kosong:
//    → tulis default ke .zhi.json (merge, field lain utuh):
//        manifest.ai = { baseUrl: "https://api.openai.com/v1",
//                        model: "gpt-4o-mini" }
//    → step "verify-ai-config" status "ok",
//      pesan "added default ai config to .zhi.json"
// 4. cek AI_API_KEY !== undefined
//    - missing → step "verify-ai-config" status "error", pesan
//      "AI_API_KEY missing di .env" (nilainya TIDAK dicetak)

// --- `zhi-cli ai test` (satu call nyata: check llm-echo, §4.2) ---
// 1. AI_API_KEY tidak ada → check llm-echo status "skip" (bukan fail)
// 2. ada → client = new OpenAI({ baseURL: ai.baseUrl, apiKey })
// 3. client.chat.completions.create({ model: ai.model,
//      messages: [{ role: "user", content: "Reply with exactly: pong" }],
//      max_tokens: 8 })
// 4. respons diterima & non-kosong → pass; error/empty/timeout → fail
```

**Aturan keamanan:**
- Nilai `AI_API_KEY` tidak pernah muncul di output teks, JSON,
  `.zhi/log.json`, atau `.output/*`.
- `.zhi.json` tidak boleh berisi key (validasi `zhi-cli ai test`
  `ai-config-secret-free`: `ai` block hanya `baseUrl` + `model`).
- Check `no-llm-dep` (§4.2) memperbolehkan `openai` + `dotenv`
  (keputusan #15); dependensi LLM lain tetap fail.

## 9. Definition of Done (verifikasi — v1: `setup` & `test`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-cli ai setup --folder src` menulis `.zhi/ai.json` + `.output/ai-context.json` dan return `AiSetupResult` | `node dist/cli/index.js ai setup --folder src` → 2 file dibuat, exit 0 |
| 1a | `zhi-cli ai setup` step `verify-ai-config`: bila `.zhi.json` tak punya `ai.{baseUrl,model}` (atau kosong) → **auto-tulis default**; `.env` tanpa `AI_API_KEY` → step error | `steps[]` memuat `verify-ai-config`: default ditambahkan → pesan "added default ai config to .zhi.json" + `.zhi.json` kini punya blok `ai`; `.env` tanpa key → step `error` "AI_API_KEY missing di .env", nilai tak dicetak |
| 2 | `zhi-cli ai setup` (tanpa `--folder`) → exit 2 USAGE (konsisten Fix #23) | `node dist/cli/index.js ai setup; echo $?` → 2 |
| 3 | `zhi-cli ai setup --print` menghasilkan `AiSetupResult` JSON 100% parseable | stdout `JSON.parse()` sukses; `steps[]`, `context` terisi |
| 4 | `zhi-cli ai test` menjalankan 5 check deterministik (envelope-parseable, summary-consistent, no-llm-dep, destructive-guard, ai-config-secret-free) **+ check `llm-echo`** (1 call `openai` nyata) & return `AiTestResult` | exit 0 bila semua pass; `checks[].ok` benar; `llm-echo` pass saat key ada, `skip` saat key absen |
| 5 | `zhi-cli ai test` exit 1 bila ada check gagal | `node dist/cli/index.js ai test; echo $?` → 1 saat ada fail |
| 6 | `zhi-cli ai setup --save` / `zhi-cli ai test --save` menulis `.output/ai-setup_<folder>.json` / `.output/ai-test.json` | file dibuat sesuai `save.md` §4a |
| 7 | Dependensi AI hanya `openai` + `dotenv` (bukan `anthropic` dkk.) | `grep -i "anthropic\|@google/ai" src/` → kosong; `openai` dipakai di `ai test` (`llm-echo`) |
| 8 | `zhi-cli ai` tanpa subcommand → exit 2 USAGE + pesan (`setup`/`test` required) | `node dist/cli/index.js ai; echo $?` → 2 |
| 9 | `tsc --noEmit` + `npm run build` hijau | build output |

## 10. Pelajaran & Konsistensi

- `zhi-cli ai` **tidak** menambah dependensi LLM baru selain `openai` +
  `dotenv` (§11); v1 (`setup`/`test`) belum memanggil LLM — ia
  *mengonsumsi* output `ts-scan`/`ts-functions`/`health` yang sudah ada
  (envelope JSON, Fix #27). Ini contoh pola "AI-ready output" yang sudah
  dibangun: envelope `TsFunctionsJsonOutput` (Fix #27) sengaja memakai
  `summary` + `readonly` agar AI bisa baca cepat tanpa iterasi penuh.
- Pemisahan **rahasia vs metadata**: `AI_BASE_URL`/`AI_MODEL` di
  `.zhi.json` (committed), `AI_API_KEY` hanya di `.env` (gitignored).
  Ini mencegah key bocor ke git & tetap memungkinkan config di-sync.
- **Pemisahan deterministik vs nyata**: `setup` 100% deterministik (bisa
  di-run offline tanpa key, aman untuk CI). `test` menjalankan 5 check
  deterministik **plus** 1 call LLM nyata (`llm-echo`) — call ini
  *skip* (bukan fail) bila `AI_API_KEY` tak ada, sehingga CI tanpa key
  tetap lulus. Integrasi LLM yang lebih berat (`ask`/`summarize`) ditunda
  ke v2 — hanya setelah kontrak payload matang.
- `zhi-cli ai` melengkapi `vcs.md` §2 #2 ("pengguna = developer **dan**
  agen"): di v1 `zhi-cli ai` (setup/test) adalah antarmuka *penyiapan &
  validasi* bagi agen; `vcs` adalah antarmuka *aksi*.
