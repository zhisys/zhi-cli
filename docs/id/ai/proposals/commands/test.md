# Proposal: `zhi-ai test` — Validasi Konfigurasi AI & LLM Echo

> Status: **TERIMPLEMENTASI** (domain `zhi-ai`, `src/ai/*`).
> Domain baru: `zhi-ai` adalah CLI terpisah (`@zhisystem/zhi-ai`), **bukan**
> subcommand `zhi-cli ai` (subcommand transisi `zhi-cli ai` dihapus
> 2026-12-24 — `src/cli/*ai*` dipindah ke domain `src/ai/*`).
> Bentuk CLI: `zhi-ai test [--print] [--json] [--save]`
> — 1 argumen posisi (`init` | `test`), tanpa subcommand nested.
> Dibuat: 2026-12-24 (dipecah dari `docs/id/cli/proposals/commands/ai.md`,
> yang dihapus saat `zhi-ai` dipisahkan dari `zhi-cli`).
> Implementasi: `src/ai/functions/commands/test.ts` (`handleAiTest`),
> `src/ai/constants/commands/test.ts`, `src/ai/types/commands/test.ts`.
> Terkait: `docs/id/ai/proposals/commands/init.md` (operasi init),
> `docs/id/cli/proposals/commands/ts/functions.md` §4b (`--fix` pipeline),
> `docs/id/cli/proposals/flags/print.md`, `docs/id/cli/proposals/flags/save.md`.

## 1. Konteks & Masalah

`zhi-ai test` memvalidasi bahwa lingkungan AI-ready yang disiapkan oleh
`zhi-ai init` benar-benar berfungsi:

