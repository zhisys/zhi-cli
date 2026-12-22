# Proposal: `zhi ai` — Context Builder & Query Interface untuk AI / LLM

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22.
> Menggantikan stub `docs/id/commands/ai.md` ("Reserved placeholder").
> Terkait: `docs/id/commands/vcs.md` (integrasi agen), `docs/id/flags/print.md`,
> `docs/id/flags/save.md`, `docs/id/commands/ts/functions.md` §7 (CI hook).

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
2. **Menjalankan perintah yang aman** — `zhi` sudah punya aturan
   perusak (`AGENTS.md` §6), tapi tak ada lapisan "tanya AI" yang
   memvalidasi niat AI terhadap aturan itu.
3. **Membaca hasil audit** — 15 error + 130 warn di `ts-functions`
   adalah data, bukan narasi; AI butuh ringkasan *actionable* (apa yang
   melanggar, di file mana, saran fix).

`zhi ai` adalah perintah jembatan antara **data audit zhi** dan **agen
LLM**: menyiapkan lingkungan AI-ready (`setup`) dan memvalidasi bahwa
output zhi benar-benar dapat dikonsumsi AI (`test`).

> **Scope v1 = 2 subcommand saja: `setup` & `test`.** Subcommand lain
> (`context`, `summarize`, `ask`) ditunda ke v2 (§8) — v1 fokus pada
> memastikan `zhi ai` bisa *diaktifkan* dengan benar dan output-nya
> *bisa diuji*, sebelum membangun feature query.

## 2. Ringkasan

`zhi ai <sub>` menjalankan dua aksi di v1:

| Subcommand | Fungsi | Output |
|---|---|---|
| `zhi ai setup` | Siapkan/verifikasi lingkungan AI-ready untuk repo: pastikan output JSON `ts-scan`/`ts-functions` (envelope `TsFunctionsJsonOutput`) tersedia & valid, catat ke `.zhi/ai.json` (state AI), dan (bila perlu) generate `.output/ai-context.json` sebagai entrypoint | `AiSetupResult` |
| `zhi ai test` | Jalankan suite uji non-LLM: validasi bahwa envelope `--print` 100% `JSON.parse()`-able, `summary` konsisten dengan `reports`, tidak ada dependensi LLM/API-key, dan aturan `AGENTS.md` §6 (perusak) tidak dilewati | `AiTestResult` |

Prinsip: **`zhi ai` tidak memanggil LLM apa pun.** Ia menyiapkan
*lingkungan* dan *validasi* yang konsisten & deterministik, lalu agen
(Claude Code, script, CI) yang memakai output-nya. Ini menjaga `zhi`
tetap deterministik, offline, dan tanpa dependensi API-key.

**Bentuk penggunaan:**

