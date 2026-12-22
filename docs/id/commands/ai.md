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
LLM**: meng-ekspor context (build), merangkum temuan (summarize), dan
menjawab pertanyaan terstruktur tentang repo (ask).

## 2. Ringkasan

`zhi ai <sub>` menjalankan tiga aksi:

| Subcommand | Fungsi | Output |
|---|---|---|
| `zhi ai context` | Kumpulkan context repo (struktur, audit, simbol, git) menjadi satu payload JSON/teks | `AiContextPayload` |
| `zhi ai summarize` | Ringkas temuan `ts-functions` menjadi daftar actionable untuk AI | `AiSummaryPayload` |
| `zhi ai ask "<q>"` | Jawab pertanyaan terstruktur tentang repo (tanpa calling LLM; bangun prompt + context untuk agen) | prompt + context, siap diumpan ke LLM |

Prinsip: **`zhi ai` tidak memanggil LLM apa pun.** Ia menyiapkan
*context* dan *prompt* yang konsisten & aman, lalu agen (Claude Code,
script, CI) yang mengumpankannya ke model. Ini menjaga `zhi` tetap
deterministik, offline, dan tanpa dependensi API-key.

**Bentuk penggunaan:**

```bash
zhi ai context --print          # payload context (JSON)
zhi ai summarize --folder src   # ringkas 15 error + 130 warn
zhi ai ask "kenapa exit code 1?" --folder src   # bangun prompt+context
```

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi ai` memanggil LLM? | **Tidak.** Hanya menyiapkan context + prompt. LLM dipanggil oleh agen/layers lain. Menjaga deterministik & tanpa API-key. |
| 2 | Subcommand apa saja? | `context`, `summarize`, `ask`. `context` & `summarize` menghasilkan payload; `ask` menghasilkan prompt siap-gunakan. |
| 3 | Input data dari mana? | `context` memanggil `ts-scan` + `ts-functions` + `health` + git (read-only) in-memory; tidak butuh file `.output/` prasyarat. |
| 4 | `--folder`? | Ya — membatasi scan/audit ke subtree (default `src`), konsisten dengan `ts-scan`/`ts-functions` (§4a `functions.md`). |
| 5 | `--print`? | Ya — semua subcommand menghasilkan JSON envelope bila `--print` (kontrak `print.md` §2 #3). Default teks. |
| 6 | `--save`? | Ya — `context`/`summarize` bisa disimpan ke `.output/ai_<sub>_<folder>.json` (kontrak `save.md` §4a). `ask` tidak (hasilnya prompt, bukan data). |
| 7 | `--model`/`--provider`? | **Tidak ada di v1.** Karena tak ada LLM call, tak perlu pilih provider. (v2, lihat §8.) |
| 8 | Exit code? | Mengikuti data yang dibaca: ada `error` di audit yang diringkas → `1` (FAIL, konsisten §2 #6 `functions.md`); tak ada error → `0`. Tak bisa mulai (no project root) → `3` (ENV_GUARD). Argumen salah → `2`. |
| 9 | Apakah mengubah state? | **Tidak** (selain `--save` menulis `.output/`). `zhi ai` read-only terhadap `src/`. |
| 10 | Tercatat di log? | **Ya** — auto-append `.zhi/log.json` (mekanisme global). |
| 11 | Ukuran payload? | Terbatas: `context` hanya merangkum, tidak menyertakan isi file mentah (hindari context window blowup). Lihat §6. |

## 4. Bentuk Output

### 4.1 `zhi ai context` — `AiContextPayload`

```ts
export interface AiContextPayload {
  /** Folder scan (mis. "src" / "src/functions"). */
  readonly root: string;
  /** Time-stamp snapshot (ISO 8601) — untuk cache / staleness check. */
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
```

### 4.2 `zhi ai summarize` — `AiSummaryPayload`

```ts
export interface AiSummaryPayload {
  readonly root: string;
  readonly total: { error: number; warn: number; info: number };
  /** Temuan di-rank: error dulu, lalu warn; tiap item actionable. */
  readonly findings: readonly AiFinding[];
  /** Saran fix per slug aturan (lookup, bukan generik). */
  readonly suggestions: readonly AiSuggestion[];
}

export interface AiFinding {
  readonly file: string;
  readonly func: string;
  readonly rule: string;      // slug ts-functions
  readonly status: AuditStatus;
  readonly line: number;
  readonly message: string;
}

export interface AiSuggestion {
  readonly rule: string;
  /** Perbaikan konkret per aturan (lookup dari tabel §5). */
  readonly fix: string;
}
```

### 4.3 `zhi ai ask "<q>"` — `AiAskPayload`

`ask` **tidak** menjawab — ia membangun *prompt siap-gunakan* untuk
agen. Output = prompt teks + context (JSON) agar agen (Claude Code) bisa
diumpankan langsung:

```
# Pertanyaan
<q>

# Konteks (JSON, ts-scan + ts-functions + git)
<AiContextPayload>

# Instruksi
Jawab berdasarkan context di atas. Rujuk file + baris. Jangan mengarang
simbol yang tak ada di context.
```

## 5. Tabel Saran Fix per Aturan (lookup, deterministic)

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

- **Tidak menyertakan isi file** — `context` hanya merangkum (path,
  symbol name, status, count) untuk menjaga context window agen. Jika AI
  butuh isi file, ia membaca file itu sendiri (tool-nya ada di agen).
- **Snapshot, bukan live** — payload adalah foto saat `generatedAt`;
  staleness tidak terdeteksi otomatis (v2: hash-based invalidation).
- **git read-only** — hanya `git status`/`log -1`/`branch`; tidak
  menyentuh working tree.
- **Deterministik** — tanpa LLM, output untuk input yang sama selalu
  identik (cocok untuk diff di CI, lihat `functions.md` §7).

## 7. Integrasi dengan `zhi vcs` & `AGENTS.md`

- `zhi ai context` menyertakan `git` (branch/dirty/last-commit) — output
  yang sama dipakai `zhi vcs` (`vcs.md` §2 #6: integrasi handoff &
  changelog).
- `zhi ai ask` adalah *tanya*; keputusan eksekusi tetap di `zhi vcs` +
  aturan perusak `AGENTS.md` §6. AI tak pernah menjalankan perintah
  perusak — hanya `zhi` yang memvalidasi.
- CI: `zhi ai summarize --print | jsonlint` — exit 1 bila ada `error`
  (konsisten `functions.md` §7 "CI hook").

## 8. Arah v2

- **`--provider`/`--model`** — call LLM langsung dari `zhi ai ask`
  (Anthropic API), butuh `ANTHROPIC_API_KEY`; default tetap off (offline).
- **`--fix-apply`** — terapkan saran §5 untuk `warn` tertentu (auto-fix,
  konfirmasi dulu; `error` tetap manual) — mirip `--fix` di
  `ts-functions`.
- **Staleness detection** — hash context + invalidasi bila source berubah.
- **`zhi ai explain "<rule>"`** — jelaskan satu aturan audit + contoh
  (dari tabel §5 + doc).
- **Multi-repo context** — `--project <path>` untuk audit repo lain.

## 9. Definition of Done (verifikasi)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi ai context --folder src` menghasilkan `AiContextPayload` (struktur + audit + health + git) | `node dist/cli/index.js ai context --folder src` → payload JSON, exit 0/1 sesuai audit |
| 2 | `zhi ai context` (tanpa `--folder`) → exit 2 USAGE (konsisten Fix #23) | `node dist/cli/index.js ai context; echo $?` → 2 |
| 3 | `zhi ai summarize --folder src` merangkum error/warn + saran fix | output memuat `total` + `findings[]` + `suggestions[]` (lookup §5) |
| 4 | `zhi ai ask "..." --folder src` menghasilkan prompt + context (bukan jawaban) | output = prompt teks + `AiContextPayload`, tanpa LLM call |
| 5 | `--print` JSON 100% parseable; `--save` tulis `.output/ai_<sub>_<folder>.json` | `node dist/cli/index.js ai context --folder src --save` → file dibuat |
| 6 | Tidak ada dependensi LLM / API-key di v1 | `grep -i "anthropic\|openai\|fetch" src/functions/commands/ai.ts` ��� kosong |
| 7 | `tsc --noEmit` + `npm run build` hijau | build output |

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
  agen"): `zhi ai` adalah antarmuka *context* bagi agen; `vcs` adalah
  antarmuka *aksi*.