- Envelope JSON `ts-scan`/`ts-functions` 100% parseable (kontrak Fix #27).
- `summary` konsisten dengan `reports[]`.
- Tidak ada dependensi LLM tak disetujui (`anthropic`, `@google/ai`, dll.).
- Daftar perintah perusak `AGENTS.md` §6 tetap ter-maintain.
- `ai` block `.zhi.json` bebas secret (`baseUrl` + `model` saja).
- **1 call LLM nyata** (`llm-echo` via `openai`) — verifikasi bahwa
  `AI_BASE_URL`/`AI_MODEL`/`AI_API_KEY` benar-benar mem-serve.

## 2. Ringkasan

`zhi-ai test [--print] [--json] [--save]` menjalankan suite:
**5 check deterministik** (tanpa network) + **1 call LLM nyata**
(`llm-echo`, via package `openai`).

| Check | Network? | Kriteria pass |
|---|---|---|
| `envelope-parseable` | no | output `ts-functions --print` / `ts-scan --print` 100% `JSON.parse()`-able |
| `summary-consistent` | no | `summary.files` ≡ `reports.length`; `summary.functions` ≡ total `functions[]`; `summary.{ok,warn,error,info}` ≡ hitungan status function |
| `no-llm-dep` | no | `src/` hanya boleh memakai dependensi AI yang disetujui: `openai` + `dotenv`. Dependensi LLM lain → fail (keputusan `init.md` §3 #8, #15) |
| `destructive-guard` | no | daftar perintah perusak `AGENTS.md` §6 tetap ada & ter-maintain (bukan dihapus diam-diam) |
| `ai-config-secret-free` | no | `ZhiManifest.ai` (`.zhi.json`) hanya berisi `baseUrl` + `model` — tak ada field API-key |
| `llm-echo` | **ya** | 1 call LLM nyata via `openai` → respons diterima & non-kosong. **Skip** bila `AI_API_KEY` tak ada |

Exit code: 0 (semua pass / skip), 1 (ada check gagal), 2 (argumen salah).

Bila `AI_API_KEY` tidak tersedia (mis. CI tanpa `.env`) → `llm-echo`
berstatus `skip` (bukan fail) — test deterministik tetap jalan & lulus.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `test` memanggil LLM? | **Ya** — satu call `llm-echo` (check ke-6). 5 check lain deterministik & tanpa network. Skip (bukan fail) bila `AI_API_KEY` absen. |
| 2 | `--folder`? | Tidak — `test` menguji codebase, bukan folder tertentu (konsisten `init.md` §3 #4). |
| 3 | `--print`? | Ya — output JSON `AiTestResult` (kontrak `print.md` §2 #3). Default teks P1. |
| 4 | `--json`? | Ya — JSON compact. `--json` menang bila digabung `--print --json` (Fix #35). |
| 5 | `--save`? | Ya — `.output/ai-test.json` (JSON) / `.output/ai-test.txt` (teks P1) (kontrak `save.md` §4a). Hasilnya *data*, bukan prompt. |
| 6 | Exit code? | `test`: exit 0 (semua pass / skip) / 1 (ada check gagal) / 2 (argumen salah). |
| 7 | Mengubah state? | **Tidak** — read-only (hanya `--save` tulis `.output/`). |
| 8 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global `zhi-cli`). |

## 4. Bentuk Output

### 4.1 `zhi-ai test` — `AiTestResult`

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

### 4.2 Check `llm-echo` (detail)

- Prompt trivial, `max_tokens` kecil (biaya minimal):
  ```ts
  new OpenAI({ baseURL: ai.baseUrl, apiKey })
    .chat.completions.create({
      model: ai.model,
      messages: [{ role: "user", content: "Reply with exactly: pong" }],
      max_tokens: 8,
    });
  ```
- Respons diterima & non-kosong → pass; error/empty/timeout → fail.
- **Skip** bila `AI_API_KEY` tidak ada (CI tanpa key) — bukan fail.
- Nilai `AI_API_KEY` tidak pernah dicetak — pesan pass/fail hanya
  `llm-echo: ok (<model>)` / `llm-echo: failed (<alasan singkat>)`.
- Bila `ai.baseUrl`/`ai.model` belum diisi → check fail dengan pesan
  "ai config missing — run `zhi-ai init` first".
- Timeout wajar (mis. 30s) → lewat dari itu = fail.

### 4.3 Keterbatasan & Ukuran Payload

- **Tidak menyertakan isi file** — `init` snapshot hanya merangkum
  (path, symbol name, status, count) untuk menjaga context window agen.
- **Snapshot, bukan live** — payload adalah foto saat `generatedAt`;
  staleness tidak terdeteksi otomatis (v2: hash-based invalidation).
- **git read-only** — hanya `git status`/`log -1`/`branch`; tidak
  menyentuh working tree.
- **Deterministik** — 5 check pertama tanpa LLM, output untuk input yang
  sama selalu identik (cocok untuk diff di CI).

## 5. Tabel Saran Fix per Aturan (lookup, deterministic)

> Tabel ini dipakai oleh `zhi-ai summarize` di **v2** (`init.md` §8);
> dipertahankan di sini sebagai knowledge rujukan agar kontrak
> `AiSuggestion` tidak hilang saat `summarize` diimplementasikan.
> Sumber: `docs/id/cli/proposals/commands/ts/functions.md` §3.

`AiSuggestion.fix` diambil dari tabel statis berikut (bukan output LLM):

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

## 6. Definition of Done (verifikasi `zhi-ai test`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-ai test` menjalankan 5 check deterministik + `llm-echo` & return `AiTestResult` | exit 0 bila semua pass/skip; `checks[].ok` benar; `llm-echo` pass saat key ada, `skip` saat key absen |
| 2 | `zhi-ai test` exit 1 bila ada check gagal | `zhi-ai test; echo $?` → 1 saat ada fail |
| 3 | `zhi-ai test --print` menghasilkan `AiTestResult` JSON 100% parseable | stdout `JSON.parse()` sukses |
| 4 | `zhi-ai test --save` menulis `.output/ai-test.json` (JSON) / `.txt` (teks P1) | file dibuat sesuai `save.md` §4a |
| 5 | Dependensi AI hanya `openai` + `dotenv` (bukan `anthropic` dkk.) | `grep -i "anthropic\|@google/ai" src/` → kosong |
| 6 | `zhi-ai` tanpa argumen posisi → exit 2 USAGE + pesan (`init`/`test` required) | `zhi-ai` → exit 2 |
| 7 | `tsc --noEmit` + `npm run build` hijau | build output |

## 7. Arah v2

- **`--provider`/`--model`** — call LLM langsung dari `zhi-ai ask`
  memakai package **`openai`** (`init.md` §6) dengan `AI_BASE_URL`/`AI_MODEL`
  dari `.zhi.json` dan `AI_API_KEY` dari `.env` (via `dotenv`); default
  tetap off (tanpa key → `ask` tidak jalan). Bukan Anthropic API —
  endpoint OpenAI-compatible, bisa diarahkan ke provider mana pun.
- **`--fix-apply`** — terapkan saran §5 untuk `warn` tertentu
  (auto-fix, konfirmasi dulu; `error` tetap manual) — mirip `--fix` di
  `zhi-cli ts-functions`.
- **Staleness detection** — hash `AiContextPayload` + invalidasi bila
  source berubah.
- **`zhi-ai explain "<rule>"`** — jelaskan satu aturan audit + contoh
  (dari tabel §5 + doc).
- **Multi-repo context** — `--project <path>` untuk audit repo lain.