```bash
zhi ai setup --folder src       # siapkan state AI + entrypoint .output/ai-context.json
zhi ai test                     # validasi envelope & aturan (exit 0/1)
zhi ai setup --print            # payload AiSetupResult (JSON)
zhi ai test --save              # hasil test → .output/ai-test.json
```

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi ai` memanggil LLM? | **Tidak.** `setup`/`test` hanya menyiapkan state & memvalidasi output. LLM dipakai agen/layers lain. Menjaga deterministik & tanpa API-key. |
| 2 | Subcommand apa saja di v1? | **`setup` & `test` saja.** `setup` = siapkan lingkungan AI-ready; `test` = validasi output. Subcommand lain (`context`, `summarize`, `ask`) → v2 (§8). |
| 3 | Apa yang `setup` lakukan? | (a) verifikasi envelope `ts-scan`/`ts-functions` bisa di-generate & `JSON.parse()`-able; (b) tulis state `.zhi/ai.json` (`AiState`: folder, generatedAt, entrypoint); (c) generate `.output/ai-context.json` (entrypoint = snapshot `AiContextPayload` v1, ringkas — struktur + audit + git, tanpa isi file). |
| 4 | Apa yang `test` lakukan? | Suite uji non-LLM terhadap output zhi: (a) `--print` envelope parseable & `summary.files` ≡ `reports.length`, `summary.functions` ≡ total `functions`; (b) tak ada dependensi LLM/API-key di `src/`; (c) aturan `AGENTS.md` §6 (perusak data) ter-maintain (list tak berubah); (d) exit code mengikuti hasil: semua pass → `0`, ada fail → `1`. |
| 5 | `--folder`? | Ya untuk `setup` — membatasi snapshot ke subtree (default `src`), konsisten dengan `ts-scan`/`ts-functions` (§4a `functions.md`). `test` tak perlu `--folder` (menguji codebase, bukan folder tertentu). |
| 6 | `--print`? | Ya — `setup` & `test` menghasilkan JSON bila `--print` (kontrak `print.md` §2 #3). Default teks. |
| 7 | `--save`? | Ya — `setup` → `.output/ai-setup_<folder>.json`; `test` → `.output/ai-test.json` (kontrak `save.md` §4a). Hasilnya *data* (bukan prompt), jadi `--save` valid untuk keduanya. |
| 8 | `--model`/`--provider`? | **Tidak ada di v1.** Karena tak ada LLM call, tak perlu pilih provider. (v2, lihat §8.) |
| 9 | Exit code? | `setup`: exit 0 (state ditulis) / 3 (no project root, ENV_GUARD) / 2 (argumen salah). `test`: exit 0 (semua pass) / 1 (ada check gagal) / 2 (argumen salah). |
| 10 | Apakah mengubah state? | `setup` **ya** — menulis `.zhi/ai.json` + `.output/ai-context.json` (ini memang fungsi "setup"). `test` **tidak** — read-only (hanya `--save` tulis `.output/`). |
| 11 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global). |
| 12 | Ukuran payload? | Terbatas: `setup` snapshot hanya merangkum (path, symbol, status, count) — tidak menyertakan isi file mentah (hindari context window blowup). Lihat §6. |

## 4. Bentuk Output

### 4.1 `zhi ai setup` — `AiSetupResult`

`setup` mempersiapkan repo untuk dipakai AI: memastikan envelope JSON
`ts-scan`/`ts-functions` tersedia & valid, menulis state `.zhi/ai.json`,
dan menghasilkan entrypoint `.output/ai-context.json` (snapshot ringkas
`AiContextPayload`). Output teks default = satu baris per langkah
(`[ok]`/`[skip]`/`[error]`), mirip `zhi init`.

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
  readonly name: string;         // "verify-envelope" | "write-state" | "write-context"
  readonly status: "ok" | "skip" | "error";
  readonly message: string;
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

### 4.2 `zhi ai test` — `AiTestResult`

`test` menjalankan suite validasi non-LLM (tak ada LLM call). Setiap
check mengembalikan pass/fail + pesan; `test` exit 0 bila semua pass,
exit 1 bila ada yang gagal.

```ts
export interface AiTestResult {
  readonly passed: boolean;
  readonly checks: readonly AiTestCheck[];
  readonly total: { pass: number; fail: number };
}

