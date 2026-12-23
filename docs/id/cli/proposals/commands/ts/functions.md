# `zhi ts-functions` — Function Quality Audit

> Status: **TERIMPLEMENTASI** — `zhi ts-functions` live sejak Fix #4;
> upgrade bentuk output per-file (`AuditFileReport[]`) live sejak Fix #6.
> §1a di-refresh 2026-12-21 menggunakan data `.output/ts-scan_src_functions.json`
> (output `zhi ts-scan --folder src/functions --save`, Fix #7 + Fix #9;
> update 2026-12-22: `--symbols` dihapus, detail symbol jadi default
> output `ts-scan`, nama file save basis detail = `scan-file`).
> `--folder` flag (auto-scan sebelum audit) didokumentasikan di §4a.
> Update 2026-12-22 (migrasi): dokumen pindah ke
> `docs/id/proposals/commands/ts/functions.md`; `ts-scan` kini memakai set
> extension hardcode `{ts,tsx,mts}` — flag `--ext` dihapus.
> Update 2026-12-22 (Fix #23): jalur lama `.output/ts-scan-paths.json`
> dihapus; `--folder` kini wajib (tanpa `--folder` → exit 2 USAGE);
> `ts-scan` kini hanya memakai `--folder` (flag lama dihapus).
> Update 2026-12-23: **`--file <path>` live** (docs/id/proposals/flags/file.md) —
> single-file audit target, eksklusif dengan `--folder`.
> Update 2026-12-23: **`--fix` flag live** (docs/id/proposals/flags/fix.md §2,
> §4b di dokumen ini) — menggantikan subcommand `zhi ai fix-ts-functions` yang
> sudah dihapus dari `zhi ai`. `--fix` menjalankan pipeline apply 2 tahap:
> (a) rewriter deterministik (`function-prefix` rename + `jsdoc-tags` JSDoc
> insert, tanpa LLM) untuk rule auto-able; (b) 1 call LLM per file untuk sisa
> temuan `warn` (skip bila `AI_API_KEY` absen). Output: `FixApplyReport`
> (`--print` teks / `--json` compact / `--save` `.output/`). Detail §4b.
> Dibuat: 2026-12-21.

## 1. Ringkasan

`zhi ts-functions` adalah subcommand **audit** yang memeriksa fungsi-fungsi
di `src/functions/` terhadap aturan konvensi agen yang terdefinisi di
`AGENTS.md`, dan melaporkan hasilnya sebagai daftar temuan ber-status.
Mirip `zhi doctor` tapi **fokusspecific**: `doctor` memeriksa *lingkungan*
(mesin, tooling, layout); `ts-functions` memeriksa *kode* (kepatuhan
konvensi `src/functions/`).

Command ini **hanya membaca/analyse** — tidak mengubah apa pun di `src/`,
tidak menjalankan build, tidak menulis file (kecuali `--save` yang
menulis ke `.output/`). Ia menjawab satu pertanyaan: **"apakah fungsi-fungsi
di `src/functions/` mematuhi aturan konvensi zhi-cli, dan kalau tidak,
mana yang melanggar?"**

Audit di v1 bersifat **static-analysis-lite**: pola regex terhadap isi file,
tanpa parsing AST penuh (AST adalah fitur v2, lihat §7).

**Jalur `--folder` (§4a, Fix #9; kini jalur tunggal sejak Fix #23).**
`ts-functions --folder <dir>` memanggil `scanFiles()` secara in-memory
— audit berjalan hanya bila scan sukses; tidak ada prasyarat file
`.output/`.

Jalur lama (tanpa `--folder`, membaca `.output/ts-scan-paths.json`)
**dihapus** sejak Fix #23 (2026-12-22). Tanpa flag `--folder`,
`zhi ts-functions` exit 2 (USAGE).

```
zhi ts-functions --folder src/functions
    → scanFiles({ ext: ["ts"], folder: "src/functions" }) in-memory
    → apply aturan §3 per function (scope-nya per function, bukan per file
      secara keseluruhan); aturan-file dikumpulkan ke `moduleDetails`
    → report: satu `AuditFileReport` per file (bukan per function —
      lihat §4 `--print` (JSON)): satu baris per function (bukan per file)
```

> **Catatan (Fix #7, update 2026-12-22).** Mode detail symbol
> (sebelumnya `--symbols`, kini default output `ts-scan`)
> menghasilkan `ScanFileJsonOutput`:
>
> ```
> zhi ts-scan --folder src/functions --save
>     → .output/ts-scan_src_functions.json
>       (objek ScanFileJsonOutput: envelope + files: ScannedFileSymbols[])
> ```
>
> `ScanFileJsonOutput` mencakup `startLine`/`endLine` per symbol,
> `isAsync`/`isArrow` untuk function, dan `inferredType` untuk constant —
> data yang `ts-functions` (grep-based, v1) hitung ulang secara
> independen. Target v2 (§7) adalah membuat `ts-functions` mengonsumsi
> `ScannedFileSymbols[]` langsung, menghapus duplikasi regex di dua command.
> Hingga saat itu, kedua jalur tetap berjalan paralel: `ts-scan`
> (I/O) → `ts-functions` (analisa).

**Jalur `--folder` (§4a, Fix #9; jalur tunggal sejak Fix #23).**
`ts-functions --folder <dir>` memanggil `scanFiles()` secara in-memory —
audit berjalan hanya bila scan sukses; tidak ada prasyarat file apa pun.
Flag `--folder` **wajib** sejak Fix #23 (tanpa flag → exit 2 USAGE).

**Granularitas: per-function, bukan per-file.** Unit audit adalah
function-nya, bukan file-nya. Setiap function yang terdeteksi (function
declaration `function nama(`, termasuk `export`/`async` dan function
non-exported) dicatat dengan nama + path file-nya, dan aturan §3
dievaluasi dalam scope function itu (baris dari deklarasi sampai akhir
blok). Konsekuensi:

- File dengan beberapa function → beberapa baris temuan (satu per
  function), masing-masing dengan status/rule-nya sendiri.
- Aturan berbasis file (mis. `file-kebab-case`, `import-extensions`)
  diterapkan **sekali per file** dan dilaporkan di `moduleDetails`
  (JSON) / di bagian kepala report file tersebut — agar tidak
  diduplikasi di tiap function.
- File **tanpa** function declaration (mis. hanya constant/interface/
  re-ekspor) → **tidak muncul sama sekali** di daftar temuan: tidak
  dilaporkan, tidak dihitung, tidak memengaruhi exit code. File seperti
  itu tidak relevan bagi *function quality audit*.

## 1a. Inventaris Fungsi di `src/functions/`

> **Sumber data (Fix #7, diupdate Fix #9):** §1a ini di-refresh 2026-12-21
> dari `.output/ts-scan_src_functions.json` (output
> `zhi ts-scan --folder src/functions --save`). Angka
> call-site dihitung via grep
> `src/**/*.ts` (mendekati target v2 di §7: `ts-functions` kelak
> mengonsumsi `ScannedFileSymbols[]` langsung, tanpa grep ulang).

Berikut daftar semua function yang di-export di `src/functions/`,
apakah function tersebut di-export atau tidak (semua function di folder
ini di-export eksplisit sesuai aturan §3 "Export eksplisit"), dan
berapa banyak kali function itu dipanggil di seluruh `src/`:

### Function yang di-export

| File | Function | Bentuk | Baris | Dipakai di (jumlah call-site) |
|---|---|---|---|---|
| `audit-rules.ts` | `extractFunctions` | `export function` | 175–192 | 1 — `audit-rules.ts` (internal: `auditFile`) |
| `audit-rules.ts` | `auditFile` | `export function` | 590–663 | 1 — `cli/commands/ts-functions.ts` |
| `doctor-checks.ts` | `runDoctorChecks` | `export function` | 471–511 | 1 — `cli/commands/doctor.ts` |
| `ensure-zhi-dir.ts` | `findProjectRoot` | `export function` | 13–25 | 4 — `ensure-zhi-dir.ts` (internal), `doctor-checks.ts`, `output-dir.ts`, `cli/commands/ts-scan.ts` (di-kurangi `audit-targets.ts`, dihapus Fix #23) |
| `ensure-zhi-dir.ts` | `ensureZhiDir` | `export function` | 28–36 | 1 — `log.ts` (internal) |
| `log.ts` | `logFilePath` | `export function` | 20–24 | 3 — `log.ts` (internal: `readLog`, `appendLog`, `clearLog`) |
| `log.ts` | `readLog` | `export function` | 31–67 | 3 — `log.ts` (internal: `appendLog`, `readLast`, `readSince`) |
| `log.ts` | `appendLog` | `export function` | 76–86 | 1 — `cli/index.ts` |
| `log.ts` | `readLast` | `export function` | 89–91 | 1 — `functions/commands/log.ts` (sejak Fix #19) |
| `log.ts` | `readSince` | `export function` | 94–100 | 1 — `functions/commands/log.ts` (sejak Fix #19) |
| `log.ts` | `clearLog` | `export function` | 103–109 | 1 — `functions/commands/log.ts` (sejak Fix #19) |
| `flags/save.ts` | `ensureOutputDir` | `export function` | 24–32 | 1 — `flags/save.ts` (internal: `saveJsonFile`) |
| `flags/save.ts` | `saveJsonFile` | `export function` | 43–53 | 4 — `functions/commands/{doctor,log,ts-scan,ts-functions}.ts` (sejak Fix #19; nama modul lama `output-dir.ts`/`scan-file`/`audit-functions` tak dipakai lagi) |
| `parse-flags.ts` | `parseFlags` | `export function` | 31–75 | 1 — `cli/index.ts` |
| `ts-scan.ts` | `scanFiles` | `export async function` | 48–170 | 2 — `functions/commands/ts-scan.ts` (dipanggil 2×: scan utama + re-scan tanpa limit; sejak Fix #19 modul di `functions/commands/`, bukan `cli/commands/`) |
| `ts-scan.ts` | `extractSymbols` | `export function` | 278–403 | 1 — `functions/commands/ts-scan.ts` (mode detail, default sejak 2026-12-22; Fix #7; sejak Fix #19 modul di `functions/commands/`) |

### Function yang tidak di-export (private / internal)

> Function di bawah ini **tidak** masuk laporan `ts-functions`
> (unit audit = function declaration, tapi v1 hanya mendeteksi
> `function nama(` — arrow constant dan helper private tidak
> diekstrak oleh `extractFunctions()` di `audit-rules.ts`). Daftar
> ini berasal dari `ts-scan` (mode detail, default sejak 2026-12-22;
> Fix #7) yang lebih luas.

| File | Function | Baris | Catatan |
|---|---|---|---|
| `audit-rules.ts` | `findLines` | 106–109 | helper pure |
| `audit-rules.ts` | `stripComments` | 121–142 | helper pure |
| `audit-rules.ts` | `isInsideStringLiteral` | 149–162 | helper pure |
| `audit-rules.ts` | `findFunctionEnd` | 199–215 | helper brace-walk |
| `audit-rules.ts` | `jsdocHitsFor` | 552–570 | helper JSDoc scan |
| `doctor-checks.ts` | `makeCheck` | 31–37 | helper |
| `doctor-checks.ts` | `fileExists` | 39–46 | fs read-only |
| `doctor-checks.ts` | `readJsonFile` | 48–63 | fs read-only |
| `doctor-checks.ts` | `nodeMajorVersion` | 66–69 | helper pure |
| `doctor-checks.ts` | `readInstalledVersion` | 72–81 | fs read-only |
| `doctor-checks.ts` | `readRequiredVersion` | 84–106 | fs read-only |
| `doctor-checks.ts` | `satisfiesRange` | 113–129 | helper pure |
| `doctor-checks.ts` | `checkNodeVersion` | 137–151 | check |
| `doctor-checks.ts` | `checkNodeEngines` | 153–193 | check |
| `doctor-checks.ts` | `checkNodeModules` | 199–224 | check |
| `doctor-checks.ts` | `checkTscAvailable` | 226–265 | check |
| `doctor-checks.ts` | `checkPackageJson` | 271–284 | check |
| `doctor-checks.ts` | `checkTypeModule` | 286–300 | check |
| `doctor-checks.ts` | `checkTsConfig` | 304–313 | check |
| `doctor-checks.ts` | `checkSrcCli` | 315–327 | check |
| `doctor-checks.ts` | `checkDist` | 329–342 | check |
| `doctor-checks.ts` | `checkDistShebang` | 344–368 | check |
| `doctor-checks.ts` | `checkTemplates` | 370–378 | check |
| `doctor-checks.ts` | `checkOutputDir` | 380–398 | check |
| `doctor-checks.ts` | `checkZhiDir` | 404–417 | check |
| `doctor-checks.ts` | `checkAgentsMd` | 419–431 | check |
| `doctor-checks.ts` | `checkGitignore` | 433–461 | check |
| `scan.ts` | `findBlockEnd` | 110–147 | helper brace-walk (Fix #7) |
| `scan.ts` | `findExpressionEnd` | 158–189 | helper semicolon-walk (Fix #7) |
| `scan.ts` | `extractSymbols`* | 203–324 | *exported, di atas sudah dihitung; tercantum di sini untuk kelengkapan range |

**Ringkasan (data Fix #7, 2026-12-21):**

> Data diverifikasi terhadap output `zhi ts-functions` (live, 2026-12-21):
> 46 function declaration di 8 file, semua status `warn` (jsdoc-tags),
> 0 error — konsisten dengan tabel di atas (46 = 17 exported + 29
> non-exported).

| Metrik | Nilai |
|---|---|
| Function declaration total di `src/functions/` | 46 |
| Export eksplisit | 17 |
| Non-exported (private/internal) | 29 |
| `async` function di `src/functions/` | `scanFiles` (1) |
| Arrow constant di `src/functions/` | 0 (semua berupa `function` declaration) |
| Total call-site exported di seluruh `src/` | 30 |
| Paling sering dipanggil | `findProjectRoot` (5×), `saveJsonFile` (4×) |
| Paling jarang dipanggil | 12 function (masing-masing 1×) |

> **Perubahan vs. tabel lama (pra-Fix #7):**
> - `extractFunctions`, `auditFile`, `resolveAuditTargets` (dihapus Fix #23),
>   `extractSymbols` sebelumnya **tidak** tercantum (tabel lama hanya 13
>   function; sekarang 17 exported + 29 non-exported = 46 total).
> - `findProjectRoot` naik dari 3× → **4×** (ditambah `cli/commands/ts-scan.ts`;
>   `audit-targets.ts` dihapus Fix #23 sehingga berkurang 1×).
> - `saveJsonFile` naik dari 3× → **4×** (ditambah
>   `cli/commands/ts-functions.ts`).
> - `scanFiles` naik dari 1× → **2×** (dipanggil dua kali di
>   `ts-scan.ts`: scan utama + re-scan tanpa limit untuk `truncated`).
> - `logFilePath` tetap 3× (internal `log.ts`), `readLog` tetap 3×
>   (internal: `appendLog`, `readLast`, `readSince`).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi ts-functions` mengubah state? | **Tidak** — pure read/analysis. Tidak menulis ke `src/`, tidak menjalankan build. (Sesuai pola `doctor`: meng-*amati*, bukan *berbuat*.) |
| 2 | Apakah `zhi ts-functions` tercatat di `.zhi/log.json`? | **Ya** — ia tetap sebuah `zhi <command>`, jadi auto-append log berlaku seperti command lain (mekanisme global zhi, bukan efek dari audit). |
| 3 | Output default? | **Teks** — satu baris per **function** (unit audit-nya per-function, bukan per-file — lihat §1), prefix status, siap di-grep (lihat §4). File tanpa function declaration tidak masuk daftar sama sekali. |
| 4 | Output `--print`? | **JSON** — envelope `TsFunctionsJsonOutput` (`root` + `summary: AuditSummary` + `reports: AuditFileReport[]`, lihat §4 `--print`), konsisten dengan pola `--print` per-subcommand di `docs/id/proposals/flags/print.md`. |
| 5 | `zhi ts-functions` dukung `--save`? | **Ya, v1** — hasil audit adalah *data* yang bermakna untuk disimpan (mirip `ts-scan` & `doctor`), mengikuti aturan `docs/id/proposals/flags/save.md` → `.output/ts-functions.json` (tanpa `--folder`) atau `.output/ts-functions_<folder_suffix>.json` (dengan `--folder`, aturan `save.md` §4a). |
| 6 | Exit code `zhi ts-functions`? | **0** bila *tidak ada* temuan `error`. **1 (FAIL)** bila ada minimal 1 temuan `error`. Temuan `warn`/`info`/`ok` saja → exit 0. `--print`/`--save` tidak mengubah exit code (aturan `--print` §2 #4 & `--save` §2 #5). |
| 7 | Apa yang diaudit? | Daftar aturan di §3 — dikelompokkan: konvensi modul, tipe, I/O, penamaan, konstanta. |
| 8 | Apakah ada flag `--fix`? | **Ya — live sejak 2026-12-23** (§4b). Pipeline apply 2 tahap: (a) rewriter deterministik (`function-prefix` rename + `jsdoc-tags` JSDoc insert) untuk rule auto-able, tanpa LLM; (b) 1 call LLM per file untuk sisa temuan `warn` tanpa rewriter (skip bila `AI_API_KEY` absen — konsisten kebijakan `llm-echo` di `zhi ai test`). `error` tetap di-skip (manual review). Output: `FixApplyReport`. Hanya `warn`/`info` yang di-apply; `error` tak pernah di-rewrite otomatis. |
| 9 | Data dari mana? | Jalur tunggal (Fix #23): `--folder <dir>` — `scanFiles({ folder: <dir> })` dipanggil in-memory sebelum audit; tidak ada prasyarat file. Tanpa `--folder` → exit 2 (USAGE). **Target v2 (§7):** `ts-scan --folder src/functions --save` (mode detail) menghasilkan `.output/ts-scan_src_functions.json` berisi `ScanFileJsonOutput` — `ts-functions` kelak mengonsumsi file ini sebagai sumber data utama, sehingga tidak perlu grep ulang call-site. |
| 9a | `--folder <dir>` | **Wajib** sejak Fix #23 (tanpa flag → exit 2 USAGE). Jalankan `scanFiles({ folder: <dir> })` secara internal sebelum audit (lihat §4a). Default `dir` = `src` bila flag diberikan tanpa nilai. Path hasil scan (bersubsidi) langsung digunakan sebagai target audit — tidak perlu `--save` ke `.output/` dulu. Exit code mengikuti audit. |
| 9b | `--file <path>` | Single-file audit target (docs/id/proposals/flags/file.md). Jalankan `fs.statSync` + `fs.readFileSync` langsung (tanpa `scanFiles`), menghasilkan 0 atau 1 report. Mutually exclusive dengan `--folder` (keduanya → USAGE 2). File tidak ada / bukan file / di luar project root → ENV_GUARD 3. `--save` + `--file` → `.output/ts-functions_<basename>.json`. |
| 10 | File mana yang **tidak** diaudit? | `src/functions/flags/save.ts` & `src/functions/commands/log.ts` (yang memang mengandung I/O fs write) — aturan "no I/O" di `src/functions/` mengasumsikan fungsi *pure*; I/O fs write di `log.ts` & `output-dir.ts` adalah pengecualian yang sudah didokumentasikan di `doctor.md` §5 catatan. |

## 3. Daftar Aturan (Rules)

Setiap aturan mengembalikan salah satu status:

- ✅ `ok` — aturan dipatuhi
- ⚠️ `warn` — tidak ideal, tapi tidak melanggar hard rule
- ❌ `error` — melanggar aturan `AGENTS.md` secara eksplisit (menyebabkan exit 1)
- ℹ️ `info` — observasi, bukan pelanggaran (tidak memengaruhi exit code)

| Kelompok | Aturan | Kondisi `error` | Kondisi `warn` |
|---|---|---|---|
| **Konvensi modul** | Import ESM dengan extension `.js` | import tanpa `.js` (mis. `import { x } from "./y"` — `y` bukan `.js`) | — |
| | ESM-only (tidak ada `require`/`module.exports`) | `require(` atau `module.exports` terdeteksi | — |
| **Tipe** | Zero `any` | `: any` atau `as any` terdeteksi di tubuh fungsi | `as unknown as T` (pattern yang sah, tapi perlu perhatian) |
| | Zero `@ts-ignore` | `@ts-ignore` terdeteksi. `@ts-expect-error` di-skip (tidak dihitung pelanggaran). | — |
| **I/O** | No I/O di luar `src/functions/` | `fs.writeFile`, `fs.appendFile`, `fs.mkdir`, `process.exit` terdeteksi di file yang **bukan** `log.ts`/`output-dir.ts` | — |
| | I/O read-only terbatas | — | `fs.readFileSync`, `fs.statSync`, `fs.readdirSync` di file di luar `log.ts`/`output-dir.ts` (sesuai pola `scan.ts` & `doctor-checks.ts`) |
| **Konstanta** | Tidak hardcode nilai yang sudah ada di `src/constants/` | — | Deteksi string literal yang cocok dengan nama konstanta di `src/constants/` (mis. `"OK"`, `"FAIL"`, `"USAGE"`, `"ENV_GUARD"` di luar `exit-codes.ts`) |
| **Penamaan** | Nama file kebab-case | Nama file mengandung `_` atau huruf besar (mis. `myFunction.ts` alih-alih `my-function.ts`) | — |
| | Nama fungsi `camelCase`, diawali huruf kecil | Nama function declaration tidak mengikuti `camelCase` | — |
| | Export eksplisit | Default export terdeteksi | — |
| | **Awalan nama function per folder** (lihat §3a) | Function di `src/cli/` tanpa awalan `cli` (mis. `main` alih-alih `cliMain`); function di `src/functions/commands/<base>.ts` tanpa awalan `<base>` (mis. `parseCreateCommandArgs` alih-alih `createCommandParseArgs` di `create-command.ts`) | — |
| | **Function tak boleh di folder `{constants,types}`** (lihat §3b) | — (tidak ada kondisi `error`) | Function declaration / arrow constant di `src/constants/**` atau `src/types/**` → `warn`: pindahkan ke `src/functions/` (§3b) |
| **Dokumentasi** | JSDoc di setiap function exported | Function exported tanpa komentar JSDoc (`/** */`) di atasnya | — |
| | Keterangan `@param`/`@returns` | Function dengan `@param`/`@returns` yang tidak lengkap (ada param tapi tidak ada `@param`, dll.) | — |
| **State** | No mutable module-level state | `let` di top-level module (di luar function) yang di-assign ulang (bukan `const` + frozen) | `var` di mana pun |

Aturan bersifat **aditif & tahan-gagal**: satu aturan yang gagal di satu
file **tidak** menghentikan aturan lain — semua dijalankan, lalu
diringkas. Aturan yang tak bisa dievaluasi (mis. file kosong) ditandai
`info`/`skip`, bukan `error`.

### 3a. Aturan Awalan Nama Function per Folder

Nama function tidak cukup `camelCase` — ia wajib diawali *prefix* yang
mengikuti letak foldernya, agar pembaca cepat tahu di scope mana sebuah
function hidup. Diterapkan oleh rule `function-prefix` (per-function,
§3, slug `function-prefix`):

| Folder | Awalan wajib | Contoh (salah → benar) |
|---|---|---|
| `src/cli/**` | `cli` | `main` → `cliMain`; `printHelp` → `cliPrintHelp` |
| `src/functions/commands/<base>.ts` | camelCase dari base file (tanpa `-`, tanpa ekstensi), mis. `create-command.ts` → `createCommand` | `parseCreateCommandArgs` → `createCommandParseArgs` |
| `src/functions/shared/**` | bebas | — |
| `src/functions/flags/**` | nama flag (base file tanpa `.ts`), mis. `save.ts` → `save` | `saveJsonFile` (sudah benar) |

Kriteria function yang diperiksa (semua, bukan hanya exported — agar
helper private juga konsisten):

- diawali prefix di atas (case-sensitive, camelCase), atau
- bernama `handle<Command>` yang terdaftar di
  `COMMAND_HANDLER_EXPORTS` (`constants/shared/commands.ts`) —
  pola handler dispatch `cli/index.ts`, eks. `handleCreateCommand` di
  `create-command.ts`.

Status pelanggaran: **`warn`** (konvensi penamaan, bukan aturan
`AGENTS.md` hard-rule — sesuai tabel §3 rule ini menempati kolom
`warn`, tidak memengaruhi exit code). Implementasi di
`src/functions/shared/audit-rules.ts` (rule `function-prefix`):
- prefix dihitung dari path relatif: folder `commands/` → camelCase
  base file; folder `flags/` → base file; folder `src/cli/**` → `cli`.
- file di luar ketiga folder itu (mis. `src/functions/doctor-checks.ts`
  atau `src/functions/shared/**`) → tidak dievaluasi (rule tak
  berkeputusan, bukan skip-file).

### 3b. Aturan Kategori: Function di `{constants,types}` → Pindahkan ke `functions/`

`src/constants/` dan `src/types/` **bukan** tempat function — aturan
kategori `docs/id/proposals/src-structure.md` §1 (satu fungsi per kategori):

| Folder | Boleh berisi | **Tidak boleh** |
|---|---|---|
| `src/constants/**` | konstanta & variable (`const`, `as const` object) | `function` / arrow function |
| `src/types/**` | `type` & `interface` (type-only, tanpa runtime code) | `function` / arrow function / `const` runtime |
| `src/functions/**` | `function` & arrow function (eksekusi/logika) | — |

**Jika `ts-functions --folder <dir>` menemukan function (declaration atau
arrow constant) di file `src/constants/**` atau `src/types/**`:**

> ⚠️ **PERINGATAN** — function di folder `{constants,types}` harus
> **dipindahkan ke `src/functions/`**:
> - function milik command `<name>` → `src/functions/commands/<name>.ts`
> - function milik flag `<flag>` → `src/functions/flags/<flag>.ts`
> - function yang dipakai ≥2 command/flag → `src/functions/shared/<base>.ts`
>
> `constants/` hanya untuk konstanta & variable; `types/` hanya untuk
> `type` & `interface` (type-only). Lihat `docs/id/proposals/src-structure.md` §1
> butir 1 & 5.

Detail rule (v1, regex):

| Aspek | Nilai |
|---|---|
| Slug | `fn-in-const-types` |
| Scope | per-function (unit audit = function declaration / arrow constant) |
| Path yang diperiksa | `src/constants/**`, `src/types/**` (rekursif, termasuk `commands/`, `flags/`, `shared/`) |
| Kondisi `warn` | `extractFunctions()` menemukan function di file tersebut |
| Kondisi `error` | — (tidak ada; aturan kategori = konvensi, bukan hard rule `AGENTS.md`) |
| Pesan | `function "<name>" di <rel> — folder {constants,types} bukan tempat function; pindahkan ke src/functions/` |
| Saran tujuan | command `<name>` → `src/functions/commands/<name>.ts`; flag `<flag>` → `src/functions/flags/<flag>.ts`; lainnya → `src/functions/shared/<base>.ts` |

Konsekuensi & cakupan:

- **Exit code tidak berubah** — temuan `warn` saja tidak membuat exit 1
  (§2 #6); hanya `error` yang menyebabkan exit 1.
- Aturan ini **hanya muncul bila `--folder` mencakup `src/constants/` atau
  `src/types/`** — mis. `zhi ts-functions --folder` (default `src`) atau
  `zhi ts-functions --folder src/constants`. Dengan
  `--folder src/functions` (scope default di §4a), folder tersebut tidak
  di-scan sehingga aturan ini tidak dievaluasi (bukan "ok", tapi tak ada
  file yang diaudit).
- File `constants/`/`types/` **tanpa** function → tetap tidak muncul sama
  sekali (§1: file tanpa function declaration dikeluarkan dari report).
- Daftar file di §1a ("Function yang di-export" / "tidak di-export") saat
  ini hanya menginventaris `src/functions/`; bila `--folder src` dipakai,
  function yang salah kategori di `src/constants/` atau `src/types/` ikut
  tampil di report dengan slug `fn-in-const-types`.
- Aturan ini juga relevan untuk hasil scaffold `zhi create-command` /
  `zhi create-flag` (lihat `docs/id/proposals/commands/create/command.md` §3.1a) —
  placeholder `constants/`/`types/` dibuat dengan `export {};` (tanpa
  function), tapi function bisa saja ditambahkan manual saat implementasi.

### Aturan yang **tidak** diterapkan di v1

- `src/functions/flags/save.ts` & `src/functions/commands/log.ts` — pengecualian
  I/O write (sudah didokumentasikan di `doctor.md` §5).
- Parsing AST (v2, lihat §7).
- Deteksi siklus import antar file `src/functions/` (v2).

## 4. Bentuk Output

### Prasyarat: flag `--folder` wajib (Fix #23)

Jalur lama (membaca `.output/ts-scan-paths.json`) **dihapus** sejak
Fix #23. `ts-functions` kini **hanya** menerima input via `--folder`
(auto-scan in-memory). Tanpa flag `--folder`:

```
[zhi ts-functions] --folder is required.
  Run: zhi ts-functions --folder src/functions
  or:   zhi ts-functions --folder   (default: src)
```
Exit code: **2** (USAGE).

Jalur `--folder` (§4a) kini menjadi **satu-satunya** jalur data.
Detail lengkap di §4a.

### Default (teks)

Satu baris per **function** (unit audit, lihat §1), format:

```
  [ok]    src/functions/commands/doctor.ts · runDoctorChecks
          import-extensions, no-any, no-ts-ignore, jsdoc
  [warn]  src/functions/commands/ts-scan.ts · scanFiles
          fs-read-only (readFileSync, statSync)
  [error] src/functions/bad-module.ts · doThing
          any-type: "x: any" at line 42
----------------------------------------
  12 ok · 3 warn · 1 error · 2 info
zhi ts-functions: 1 violation found in 8 functions across 5 files.
```

- Prefix bracket 4 kolom rata (`[ok]`, `[warn]`, `[error]`, `[info]`) —
  siap di-grep dengan `^\s*\[error\]` untuk pelanggaran.
- Baris pertama per temuan = `path relatif file · nama function`
  (dipisah `·`). Baris kedua = daftar aturan yang dipicu
  (comma-separated, stable order). Di format teks, `AuditDetail.message`
  yang human-readable dipakai bila ada detail spesifik-baris.
- File **tanpa function declaration tidak muncul** di daftar (lihat §1) —
  konklusinya menghitung function, bukan file.
- Baris ringkasan + konklusi di akhir.
- **stdout** hanya berisi daftar temuan (bersih); pesan konklusi juga ke
  stdout, stderr untuk error fatal bila tak bisa mulai sama sekali.

### Dukungan flag `--print` & `--save`

| Flag | Berfungsi di `zhi ts-functions`? | Efek |
|---|---|---|
| `--print` | Ya | stdout diganti envelope JSON `TsFunctionsJsonOutput` (`root` + `summary` + `reports: AuditFileReport[]`, lihat §4 `--print`) |
| `--save` | Ya | hasil JSON (identik `--print`) ditulis ke `.output/ts-functions.json` (tanpa `--folder`) atau `.output/ts-functions_<suffix>.json` (dengan `--folder`, aturan `save.md` §4a), overwrite |
| `--folder <dir>` | **Ya, wajib** | auto-scan subtree `dir` sebelum audit (§4a, Fix #9); default `src` bila tanpa nilai; tanpa `--folder` → exit 2 USAGE (Fix #23) |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §3 dan
`save.md` §3, ketiga flag di-parse oleh parser lokal `zhi ts-functions`
(`parseAuditFunctionsArgs`), **bukan** oleh `parse-flags.ts` global.
Konsekuensi: `zhi --print ts-functions` / `zhi --save ts-functions`
(flag di depan subcommand) → exit 2 (USAGE), flag tidak dikenal di level
global — perilaku yang sama seperti `--print` sejak Fix #1.

**Matriks kombinasi.**

| Kombinasi | stdout | File `.output/` | stderr | exit |
|---|---|---|---|---|
| (tanpa `--folder`) | — | — | `--folder is required` (pesan ke stderr) | 2 (USAGE) |
| `--print` | JSON | — | — | 0 / 1* |
| `--save` | daftar temuan teks | `.output/ts-functions.json` | `[zhi ts-functions] saved .output/ts-functions.json (N findings)` | 0 / 1* |
| `--folder src/functions --save` | daftar temuan teks | `.output/ts-functions_src_functions.json` | `[zhi ts-functions] saved .output/ts-functions_src_functions.json (N findings)` | 0 / 1* |
| `--print --save` | JSON (≡ isi file) | ditulis | pesan saved | 0 / 1* |

\* Exit code ditentukan hasil temuan (§2 keputusan #6: ada `error` → 1,
`warn`/`info`/`ok` → 0) dan **tidak dipengaruhi** oleh flag (aturan global
`--print` §2 #4, `--save` §2 #5).

**Aturan channel** (mengikuti `print.md` §4 & `save.md` §4):

- Saat `--print`, stdout 100% `JSON.parse()`-able — tidak ada prefix
  `[zhi ts-functions]` atau baris lain yang tercampur.
- Saat default (teks), pesan sukses `--save` tetap ke **stderr**; stdout
  hanya berisi baris-per-temuan + ringkasan.
- Kegagalan `--save` (error filesystem, tak ada project root) → exit 1
  (FAIL), pesan ke stderr; daftar temuan tetap dicetak sesuai flag yang ada.

**Flag tak dikenal.** Flag di luar `--print`/`--save`/`--folder`
(mis. `--json`, `--fix`, `--ast`) masuk `unknown` → exit 2 (USAGE),
dengan pesan:

```
[zhi ts-functions] Unknown option(s): <…>
  Usage: zhi ts-functions [--print] [--save] [--folder <dir>]
```

### `--print` (JSON)

Envelope **`TsFunctionsJsonOutput`** (bukan lagi array polos):
`root` (folder target scan) + `summary` (hitungan status untuk CI/AI)
+ `reports` (`AuditFileReport[]`, satu per file yang punya minimal 1
function declaration — file tanpa function tidak dimasukkan, lihat §1).
Bentuknya:

```jsonc
{
  "root": "src/functions",
  "summary": { "files": 2, "functions": 2, "ok": 0, "warn": 1, "error": 1, "info": 0 },
  "reports": [
    {
      "file": "src/functions/commands/ts-scan.ts",
      "status": "warn",                       // worst status di seluruh report ini
      "moduleDetails": [                      // aturan berbasis FILE (§3: konvensi
        { "rule": "fs-read-only",             //   modul & konstanta). Di-omit bila kosong
          "status": "warn",                   //   — lihat aturan "hemat JSON" di bawah
          "line": 35,
          "message": "fs.readdirSync(path.join(root, current))" }
      ],
      "functions": [
        {
          "name": "scanFiles",                // nama function
          "startLine": 22,                    // baris deklarasi function (1-based)
          "endLine": 77,                      // baris akhir blok function (1-based)
          "exported": true,                   // opsional — hanya ditulis bila true
          "isAsync": true,                    // opsional — hanya ditulis bila true
          "status": "warn",                   // worst status aturan berbasis FUNCTION
          "details": [                        // di-omit bila status === "ok"
            { "rule": "jsdoc-tags", "status": "warn", "line": 22,
              "message": "scanFiles: missing @param, missing @returns" }
          ]
        }
      ]
    },
    {
      "file": "src/functions/bad-module.ts",
      "status": "error",
      "functions": [
        {
          "name": "doThing",
          "startLine": 7,
          "endLine": 42,
          "isArrow": true,                    // opsional — arrow function constant
          "status": "error",
          "details": [
            { "rule": "no-any", "status": "error", "line": 42, "message": "x: any" }
          ]
        }
      ]
    }
  ]
}
```

### `--print` (P1 text) — output LLM

Sejak Fix #35, `--print` menghasilkan **teks P1** (bukan JSON — JSON via
`--json`). Perbaikan format (Fix #36): header legenda + pemisah kolom tegas,
nomor baris `startLine-endLine`, dan status per-rule.

```
# format: SEVERITY | FILE | LINE | FN_NAME | RULES
# RULES format: rule:status[,rule2:status2,...]  (status per rule, not just overall)
# SEVERITY = worst status across all rules in the function
# LINE = startLine-endLine (from ts-scan; absolute 1-based line numbers)
------|--------------------------------------|--------|--------------------------|----------------------------------------
severity|file                                  |lines   |function                  |rules
------|--------------------------------------|--------|--------------------------|----------------------------------------

error |src/functions/commands/ai.ts          |58-108  |parseAiArgs               |function-prefix:warn,jsdoc:error,jsdoc-tags:warn,hardcoded-constants:warn
warn  |src/functions/commands/ai.ts          |117-121 |readGitStatus             |fs-read-only:warn,function-prefix:warn,jsdoc-tags:warn
```

Kolom: `SEVERITY` (status terburuk function) · `FILE` (path relatif) ·
`LINE` (`startLine-endLine`) · `FN_NAME` · `RULES` (satu `rule:status` per
aturan yang terpicu, dipisah `,`). `moduleDetails` level-file tampil di
function **pertama** tiap file saja.

**Tipe TypeScript** (`src/types/commands/ts-functions.ts`):

```ts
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
  readonly save: boolean;
  readonly folder: string | undefined;
  readonly unknown: readonly string[];
}
```

**Aturan "hemat JSON" (semua properti opsional di-*omit*, bukan `null`/`[]`):**

- `AuditFunctionFinding.exported` / `isAsync` / `isArrow` — hanya ditulis
  bila bernilai `true` (literal `true`, bukan boolean penuh).
- `AuditFunctionFinding.details` — di-omit bila `status === "ok"`
  (tidak ada temuan); berisi array bila ada temuan.
- `AuditFileReport.moduleDetails` — di-omit bila kosong.
- `AuditDetail.status` — selalu ada per temuan (severity spesifik temuan,
  terpisah dari `status` gabungan di report/function).
- Semua field `readonly`; `exactOptionalPropertyTypes: true` dipatuhi
  (tidak ada `undefined` literal).

| Field | Tipe | Keterangan |
|---|---|---|
| `root` | `string` | Folder target scan (`--folder`, mis. `"src"` / `"src/functions"`) |
| `summary` | `AuditSummary` | `files`, `functions`, `ok`, `warn`, `error`, `info` — hitungan cepat untuk CI/AI tanpa iterasi `reports` |
| `reports` | `AuditFileReport[]` | Laporan per file; file tanpa function declaration tidak dimasukkan |
| `AuditFileReport.file` | `string` | Path relatif POSIX terhadap project root |
| `AuditFileReport.status` | `AuditStatus` | Status terburuk dari `moduleDetails` dan `functions` |
| `AuditFileReport.moduleDetails` | `AuditDetail[]` (opsional) | Temuan aturan level-file; **di-omit bila kosong** |
| `AuditFileReport.functions` | `AuditFunctionFinding[]` | Temuan per function declaration / arrow function |
| — `name` | `string` | Nama function (bukan lagi `func`) |
| — `startLine` | `number` | Baris deklarasi (1-based, dari `ts-scan`) |
| — `endLine` | `number` | Baris akhir blok (1-based, dari `ts-scan`) |
| — `exported` / `isAsync` / `isArrow` | `true` (opsional) | Hanya ditulis bila `true` (hemat JSON) |
| — `status` | `AuditStatus` | Status terburuk dari `details` |
| — `details` | `AuditDetail[]` (opsional) | **Di-omit bila `status === "ok"`** |
| `AuditDetail.rule` | `string` | Slug aturan |
| `AuditDetail.status` | `AuditStatus` | Severity spesifik temuan ini (bukan status gabungan) |
| `AuditDetail.line` | `number` | Baris absolut 1-based; `0` = tidak spesifik-baris |
| `AuditDetail.message` | `string` | Pesan singkat & actionable (mis. `"scanFiles: missing @param, missing @returns"`) |

**Pemisahan scope aturan** (§1, §5): aturan berbasis **file**
(konvensi modul & konstanta — `import-extensions`, `esm-only`,
`hardcoded-constants`) masuk `moduleDetails`, dilaporkan **sekali**
per file (bukan per function). Aturan berbasis **function** (tipe,
I/O, penamaan, dokumentasi, state) masuk `details` di entri
`functions[]` yang sesuai. Konsekuensinya tak ada lagi aturan-file
yang "ditempelkan ke function pertama" — ia punya wadah sendiri
(`moduleDetails`).

JSON dicetak `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`).

### `--save`

Menulis isi JSON yang sama (`TsFunctionsJsonOutput`) ke
`.output/ts-functions.json` (nama tetap, overwrite; aturan `save.md` §4),
pesan sukses ke stderr.

**Dengan `--folder`** (aturan `save.md` §4a): nama file di-*suffix*
berdasarkan nilai `--folder` — `--folder src/functions --save` →
`.output/ts-functions_src_functions.json`. File tanpa `--folder` tetap
`.output/ts-functions.json` (tidak berubah).

## 4a. Flag `--folder` — Auto-Scan Sebelum Audit (Fix #9)

> Status: **TERIMPLEMENTASI** (Fix #9, 2026-12-22).
> `--folder` di sini mengacu pada `docs/id/proposals/flags/folder.md` (Fix #8):
> flag value-taking, default `src`, scan dibatasi ke subtree folder,
> path hasil relatif terhadap project root.

### Masalah yang Diatasi

Sebelum Fix #23, `ts-functions` punya dua jalur: jalur lama
(membaca `.output/ts-scan-paths.json`, membutuhkan dua perintah
terpisah) dan jalur `--folder` (auto-scan in-memory, satu perintah).
Sejak Fix #23, jalur lama dihapus; `--folder` menjadi jalur tunggal
dan wajib.

```
zhi ts-functions --folder src/functions
```

`ts-functions` memanggil `scanFiles({ ext: ["ts"], folder: "src/functions" })`
secara internal, menerima hasil langsung (in-memory), **tanpa** membaca
atau menulis file `.output/` apa pun. Audit berjalan hanya setelah scan
berhasil menghasilkan daftar file; bila scan gagal (folder tidak ada,
bukan directory), audit tidak dijalankan sama sekali.

### Alur

```
zhi ts-functions --folder src/functions
    │
    ├─ 1. scanFiles({ ext: ["ts"], folder: "src/functions" })
    │       → hasil: ["src/functions/shared/audit-rules.ts",
    │                 "src/functions/shared/audit-targets.ts", ...]
    │       (path bersubsidi, relatif terhadap project root)
    │
    │   bila scan melempar error (folder tidak ada, bukan directory,
    │   project root tak ditemukan) → exit 3 (ENV_GUARD), audit tidak jalan
    │
    └─ 2. apply aturan §3 per function, report sesuai §4
```

### Aturan `--folder` di `ts-functions`

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | `--folder` tanpa nilai | Default `src` — scan subtree `src/` secara utuh (bukan hanya `src/functions/`). File di luar `src/functions/` ikut diaudit bila cocok dengan aturan §3 (perhatikan: aturan I/O write di `log.ts`/`output-dir.ts` tetap pengecualian sesuai §10). |
| 2 | `--folder src/functions` | Scan dibatasi ke subtree `src/functions/` — scope audit hanya folder itu. |
| 3 | `--folder` di `ts-scan` | Tidak relevan di `ts-functions` — `ts-functions` tidak memiliki flag tambahan selain `--folder` (flag lama `ts-scan` telah dihapus Fix #23; `ts-scan` kini hanya memakai `--folder`). |
| 4 | Exit code bila scan gagal (folder tidak ada) | `ENV_GUARD` (3) — audit tidak dijalankan, pesan ke stderr. |
| 5 | Exit code bila scan sukses | Mengikuti aturan §2 #6: `0` bila 0 `error`, `1` bila ada `error`. |
| 6 | `--folder` + `--print` / `--save` | Boleh digabung. `--print`/`--save` tetap mengontrol output audit (bukan output scan). Scan internal tidak menghasilkan file `.output/ts-scan*.json`. **Dengan `--save`:** nama file di-suffix berdasarkan `--folder` — `--folder src/functions --save` → `.output/ts-functions_src_functions.json` (aturan `save.md` §4a). |

## 4b. Flag `--fix` — Apply Audit Fixes to Real Code (Live 2026-12-23)

> Status: **TERIMPLEMENTASI** (2026-12-23) — `handleTsFunctionsFix()` di
> `src/functions/commands/ts-functions.ts` + tipe `FixPlan`/`FixApplyReport`
> di `src/types/commands/ts-functions.ts` + tabel `FIX_PLAN_RULE_ADVICE`
> di `src/constants/commands/ts-functions.ts`.
>
> **Latar belakang:** Subcommand `zhi ai fix-ts-functions` (Fix #37/#38,
> 2026-12-23) yang mengimplementasi pipeline apply ini sudah **dihapus**
> (dome `zhi-ai`, `docs/id/ai/proposals/commands/test.md`; subcommand `zhi-cli ai fix-ts-functions` lama dihapus 2026-12-23 — lihat riwayat `docs/id/cli/proposals/commands/ai.md` sebelum dipecah). Flag
> `--fix` di `zhi ts-functions` menggantikan subcommand tersebut secara
> penuh — sama input, sama pipeline, sama output.

### 4b.1. Sumber Data (Input)

`--fix` **tidak** mengonsumsi file `.output/` yang di-generate oleh
`ts-functions --save`. Pipeline-nya:

1. Jalankan audit biasa (`--folder` / `--file`) → hasil `TsFunctionsJsonOutput`.
2. Baca `reports[]` dari hasil audit tersebut (in-memory, bukan dari file).
3. Pipeline apply 2 tahap dijalankan langsung dari `reports[]` — tidak
   perlu generate file input dulu.

> **Perubahan vs. `zhi ai fix-ts-functions` (lama):** Subcommand lama
> memerlukan `.output/ts-functions_*.txt` / `.json` di-generate dulu
> (via `ts-functions --print --save` / `--json --save`). Flag `--fix`
> tidak butuh langkah terpisah — audit + apply jalan dalam satu perintah.

```bash
# Lama (subcommand `zhi ai fix-ts-functions` — sudah dihapus):
zhi ts-functions --file src/cli/index.ts --json --save   # step 1: generate .json
zhi ai fix-ts-functions --file src/cli/index.ts            # step 2: apply from .json

# Baru (flag `--fix`):
zhi ts-functions --file src/cli/index.ts --fix             # satu perintah
```

### 4b.2. Pipeline Apply (2 Tahap)

| Tahap | Rule yang ditangani | LLM? | Keterangan |
|---|---|---|---|
| **(a) Deterministik** | `function-prefix`, `jsdoc-tags` | Tidak | Rewriter: rename deklarasi + semua call-site via `\b…\b` (regex); insert `@param`/`@returns` TODO ke JSDoc (buat blok baru bila tak ada). |
| **(b) LLM** | Semua `warn` yang **tak** punya rewriter | Ya (1 call per file) | Prompt = temuan audit + source file; respons = source terbaru. **Skip** (bukan fail) bila `AI_API_KEY` absen / config `ai` tak lengkap. |
| **(skip)** | Semua `error` | — | Tidak di-rewrite; muncul di report `status: "skipped"`, alasan = "manual review required". |

Hanya file yang isinya benar-benar berubah yang di-`writeFileSync`
(idempotent: re-run tanpa perubahan tak menulis ulang).

### 4b.3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--fix` eksklusif dengan `--file`/`--folder`? | **Tidak** — `--fix` digabung dengan `--file` atau `--folder` untuk menentukan cakupan audit. `--fix --file <path>` atau `--fix --folder <dir>` (default `src`). |
| 2 | Output apply disimpan di mana? | `.output/ts-functions-fix_<suffix>.{json,txt}` — suffix = `--file` basename tanpa ekstensi (`ts-functions-fix_index.json`) atau `--folder` nilai efektif dengan `/`→`_` (`ts-functions-fix_src_cli.json`), konsisten pola naming `save.md` §4a. Ekstensi ikut format flag (Fix #35): `--json` → `.json`; `--print` / tanpa format flag → `.txt`. **Ditulis walau 0 temuan** (fix plan kosong valid; exit `OK`). |
| 3 | Isi file (shape)? | Envelope `FixApplyReport` — lihat §4b.4. |
| 4 | `--print`? | Ya — **print saja** report apply (`FixApplyReport` teks P1: `[ok]`/`[--]` per rule + daftar perubahan source, §4b.5), **tanpa** menulis file `.output/`. Konsisten `print.md`. |
| 5 | `--json`? | Ya — stdout = JSON compact `FixApplyReport` (bukan teks P1); `--json` menang bila digabung `--print --json` (kontrak Fix #35). |
| 6 | `--save`? | Ya — simpan report di `.output/ts-functions-fix_<suffix>.{txt,json}` (ekstensi ikut format flag, Fix #35). Pesan `[zhi ts-functions --fix] saved <path>` ke stderr. Tanpa `--save` report **tidak** disimpan — update source tetap terjadi. |
| 7 | Exit code? | `OK` (0) — update source berhasil (termasuk 0 temuan / semua skip). `USAGE` (2) — flag cakupan tak valid. `FAIL` (1) — gagal menulis source / report. |
| 8 | Tercatat di log? | Ya — auto-append `.zhi/log.json` (mekanisme global). |
| 9 | Apakah `--fix` bisa digabung `--print`/`--json`/`--save`? | Ya — independen: `--fix` mengupdate source; `--print`/`--json` mengontrol stdout format; `--save` menulis `.output/`. `zhi ts-functions --fix --save` = apply lalu simpan report. |

### 4b.4. Shape `FixApplyReport`

```ts
/** Hasil apply satu rule pada satu function (§4b). */
export interface FixApplyResult {
  readonly file: string;             // path relatif project root (target edit)
  readonly function: string;         // nama function (unit audit)
  readonly rule: string;             // slug rule yang di-apply
  readonly ruleStatus: "warn" | "error" | "info";
  readonly status: "applied" | "skipped";
  /** applied: perubahan yang dilakukan; skipped: alasan. */
  readonly note: string;
}

/** Output `zhi ts-functions --fix` — stdout `--print`/`--json`, file `--save`. */
export interface FixApplyReport {
  readonly command: "ts-functions --fix";
  readonly generatedAt: string;      // ISO 8601
  readonly root: string;             // --file / --folder value
  readonly applied: number;
  readonly skipped: number;
  readonly edits: readonly FixApplyResult[];
  /** Satu line per file yang benar-benar berubah di source. */
  readonly changes: readonly string[];
}
```

### 4b.5. Teks Stdout `--print` (Task AI) & `--save`

`--print` mencetak **saja** report apply teks P1 (tanpa menulis file
`.output/`):

```
[zhi ts-functions --fix] apply report — 10 applied, 0 skipped
[ok] src/cli/index.ts · resolveHandler · function-prefix — renamed resolveHandler → cliResolveHandler (declaration + call sites)
[ok] src/cli/index.ts · resolveHandler · jsdoc-tags — JSDoc @returns line inserted (TODO marker — LLM pass refines)
[ok] src/cli/index.ts · main · function-prefix — renamed main → cliMain (declaration + call sites)
...
   • src/cli/index.ts updated (8093 → 8725 chars)
```

**Semantik flag (ringkas):**

| Flag | Stdout | `.output/` | Source diupdate? |
|---|---|---|---|
| (tanpa format flag) | — (diam) | — | **ya** |
| `--print` | teks P1 report apply | — | **ya** |
| `--json` | JSON compact `FixApplyReport` | — | **ya** |
| `--save` | — | `.output/ts-functions-fix_<suffix>.txt` (teks P1) | **ya** |
| `--print --save` | teks P1 | `.output/ts-functions-fix_<suffix>.txt` | **ya** |
| `--json --save` | JSON compact | `.output/ts-functions-fix_<suffix>.json` | **ya** |
| `--print --json` | JSON compact (`--json` menang) | — | **ya** |

**Bentuk penggunaan:**

```bash
zhi ts-functions --fix                                # default folder: src; update source; diam
zhi ts-functions --fix --file src/cli/index.ts         # update 1 file; diam
zhi ts-functions --fix --file src/cli/index.ts --print # print report apply saja
zhi ts-functions --fix --file src/cli/index.ts --json  # JSON FixApplyReport
zhi ts-functions --fix --folder src/cli --json --save  # → .output/ts-functions-fix_src_cli.json
```

### 4b.6. Definition of Done (Verifikasi `--fix`)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi ts-functions --fix --file src/cli/index.ts` membaca hasil audit, **mengupdate source** (`function-prefix` rename + `jsdoc-tags` insert) dan exit 0 | `src/cli/index.ts` berubah; exit 0 |
| 2 | `zhi ts-functions --fix --folder src/cli` → update source file subtree | exit 0, `edits[].file` di `src/cli/**` |
| 3 | `--fix --file` + `--fix --folder` bersamaan → exit 2 (`USAGE`) | pesan `--file and --folder are mutually exclusive` |
| 4 | `--print` → stdout teks P1 report apply, **tidak** menulis file | stdout berisi `[ok]`/`[--]` per rule + `changes`; `.output/ts-functions-fix_*` tak dibuat |
| 5 | `--json` → stdout JSON compact `FixApplyReport` 100% parseable; `--print --json` → JSON menang | stdout `JSON.parse()` sukses |
| 6 | `--save` → simpan report di `.output/` (ekstensi ikut format flag) | file `.output/ts-functions-fix_<suffix>.{txt,json}` dibuat |
| 7 | 0 temuan → exit 0, tidak ada perubahan source, `applied: 0` | verifikasi file yang semua ok |
| 8 | `error` tidak pernah di-rewrite otomatis — hanya `warn`/`info` | rule `error` → `status: "skipped"` note "manual review required" |
| 9 | `tsc --noEmit` + `npm run build` hijau | build output |

### Dampak Implementasi

| File | Aksi |
|---|---|
| `src/functions/commands/ts-functions.ts` | Tambah `folder: string \| undefined` ke `AuditFunctionsFlags` + parser (sejak Fix #19 handler di `functions/`, bukan `cli/`). `--folder` **wajib** (Fix #23): tanpa flag → exit 2 USAGE. Bila `flags.folder !== undefined`: panggil `scanFiles({ ext: ["ts"], folder: flags.folder })` secara langsung; tangkap error → `ENV_GUARD` (3). |
| `src/types/commands/ts-functions.ts` | Tambah `folder: string \| undefined` dan `file: string \| undefined` ke `AuditFunctionsFlags`. |
| `src/functions/shared/audit-targets.ts` | **Dihapus** sejak Fix #23 — modul tidak dipakai lagi. Jalur `--folder` menggantikan jalur lama sepenuhnya. |

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/functions/commands/ts-functions.ts` (baru) | Handler: `parseAuditFunctionsArgs` (mengenal `--print`, `--save`, `--folder` [§4a, Fix #9]) + `handleAuditFunctions(argv): Promise<ExitCode>`. (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) Pola sama dengan `doctor.ts`. Handler memuat loop per-file: untuk tiap target, panggil `auditFile(rel, content)` → menghasilkan satu `AuditFileReport` (`file`, `status`, `moduleDetails` dari aturan-file, `functions[]` dari aturan-per-function). File tanpa function declaration tidak menghasilkan report (dikeluarkan, §1). `--folder` wajib (Fix #23): tanpa flag → exit 2 USAGE; bila diberikan → panggil `scanFiles()` langsung. Helper `auditSaveName(folder)`: nama file `--save` di-suffix dengan `--folder` (Fix #9, aturan `save.md` §4a) — `--folder src/functions` → `ts-functions_src_functions.json`; tanpa `--folder` → `ts-functions.json`. |
| `src/types/commands/ts-functions.ts` | Tipe lengkap sesuai §4 `--print` (JSON): `AuditStatus`; `AuditDetail { rule, status, line, message }`; `AuditFunctionFinding { name, startLine, endLine, exported?, isAsync?, isArrow?, status, details? }`; `AuditFileReport { file, status, moduleDetails?, functions }`; `AuditSummary { files, functions, ok, warn, error, info }`; `TsFunctionsJsonOutput { root, summary, reports }`; `AuditFunctionsFlags { print, save, folder, file, unknown }`. Semua `readonly`; `details` & `moduleDetails` **optional dan di-omit** bila kosong/`ok` (hemat JSON, `exactOptionalPropertyTypes: true`); `exported`/`isAsync`/`isArrow` hanya ditulis bila `true`. `startLine` = baris deklarasi function, `endLine` = baris akhir blok (keduanya 1-based). Field `name` = nama function (unit audit, lihat §1; menggantikan `func`); `moduleDetails` = wadah aturan berbasis file (bukan ditempel ke function pertama). `folder: string | undefined` (§4a, Fix #9); `file: string | undefined` (docs/id/proposals/flags/file.md — single-file audit target, eksklusif dengan `--folder`). |
| `src/functions/shared/audit-rules.ts` (baru) | Kumpulan aturan sebagai fungsi pure-per-aturan. Dua scope: (a) **per-function** — menerima nama function + slice baris function-nya (baris deklarasi → akhir blok), dipakai aturan tipe/I/O/penamaan/dokumentasi/state; (b) **per-file** — menerima isi file utuh, dipakai aturan konvensi modul & konstanta. Masing-masing aturan terisolasi agar mudah diuji & ditambah. Aturan regex-based (v1), siap di-gantikan AST (v2). Fungsi helper `extractFunctions(content): Array<{ name, startLine, endLine, exported }>` memotong slice per-function untuk scope (a). |
| `src/functions/shared/audit-targets.ts` | **Dihapus sejak Fix #23** (2026-12-22) — modul jalur lama `.output/ts-scan-paths.json`; jalur `--folder` auto-scan menggantikan sepenuhnya. (Sejak Fix #19 modul di `shared/`, bukan `commands/`.) |
| _`audit-targets.ts` (riwayat)_ | Membaca `.output/ts-scan-paths.json`, memvalidasi tiap entri adalah nama file flat (tanpa `/`), lalu membangun path target `src/functions/<nama>`. Pengecualian: `log.ts` & `save.ts` (I/O write, di-*skip* dari aturan I/O tapi tetap dilaporkan). Bila file tidak ada → return `{ status: "missing" }`; bila ada entri bersubsisi → return `{ status: "invalid", offending: string[] }`. Handler (`ts-functions.ts`) memetakan `missing`/`invalid` → exit 1 + pesan instruksi. (Sejak Fix #19 modul di `shared/`, bukan `commands/`; `output-dir.ts` kini `flags/save.ts`.) |
| `src/cli/index.ts` | Tambah `case "ts-functions"` → `handleAuditFunctions(subcommandArgs)`. |
| `src/functions/flags/save.ts` | Dipakai untuk `--save` (sudah ada sejak Fix #2). |
| `docs` | Proposal ini + entri `docs/id/proposals/flags/print.md`/`save.md` (§4) yang menambahkan `zhi ts-functions` ke tabel subcommand. |

> Catatan: audit membaca isi file `src/functions/*.ts` via `fs.readFileSync`
> (read-only) — sesuai aturan "pure utility, no I/O state" di `src/functions/`
> tetap berlaku karena I/O-nya terbatas fs read-only (mirip `scan.ts` &
> `doctor-checks.ts`). Regex scanning (bukan AST) menjaga dependensi nol
> tambahan.

## 6. Keterbatasan v1

- **`--folder` wajib (Fix #23)** — tanpa flag → exit 2 (USAGE).
  Jalur lama `.output/ts-scan-paths.json` dihapus. CI dan user harus
  selalu memanggil `zhi ts-functions --folder src/functions`.
- **Regex, bukan AST** — deteksi `any`, `@ts-ignore` (`@ts-expect-error`
- **Regex, bukan AST** — deteksi `any`, `@ts-ignore` (`@ts-expect-error`
  di-skip), `require`, `module.exports`, `var` di top-level menggunakan
  regex; bisa false-positive di string literal atau komentar. AST parsing
  (pakai `typescript` yang sudah ada di `devDependencies`) adalah
  upgrade v2.
- **Deteksi function via regex** — `extractFunctions()` (helper di
  `audit-rules.ts`, §5) menemukan function declaration
  (`function nama(`, termasuk `export`/`async`). Function expression
  atau arrow function di level module (mis. `const f = () => …`)
  **tidak** dihitung sebagai unit audit di v1 — file yang hanya berisi
  bentuk seperti itu (tanpa satu pun `function` declaration) dianggap
  "tanpa function" dan dikeluarkan dari daftar (lihat §1). AST (v2)
  akan menangkap semua bentuk function.
- **Cakupan §1a lebih luas dari `ts-functions`** — `ts-scan`
  (mode detail, default sejak 2026-12-22; Fix #7) mendeteksi arrow
  constant (`isArrow: true`) dan private helper (non-exported
  `function`) yang `extractFunctions()` di `audit-rules.ts` sengaja
  abaikan. §1a di atas mencantumkan keduanya, tapi unit audit
  `ts-functions` tetap hanya `function` declaration (sesuai §1).
  Perbedaan cakupan ini di-dokumentasikan di `ts/scan.md` §4.2
  "Aturan v1".
- **No cross-file analysis** — siklus import, dead code, function
  yang tidak digunakan di luar file-nya sendiri: belum bisa di v1.
- **Tidak memeriksa `src/types/` atau `src/constants/`** — scope hanya
  `src/functions/`. (Audit untuk folder lain = command terpisah, mis.
  `audit:types`, bila diperlukan.)
- ~~**Tidak ada `--fix`**~~ — **live sejak 2026-12-23** (§4b):
  `--fix` menjalankan pipeline apply 2 tahap (rewriter deterministik
  untuk `function-prefix` & `jsdoc-tags` + LLM untuk sisa `warn`).
  `error` tetap manual review.
- **Kekuatan regex terbatas** — pola untuk "hardcode konstanta" (aturan
  §3 "Konstanta") hanya mengenali 4 nilai exit code; aturan custom per-project
  (mis. "nama fungsi di `src/functions/` harus diawali `run`/`parse`/`handle`")
  belum ada di v1.

## 7. Arah v2

- **Konsumsi `ScanFileJsonOutput`** (sebelumnya "auto-generate input",
  kini tidak relevan sejak Fix #23 — jalur `.output/ts-scan-paths.json`
  dihapus, `--folder` auto-scan sudah ada sejak Fix #9):
  `ts-functions` (v2) membaca `.output/ts-scan_<folder>.json`
  (envelope `ScanFileJsonOutput`) langsung untuk inventaris symbol
  dan menghitung call-site per function — menggantikan grep-based
  `extractFunctions()`. Flag `--require-scan` untuk memaksa prasyarat
  eksplisit di CI.
- **Konsumsi `ScanFileJsonOutput` (Fix #7, update 2026-12-22)** —
  `ts-scan --folder <dir> --save` (mode detail, default) menghasilkan
  `.output/ts-scan_<folder>.json`
  (envelope `ScanFileJsonOutput`: `root`, `ext`, `total`, `truncated`,
  `files: ScannedFileSymbols[]`). Target v2: `ts-functions` membaca file
  ini langsung untuk inventaris symbol (`startLine`/`endLine`,
  `isAsync`/`isArrow`, `inferredType`) dan menghitung call-site per
  function di seluruh `src/` (angka kolom "Dipakai di" §1a) —
  menggantikan grep-based `extractFunctions()`. Dampak: satu sumber
  kebenaran, tanpa duplikasi regex di dua command; arrow constant ikut
  diaudit (bukan hanya declaration).
- **AST parsing** (pakai `typescript` API yang sudah ada di `devDependencies`):
  `--ast` flag untuk parsing penuh; regex tetap jadi fallback cepat.
- **Rekursif** — include `src/functions/**/*.ts` (subfolder).
- ~~**`--fix`** — perbaiki otomatis `warn` tertentu~~ — **live sejak
  2026-12-23** (§4b). Pipeline apply 2 tahap: rewriter deterministik
  (`function-prefix` rename + `jsdoc-tags` insert) + LLM untuk sisa
  `warn` tanpa rewriter. `error` tetap manual. (Menggantikan
  subcommand `zhi ai fix-ts-functions` yang sudah dihapus.)
- **`--save <path>` custom** (mengikuti `save.md` §7).
- **Cross-file**: siklus import antar `src/functions/*.ts`, deteksi
  fungsi yang tidak di-export (dead code intra-folder).
- **Custom rules** via `zhi.config.json` (mis. daftar nama fungsi wajib,
  konstanta tambahan yang harus dihindari).
- **CI hook**: `zhi ts-functions --print | CI-checker` — exit 1 bila
  ada `error`.
- **`audit:types` & `audit:constants`** — command serupa untuk folder
  `src/types/` & `src/constants/` (aturan berbeda per-folder).

## 8. Definition of Done

- `zhi ts-functions` (tanpa `--folder`) → exit **2 (USAGE)**, pesan ke stderr:
  ```
  [zhi ts-functions] --folder is required.
    Run: zhi ts-functions --folder src/functions
    or:   zhi ts-functions --folder   (default: src)
  ```
  Tidak ada output lain. (Sejak Fix #23 — jalur lama `.output/ts-scan-paths.json`
  dihapus; `--folder` kini jalur tunggal dan wajib.)

**`--file` (docs/id/proposals/flags/file.md — TERIMPLEMENTASI 2026-12-23):**
- `zhi ts-functions --file src/functions/commands/ts-scan.ts` menghasilkan
  0 atau 1 report, `summary.files === 1`, exit 0/1 (sesuai temuan).
- `zhi ts-functions --file src/constants/commands/ts-scan.ts`
  (file tanpa function) → `reports.length === 0`, exit 0.
- `zhi ts-functions --file src/functions/commands/ts-scan.ts --print`
  menghasilkan `TsFunctionsJsonOutput` dengan `root` =
  `"src/functions/commands/ts-scan.ts"`.
- `zhi ts-functions --file src/nonexistent.ts` → exit 3 (ENV_GUARD),
  pesan `[zhi ts-functions] file does not exist: src/nonexistent.ts`.
- `zhi ts-functions --file src` (directory) → exit 3 (ENV_GUARD),
  pesan `[zhi ts-functions] src is not a file`.
- `zhi ts-functions --file src/x.ts --folder src` → exit 2 (USAGE),
  pesan `[zhi ts-functions] --file and --folder are mutually exclusive`.
- `zhi ts-functions --file ""` → exit 2 (USAGE).
- `zhi ts-functions --file src/functions/commands/ts-scan.ts --save`
  menulis `.output/ts-functions_ts-scan.json`, exit 0.

**`--folder` (Fix #9 §4a, jalur tunggal sejak Fix #23 — TERIMPLEMENTASI 2026-12-22):**
- `zhi ts-functions --folder src/functions` menjalankan
  `scanFiles({ ext: ["ts"], folder: "src/functions" })` secara internal,
  lanjut audit hanya bila scan sukses; path bersubsidi langsung jadi target.
- `zhi ts-functions --folder` (default `src`) → scan subtree `src/`
  secara utuh, file di luar `src/functions/` ikut diaudit bila cocok
  aturan §3.
- `zhi ts-functions --folder src/nonexistent` → exit 3 (`ENV_GUARD`),
  audit tidak dijalankan, pesan ke stderr.
- `zhi ts-functions --folder src/functions --print` → stdout 100%
  JSON (`TsFunctionsJsonOutput` — envelope `root` + `summary` +
  `reports`), scan internal tidak menghasilkan file `.output/`.
- `zhi ts-functions --folder src/functions --save` → menulis
  `.output/ts-functions_src_functions.json` (suffix `--folder`,
  aturan `save.md` §4a).
- File yang tidak punya function declaration sama sekali **tidak
  muncul** di daftar temuan (bukan temuan, tidak dilaporkan, tidak
  memengaruhi exit code).
- Exit code `0` bila `error`-nya = 0 (ada `warn`/`info` masih 0);
  exit `1` bila ada minimal 1 `error`.
- `zhi ts-functions --print` menghasilkan envelope `TsFunctionsJsonOutput`
  yang 100% `JSON.parse()`-able di stdout (lihat §4 `--print` (JSON)
  untuk bentuk & tipe lengkap): `root`, `summary { files, functions,
  ok, warn, error, info }`, `reports[].functions[].name`,
  `details[].status`, properti opsional di-omit (hemat JSON).
- `zhi ts-functions --save` menulis `.output/ts-functions.json`
  (isi identik `--print`), pesan sukses di stderr.
- `zhi ts-functions --print --save` → stdout JSON ≡ isi file.
- Tidak ada file di `src/` yang dibuat/diubah oleh `zhi ts-functions`
  (selain `.zhi/log.json` via mekanisme global log, dan
  `.output/ts-functions.json` bila `--save`).
- Function dengan `any` di `src/functions/` → 1 `error` pada entri
  function itu, exit 1.
  Function dengan `readFileSync` (di luar `log.ts`/`output-dir.ts`)
  → 1 `warn`, exit tetap 0.
  File kosong / file tanpa function declaration → tidak muncul di
  daftar sama sekali, exit 0.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