export interface AiTestCheck {
  readonly name: string;   // "envelope-parseable" | "summary-consistent" | "no-llm-dep" | "destructive-guard"
  readonly ok: boolean;
  readonly message: string;
}
```

Check minimum v1 (deterministik, tanpa network):

| Check | Kriteria pass |
|---|---|
| `envelope-parseable` | output `ts-functions --print` / `ts-scan --print` 100% `JSON.parse()`-able |
| `summary-consistent` | `summary.files` ≡ `reports.length`; `summary.functions` ≡ total `functions[]`; `summary.{ok,warn,error,info}` ≡ hitungan status function |
| `no-llm-dep` | `src/` tidak meng-import/memanggil LLM/API-key (`anthropic`, `openai`, `fetch` ke API) |
| `destructive-guard` | daftar perintah perusak `AGENTS.md` §6 tetap ada & ter-maintain (bukan dihapus diam-diam) |

## 5. Tabel Saran Fix per Aturan (lookup, deterministic)

> Catatan: tabel ini dipakai oleh `zhi ai summarize` di **v2** (§8);
> dipertahankan di sini sebagai knowledge rujukan agar kontrak `AiSuggestion`
> tidak hilang saat `summarize` diimplementasikan.

`AiSuggestion.fix` diambil dari tabel statis berikut (bukan output LLM —
ini knowledge dari `docs/id/commands/ts/functions.md` §3):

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

## 7. Integrasi dengan `zhi vcs` & `AGENTS.md`

- `zhi ai setup` menyertakan `git` (branch/dirty/last-commit) di
  `context` — data yang sama dipakai `zhi vcs` (`vcs.md` §2 #6: integrasi
  handoff & changelog).
- `zhi ai test` memvalidasi `destructive-guard` — daftar perintah perusak
  `AGENTS.md` §6 tetap ter-maintain. AI tak pernah menjalankan perintah
  perusak; hanya `zhi` yang memvalidasi.
- CI: `zhi ai test --print | jsonlint` — exit 1 bila ada check gagal
  (konsisten `functions.md` §7 "CI hook").

## 8. Arah v2

- **Subcommand query** — `zhi ai context` (mandiri), `zhi ai summarize`
  (pakai tabel §5), `zhi ai ask "<q>"` (bangun prompt + context
  siap-diumpan ke LLM). Di v1, `setup` sudah men-snapshot `context`
  sebagai entrypoint.
- **`--provider`/`--model`** — call LLM langsung dari `zhi ai ask`
  (Anthropic API), butuh `ANTHROPIC_API_KEY`; default tetap off (offline).
- **`--fix-apply`** — terapkan saran §5 untuk `warn` tertentu (auto-fix,
  konfirmasi dulu; `error` tetap manual) — mirip `--fix` di
  `ts-functions`.
- **Staleness detection** — hash `AiContextPayload` + invalidasi bila
  source berubah; `.zhi/ai.json` merekam `generatedAt` +
  `envelopeVersion` untuk cek.
- **`zhi ai explain "<rule>"`** — jelaskan satu aturan audit + contoh
  (dari tabel §5 + doc).
- **Multi-repo context** — `--project <path>` untuk audit repo lain.

## 9. Definition of Done (verifikasi — v1: `setup` & `test`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi ai setup --folder src` menulis `.zhi/ai.json` + `.output/ai-context.json` dan return `AiSetupResult` | `node dist/cli/index.js ai setup --folder src` → 2 file dibuat, exit 0 |
| 2 | `zhi ai setup` (tanpa `--folder`) → exit 2 USAGE (konsisten Fix #23) | `node dist/cli/index.js ai setup; echo $?` → 2 |
| 3 | `zhi ai setup --print` menghasilkan `AiSetupResult` JSON 100% parseable | stdout `JSON.parse()` sukses; `steps[]`, `context` terisi |
| 4 | `zhi ai test` menjalankan 4 check (envelope-parseable, summary-consistent, no-llm-dep, destructive-guard) & return `AiTestResult` | exit 0 bila semua pass; `checks[].ok` benar |
| 5 | `zhi ai test` exit 1 bila ada check gagal | `node dist/cli/index.js ai test; echo $?` → 1 saat ada fail |
| 6 | `zhi ai setup --save` / `zhi ai test --save` menulis `.output/ai-setup_<folder>.json` / `.output/ai-test.json` | file dibuat sesuai `save.md` §4a |
| 7 | Tidak ada dependensi LLM / API-key di v1 (`setup`/`test`) | `grep -i "anthropic\|openai\|fetch" src/functions/commands/ai.ts` → kosong |
| 8 | `zhi ai` tanpa subcommand → exit 2 USAGE + pesan (`setup`/`test` required) | `node dist/cli/index.js ai; echo $?` → 2 |
| 9 | `tsc --noEmit` + `npm run build` hijau | build output |

## 10. Pelajaran & Konsistensi

- `zhi ai` **tidak** menambah dependensi — ia *mengonsumsi* output
  `ts-scan`/`ts-functions`/`health` yang sudah ada (envelope JSON, Fix #27).
  Ini contoh pola "AI-ready output" yang sudah dibangun: envelope
  `TsFunctionsJsonOutput` (Fix #27) sengaja memakai `summary` +
  `readonly` agar AI bisa baca cepat tanpa iterasi penuh.
- Keputusan "tanpa LLM di v1" menjaga `zhi` deterministik & aman untuk
  CI (bisa di-pin, di-diff, di-run offline). Integrasi LLM ditunda ke
  v2 (`--provider`) — hanya setelah kontrak payload matang.
- `zhi ai` melengkapi `vcs.md` §2 #2 ("pengguna = developer **dan**
  agen"): di v1 `zhi ai` (setup/test) adalah antarmuka *penyiapan &
  validasi* bagi agen; `vcs` adalah antarmuka *aksi*.
