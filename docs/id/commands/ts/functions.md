# `zhi ts-functions` — Function Quality Audit

> Status: **TERIMPLEMENTASI** — `zhi ts-functions` live sejak Fix #4;
> upgrade bentuk output per-file (`AuditFileReport[]`) live sejak Fix #6.
> §1a di-refresh 2026-12-21 menggunakan data `.output/ts-scan_src_functions.json`
> (output `zhi ts-scan --folder src/functions --save`, Fix #7 + Fix #9;
> update 2026-12-22: `--symbols` dihapus, detail symbol jadi default
> output `ts-scan`, nama file save basis detail = `scan-file`).
> `--folder` flag (auto-scan sebelum audit) didokumentasikan di §4a.
> Update 2026-12-22 (migrasi): dokumen pindah ke
> `docs/id/commands/ts/functions.md`; `ts-scan` kini memakai set
> extension hardcode `{ts,tsx,mts}` — flag `--ext` dihapus.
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

**Alur dua tahap (pipeline).** `ts-functions` tidak menscan file sendiri —
ia menerima **input berupa JSON** yang dihasilkan oleh `zhi ts-scan`:

```
zhi ts-scan --folder src/functions --save
    → .output/ts-scan_src_functions.json
      (array string: path bersubsidi, relatif terhadap project root)

zhi ts-functions --folder src/functions
    → auto-scan in-memory (bypass .output/ts-scan-paths.json)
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

Ini membuat `ts-scan` dan `ts-functions` saling terkait: `ts-scan`
bertanggung jawab **mengumpulkan** daftar file (I/O), `ts-functions`
bertanggung jawab **menganalisa** (pure analysis).

**Jalur default (tanpa `--folder`):** `ts-functions` membaca
`.output/ts-scan-paths.json` — bila file belum ada, perintah menampilkan
instruksi untuk menjalankan `ts-scan --folder src/functions --save`
dan exit 1. Detail validasi input di §4 "Prasyarat: input JSON".

**Jalur `--folder` (§4a, Fix #9):** `ts-functions --folder <dir>`
memanggil `scanFiles()` secara in-memory (bypass `.output/ts-scan-paths.json`)
— audit berjalan hanya bila scan sukses; tidak ada prasyarat file.

**Jalur alternatif `--folder` (§4a, Fix #9):** dengan `--folder`,
`ts-functions` memanggil `scanFiles()` secara in-memory (bypass
`.output/ts-scan-paths.json`) — audit hanya berjalan bila scan sukses.
Jalur ini tidak membutuhkan file prasyarat apa pun.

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
| `audit-targets.ts` | `resolveAuditTargets` | `export function` | 40–81 | 1 — `cli/commands/ts-functions.ts` |
| `doctor-checks.ts` | `runDoctorChecks` | `export function` | 471–511 | 1 — `cli/commands/doctor.ts` |
| `ensure-zhi-dir.ts` | `findProjectRoot` | `export function` | 13–25 | 5 — `ensure-zhi-dir.ts` (internal), `doctor-checks.ts`, `output-dir.ts`, `audit-targets.ts`, `cli/commands/ts-scan.ts` |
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
> - `extractFunctions`, `auditFile`, `resolveAuditTargets`, `extractSymbols`
>   sebelumnya **tidak** tercantum (tabel lama hanya 13 function; sekarang
>   17 exported + 29 non-exported = 46 total).
> - `findProjectRoot` naik dari 3× → **5×** (ditambah `audit-targets.ts`
>   dan `cli/commands/ts-scan.ts`).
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
| 4 | Output `--print`? | **JSON** — array `AuditFileReport[]` (report per-file berisi `functions: AuditFunctionFinding[]`, lihat §4 `--print`), konsisten dengan pola `--print` per-subcommand di `docs/id/flags/print.md`. |
| 5 | `zhi ts-functions` dukung `--save`? | **Ya, v1** — hasil audit adalah *data* yang bermakna untuk disimpan (mirip `ts-scan` & `doctor`), mengikuti aturan `docs/id/flags/save.md` → `.output/ts-functions.json` (tanpa `--folder`) atau `.output/ts-functions_<folder_suffix>.json` (dengan `--folder`, aturan `save.md` §4a). |
| 6 | Exit code `zhi ts-functions`? | **0** bila *tidak ada* temuan `error`. **1 (FAIL)** bila ada minimal 1 temuan `error`. Temuan `warn`/`info`/`ok` saja → exit 0. `--print`/`--save` tidak mengubah exit code (aturan `--print` §2 #4 & `--save` §2 #5). |
| 7 | Apa yang diaudit? | Daftar aturan di §3 — dikelompokkan: konvensi modul, tipe, I/O, penamaan, konstanta. |
| 8 | Apakah ada flag `--fix`? | **Tidak di v1** (lihat §7). `ts-functions` hanya mendiagnosis; perbaiki manual. |
| 9 | Data dari mana? | Jalur default: `.output/ts-scan-paths.json` (hasil `zhi ts-scan --root <flat-dir> --paths --save`; update 2026-12-22: file input jalur lama ts-functions kini bernama `ts-scan-paths.json`, sesuai mode `--paths` `ts-scan`, berisi `string[]` flat) — bila file belum ada → exit 1 + instruksi. Jalur `--folder` (§4a, Fix #9): `scanFiles()` dipanggil in-memory, bypass file `.output/`. **Alternatif (Fix #7, update 2026-12-22):** `ts-scan --save` (mode detail, default) menghasilkan `.output/ts-scan.json` (tanpa suffix) atau `.output/ts-scan_<folder>.json` (dengan `--folder`) berisi `ScanFileJsonOutput` — target v2 (§7) adalah membuat `ts-functions` mengonsumsi file detail ini sebagai sumber data utama, sehingga tidak perlu grep ulang call-site. |
| 9a | `--folder <dir>` | Jalankan `scanFiles({ folder: <dir> })` secara internal sebelum audit (lihat §4a). Default `dir` = `src` bila flag diberikan tanpa nilai. Path hasil scan (bersubsidi) langsung digunakan sebagai target audit — tidak perlu `--save` ke `.output/` dulu. Exit code mengikuti audit. |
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
| **Dokumentasi** | JSDoc di setiap function exported | Function exported tanpa komentar JSDoc (`/** */`) di atasnya | — |
| | Keterangan `@param`/`@returns` | Function dengan `@param`/`@returns` yang tidak lengkap (ada param tapi tidak ada `@param`, dll.) | — |
| **State** | No mutable module-level state | `let` di top-level module (di luar function) yang di-assign ulang (bukan `const` + frozen) | `var` di mana pun |

Aturan bersifat **aditif & tahan-gagal**: satu aturan yang gagal di satu
file **tidak** menghentikan aturan lain — semua dijalankan, lalu
diringkas. Aturan yang tak bisa dievaluasi (mis. file kosong) ditandai
`info`/`skip`, bukan `error`.

### Aturan yang **tidak** diterapkan di v1

- `src/functions/flags/save.ts` & `src/functions/commands/log.ts` — pengecualian
  I/O write (sudah didokumentasikan di `doctor.md` §5).
- Parsing AST (v2, lihat §7).
- Deteksi siklus import antar file `src/functions/` (v2).

## 4. Bentuk Output

### Prasyarat: input JSON

**Jalur default (tanpa `--folder`)** — `ts-functions` membaca daftar file
dari `.output/ts-scan-paths.json` (digenerate oleh `zhi ts-scan`). Jika file
tidak ada:

```
[zhi ts-functions] .output/ts-scan-paths.json not found.
  Run: zhi ts-scan --folder src/functions --save
  atau: zhi ts-functions --folder src/functions
zhi ts-functions: cannot start — missing input data.
```
Exit code: **1** (FAIL).

> **Jalur `--folder` (§4a, Fix #9):** `ts-functions --folder <dir>`
> memanggil `scanFiles()` secara in-memory — **tidak** membaca
> `.output/ts-scan-paths.json`. Prasyarat di atas tidak berlaku untuk jalur
> ini; lihat §4a untuk detail lengkap.

**Membaca path dari JSON (jalur default).** Setiap string di
`.output/ts-scan-paths.json` adalah nama file flat, relatif terhadap
`--root src/functions` (bukan relatif terhadap root project). Ini
terverifikasi langsung:

```jsonc
// .output/ts-scan-paths.json
// (dibuat oleh: zhi ts-scan --folder src/functions --save
//  — namun jalur --folder menghasilkan .output/ts-scan_src_functions.json
//  dengan path bersubsidi; file .output/ts-scan-paths.json (tanpa suffix)
//  hanya dibuat oleh jalur lama --root)
["doctor-checks.ts", "ensure-zhi-dir.ts", "log.ts", "output-dir.ts", "parse-flags.ts", "scan.ts"]
```

Perhatikan: **tanpa** prefix `src/functions/` — path relatif terhadap
`--root`, bukan root project (karakteristik jalur lama `--root`).

**Konsekuensi desain (jalur lama).** `ts-functions` tanpa `--folder`
tidak bisa membaca path dari JSON secara langsung sebagai path absolut.
Ia harus:

1. Tahu secara internal bahwa input ini dihasilkan dengan `--root src/functions`.
2. Membangun path target = `src/functions/` + tiap string di JSON.
3. Validasi: hanya terima string yang **tidak mengandung `/`** (nama file
   flat, tanpa subfolder). String dengan `/` (mis. dari `--root .` yang
   menghasilkan `src/functions/commands/ts-scan.ts`) ditolak dengan pesan stderr.

```
[zhi ts-functions] .output/ts-scan-paths.json tidak sesuai harapan.
  Ditemukan path bersubsisi: "src/functions/commands/ts-scan.ts"
  (expected flat file names from --root src/functions;
   run: zhi ts-scan --root src/functions --save
   atau: zhi ts-functions --folder src/functions)
```
Exit code: **1** (FAIL).

Jika validasi lolos → tiap nama file di-prefiks `src/functions/` dan
diproses sebagai target audit:

```
src/functions/commands/doctor.ts
src/functions/shared/ensure-zhi-dir.ts
src/functions/commands/log.ts
src/functions/flags/save.ts
src/functions/shared/parse-flags.ts
src/functions/commands/ts-scan.ts
```

Jika JSON berisi 0 entri → 0 file diaudit, exit 0, pesan stderr:
`[zhi ts-functions] 0 files from .output/ts-scan-paths.json (nothing to audit)`.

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
| `--print` | Ya | stdout diganti array JSON `AuditFileReport[]` (report per-file, lihat §4 `--print`) |
| `--save` | Ya | hasil JSON (identik `--print`) ditulis ke `.output/ts-functions.json` (tanpa `--folder`) atau `.output/ts-functions_<suffix>.json` (dengan `--folder`, aturan `save.md` §4a), overwrite |
| `--folder <dir>` | Ya | auto-scan subtree `dir` sebelum audit (§4a, Fix #9); default `src` bila tanpa nilai; bypass `.output/ts-scan-paths.json` |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §3 dan
`save.md` §3, ketiga flag di-parse oleh parser lokal `zhi ts-functions`
(`parseAuditFunctionsArgs`), **bukan** oleh `parse-flags.ts` global.
Konsekuensi: `zhi --print ts-functions` / `zhi --save ts-functions`
(flag di depan subcommand) → exit 2 (USAGE), flag tidak dikenal di level
global — perilaku yang sama seperti `--print` sejak Fix #1.

**Matriks kombinasi.**

| Kombinasi | stdout | File `.output/` | stderr | exit |
|---|---|---|---|---|
| (tanpa flag) | daftar temuan teks | — | — | 0 / 1* |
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

Array **report per file** (`AuditFileReport[]`). Satu report per file
yang punya minimal 1 function declaration (file tanpa function
dikeluarkan, lihat §1). Bentuknya:

```jsonc
[
  {
    "file": "src/functions/commands/ts-scan.ts",
    "status": "warn",                      // worst status di seluruh report ini
    "moduleDetails": [                     // aturan berbasis FILE (§3: konvensi
      { "rule": "fs-read-only",            //   modul & konstanta). Default []
        "line": 35,
        "message": "fs.readdirSync(path.join(root, current))" }
    ],
    "functions": [
      {
        "func": "scanFiles",              // nama function
        "startLine": 22,                  // baris deklarasi function (1-based)
        "endLine": 77,                    // baris akhir blok function (1-based)
        "status": "warn",                 // worst status aturan berbasis FUNCTION
        "details": [
          { "rule": "jsdoc-tags", "line": 22, "message": "scanFiles: missing @param, missing @returns" }
        ]
      }
    ]
  },
  {
    "file": "src/functions/bad-module.ts",
    "status": "error",
    "moduleDetails": [],
    "functions": [
      {
        "func": "doThing",
        "startLine": 7,
        "endLine": 42,
        "status": "error",
        "details": [
          { "rule": "no-any", "line": 42, "message": "x: any" }
        ]
      }
    ]
  }
]
```

**Tipe TypeScript** (`src/types/commands/ts-functions.ts`):

```ts
export type AuditStatus = "ok" | "warn" | "error" | "info";

export interface AuditDetail {
  rule: string;      // slug aturan yang memicu detail ini
  line: number;      // 1-based; 0 = tidak spesifik-baris
  message: string;   // pesan human-readable (bukan potongan kode mentah)
}

export interface AuditFunctionFinding {
  func: string;              // nama function
  startLine: number;         // baris deklarasi function (1-based)
  endLine: number;           // baris akhir blok function (1-based)
  status: AuditStatus;
  details: AuditDetail[];    // aturan berbasis FUNCTION; [] bila `ok`
}

export interface AuditFileReport {
  file: string;              // path relatif dari root project
  status: AuditStatus;       // worst status (moduleDetails ∪ semua functions)
  moduleDetails: AuditDetail[]; // aturan berbasis FILE; [] bila tak ada
  functions: AuditFunctionFinding[]; // kosong ⇒ file tak termuat (lihat §1)
}

export interface AuditFunctionsFlags {
  print: boolean;
  save: boolean;
  folder: string | undefined; // §4a; undefined = flag tidak diberikan
  unknown: string[];
}
```

| Field | Tipe | Keterangan |
|---|---|---|
| `file` | `string` | Path relatif file (dari root project) |
| `status` | `AuditStatus` | Hasil audit file ini = worst dari `moduleDetails` + semua `functions` |
| `moduleDetails` | `AuditDetail[]` | Temuan aturan berbasis **file** (konvensi modul & konstanta). Default `[]` |
| `functions` | `AuditFunctionFinding[]` | Temuan per-function. File tanpa function declaration tidak termuat di array |
| — `func` | `string` | Nama function |
| — `startLine` | `number` | Baris deklarasi function (1-based) |
| — `endLine` | `number` | Baris akhir blok function (1-based) |
| — `status` | `AuditStatus` | Worst status aturan berbasis function |
| — `details` | `AuditDetail[]` | Temuan aturan berbasis function. Default `[]` |
| `AuditDetail.rule` | `string` | Slug aturan |
| `AuditDetail.line` | `number` | Baris temuan (1-based) |
| `AuditDetail.message` | `string` | Pesan human-readable (mis. `"scanFiles: missing @param, missing @returns"`) |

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

Menulis isi JSON yang sama ke `.output/ts-functions.json` (nama tetap,
overwrite; aturan `save.md` §4), pesan sukses ke stderr.

**Dengan `--folder`** (aturan `save.md` §4a): nama file di-*suffix*
berdasarkan nilai `--folder` — `--folder src/functions --save` →
`.output/ts-functions_src_functions.json`. File tanpa `--folder` tetap
`.output/ts-functions.json` (tidak berubah).

## 4a. Flag `--folder` — Auto-Scan Sebelum Audit (Fix #9)

> Status: **TERIMPLEMENTASI** (Fix #9, 2026-12-22).
> `--folder` di sini mengacu pada `docs/id/flags/folder.md` (Fix #8):
> flag value-taking, default `src`, scan dibatasi ke subtree folder,
> path hasil relatif terhadap project root.

### Masalah yang Diatasi

Jalur lama `ts-functions` **membutuhkan** `.output/ts-scan-paths.json`
yang sudah ada — user harus menjalankan dua perintah terpisah:

```
zhi ts-scan --root src/functions --save   # jalur lama (--root)
zhi ts-functions                                    # baca .output/ts-scan-paths.json
```

Dengan `--folder`, keduanya digabung jadi satu perintah:

```
zhi ts-functions --folder src/functions
```

`ts-functions` memanggil `scanFiles({ ext: ["ts"], folder: "src/functions" })`
secara internal, menerima hasil langsung (in-memory), **tanpa** menulis
`.output/ts-scan-paths.json` dulu. Audit berjalan hanya setelah scan berhasil
menghasilkan daftar file; bila scan gagal (folder tidak ada, bukan
directory), audit tidak dijalankan sama sekali.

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
    ├─ 2. validasi: semua path sudah bersubsidi (mengandung "/") —
    │      ini valid untuk jalur --folder (berbeda dari jalur
    │      .output/ts-scan-paths.json yang harus flat).
    │      Bila ada path tanpa "/" → input tak sesuai jalur --folder
    │      → exit 1 (FAIL)
    │
    └─ 3. apply aturan §3 per function, report sesuai §4
```

### Perbedaan dengan Jalur `.output/ts-scan-paths.json`

| Aspek | Jalur lama (tanpa `--folder`) | `--folder` |
|---|---|---|
| Input | `.output/ts-scan-paths.json` (file) | Hasil `scanFiles()` langsung (in-memory) |
| Path di input | flat (tanpa `/`), relatif terhadap `--root` | bersubsidi, relatif terhadap project root |
| Prasyarat | user harus `--save` dulu | tidak ada prasyarat — auto-scan |
| Bila scan gagal | file tidak ada → exit 1 | `scanFiles()` throw → exit 3 (ENV_GUARD) |
| File `.output/scan*` ditulis? | Ya — `.output/ts-scan-paths.json` (jalur lama `--root`) atau `.output/ts-scan_<suffix>.json` (dengan `--folder`, Fix #9) | Tidak (in-memory) |
| `.output/ts-functions.json` ditulis? | Hanya bila `--save` | Hanya bila `--save`; dengan `--folder` nama file di-suffix: `.output/ts-functions_<suffix>.json` (aturan `save.md` §4a) |

### Aturan `--folder` di `ts-functions`

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--folder` bisa digabung dengan prasyarat `.output/ts-scan-paths.json`? | **Tidak perlu** — bila `--folder` diberikan, jalur `.output/ts-scan-paths.json` dilewati sepenuhnya. Tidak ada konflik. |
| 2 | `--folder` tanpa nilai | Default `src` — scan subtree `src/` secara utuh (bukan hanya `src/functions/`). File di luar `src/functions/` ikut diaudit bila cocok dengan aturan §3 (perhatikan: aturan I/O write di `log.ts`/`output-dir.ts` tetap pengecualian sesuai §10). |
| 3 | `--folder src/functions` | Scan dibatasi ke subtree `src/functions/` — scope identik dengan jalur lama. |
| 4 | `--folder` + `--root` di `ts-scan` | Tidak relevan di `ts-functions` — flag `--root` tidak ada di `ts-functions`. |
| 5 | Exit code bila scan gagal (folder tidak ada) | `ENV_GUARD` (3) — audit tidak dijalankan, pesan ke stderr. |
| 6 | Exit code bila scan sukses | Mengikuti aturan §2 #6: `0` bila 0 `error`, `1` bila ada `error`. |
| 7 | `--folder` + `--print` / `--save` | Boleh digabung. `--print`/`--save` tetap mengontrol output audit (bukan output scan). Scan internal tidak menghasilkan file `.output/ts-scan-paths.json`. **Dengan `--save`:** nama file di-suffix berdasarkan `--folder` — `--folder src/functions --save` → `.output/ts-functions_src_functions.json` (aturan `save.md` §4a). |

### Dampak Implementasi

| File | Aksi |
|---|---|
| `src/functions/commands/ts-functions.ts` | Tambah `folder: string \| undefined` ke `AuditFunctionsFlags` + parser (sejak Fix #19 handler di `functions/`, bukan `cli/`). Bila `flags.folder !== undefined`: panggil `scanFiles({ ext: ["ts"], folder: flags.folder })` secara langsung; tangkap error → `ENV_GUARD` (3). Target = path hasil scan (bersubsidi), bukan hasil `resolveAuditTargets()`. |
| `src/types/commands/ts-functions.ts` | Tambah `folder: string \| undefined` ke `AuditFunctionsFlags`. |
| `src/functions/shared/audit-targets.ts` | Tidak berubah — tetap melayani jalur lama. Jalur `--folder` bypass `resolveAuditTargets()` sepenuhnya. (Sejak Fix #19 modul di `shared/`, bukan `commands/`.) |

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/functions/commands/ts-functions.ts` (baru) | Handler: `parseAuditFunctionsArgs` (mengenal `--print`, `--save`, `--folder` [§4a, Fix #9]) + `handleAuditFunctions(argv): Promise<ExitCode>`. (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) Pola sama dengan `doctor.ts`. Handler memuat loop per-file: untuk tiap target, panggil `auditFile(rel, content)` → menghasilkan satu `AuditFileReport` (`file`, `status`, `moduleDetails` dari aturan-file, `functions[]` dari aturan-per-function). File tanpa function declaration tidak menghasilkan report (dikeluarkan, §1). Bila `flags.folder` diberikan: panggil `scanFiles()` langsung, bypass `resolveAuditTargets()`. Helper `auditSaveName(folder)`: nama file `--save` di-suffix dengan `--folder` (Fix #9, aturan `save.md` §4a) — `--folder src/functions` → `ts-functions_src_functions.json`; tanpa `--folder` → `ts-functions.json`. |
| `src/types/commands/ts-functions.ts` | Tipe lengkap sesuai §4 `--print` (JSON): `AuditStatus`; `AuditDetail { rule, line, message }`; `AuditFunctionFinding { func, startLine, endLine, status, details }`; `AuditFileReport { file, status, moduleDetails, functions }`; `AuditFunctionsFlags { print, save, folder, unknown }`. `details` & `moduleDetails` default `[]` (bukan optional). `startLine` = baris deklarasi function, `endLine` = baris akhir blok (keduanya 1-based). Field `func` = nama function (unit audit, lihat §1); `moduleDetails` = wadah aturan berbasis file (bukan ditempel ke function pertama). `folder: string | undefined` (§4a, Fix #9). |
| `src/functions/shared/audit-rules.ts` (baru) | Kumpulan aturan sebagai fungsi pure-per-aturan. Dua scope: (a) **per-function** — menerima nama function + slice baris function-nya (baris deklarasi → akhir blok), dipakai aturan tipe/I/O/penamaan/dokumentasi/state; (b) **per-file** — menerima isi file utuh, dipakai aturan konvensi modul & konstanta. Masing-masing aturan terisolasi agar mudah diuji & ditambah. Aturan regex-based (v1), siap di-gantikan AST (v2). Fungsi helper `extractFunctions(content): Array<{ name, startLine, endLine, exported }>` memotong slice per-function untuk scope (a). |
| `src/functions/shared/audit-targets.ts` (baru) | Membaca `.output/ts-scan-paths.json`, memvalidasi tiap entri adalah nama file flat (tanpa `/`), lalu membangun path target `src/functions/<nama>`. Pengecualian: `log.ts` & `save.ts` (I/O write, di-*skip* dari aturan I/O tapi tetap dilaporkan). Bila file tidak ada → return `{ status: "missing" }`; bila ada entri bersubsisi → return `{ status: "invalid", offending: string[] }`. Handler (`ts-functions.ts`) memetakan `missing`/`invalid` → exit 1 + pesan instruksi. (Sejak Fix #19 modul di `shared/`, bukan `commands/`; `output-dir.ts` kini `flags/save.ts`.) |
| `src/cli/index.ts` | Tambah `case "ts-functions"` → `handleAuditFunctions(subcommandArgs)`. |
| `src/functions/flags/save.ts` | Dipakai untuk `--save` (sudah ada sejak Fix #2). |
| `docs` | Proposal ini + entri `docs/id/flags/print.md`/`save.md` (§4) yang menambahkan `zhi ts-functions` ke tabel subcommand. |

> Catatan: audit membaca isi file `src/functions/*.ts` via `fs.readFileSync`
> (read-only) — sesuai aturan "pure utility, no I/O state" di `src/functions/`
> tetap berlaku karena I/O-nya terbatas fs read-only (mirip `scan.ts` &
> `doctor-checks.ts`). Regex scanning (bukan AST) menjaga dependensi nol
> tambahan.

## 6. Keterbatasan v1

- **Dependensi pada `ts-scan` (jalur lama, tanpa `--folder`)** —
  `ts-functions` tanpa `--folder` tidak bisa berjalan tanpa
  `.output/ts-scan-paths.json`. Jika file tidak ada → exit 1. Jika JSON
  berisi path bersubsidi (bukan flat) → exit 1 (input tidak sesuai
  jalur lama `--root`). CI harus menjalankan
  `zhi ts-scan --folder src/functions --save` (menghasilkan
  `.output/ts-scan_src_functions.json`, bukan `.output/ts-scan-paths.json`)
  atau `zhi ts-scan --root src/functions --save` (menghasilkan
  `.output/ts-scan-paths.json`, jalur lama) sebelum `ts-functions`
  tanpa `--folder`. **Dengan `--folder` (§4a, Fix #9):** jalur
  `.output/ts-scan-paths.json` dilewati sepenuhnya; `scanFiles()` dipanggil
  in-memory, audit berjalan langsung bila scan sukses. Keterbatasan ini
  tidak berlaku untuk jalur `--folder`.
- **Flat only (jalur lama)** — daftar file di `.output/ts-scan-paths.json`
  bergantung pada `--root` yang diberikan saat `ts-scan` dijalankan;
  gunakan `--root src/functions` agar scope tepat. File di subfolder
  (mis. `src/functions/sub/helper.ts`) ikut tercantum jika ada —
  bila ingin flat-only, filter manual atau upgrade `ts-scan` ke
  mendukung `--depth` (v2). **Jalur `--folder` (§4a):** tidak
  terpengaruh keterbatasan ini — `scanFiles({ folder })` menghasilkan
  path bersubsidi yang langsung dapat diaudit tanpa validasi flat.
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
- **Tidak ada `--fix`** — hanya mendiagnosis; solusi berupa pesan
  `details` (mis. "ganti `x: any` dengan `x: unknown` + narrowing").
- **Kekuatan regex terbatas** — pola untuk "hardcode konstanta" (aturan
  §3 "Konstanta") hanya mengenali 4 nilai exit code; aturan custom per-project
  (mis. "nama fungsi di `src/functions/` harus diawali `run`/`parse`/`handle`")
  belum ada di v1.

## 7. Arah v2

- **Auto-generate input** — bila `.output/ts-scan-paths.json` tidak ada,
  `ts-functions` menjalankan `scanFiles({ ext: ["ts"], folder: "src/functions" })`
  secara internal sebagai fallback (tanpa `--save`), sehingga
  `zhi ts-functions` bisa dijalankan satu-perintah. Flag `--require-scan`
  untuk memaksa prasyarat eksplisit (CI: pastikan `ts-scan` sudah
  dijalankan terpisah; tidak auto-generate).
  **Catatan (Fix #9, §4a):** `--folder` sudah memberikan jalur auto-scan
  yang lebih terkontrol (scope folder eksplisit, default `src` bila tanpa
  nilai). Auto-generate tanpa `--folder` tetap item v2 — v1 belum ada.
- **Konsumsi `ScanFileJsonOutput` (Fix #7, update 2026-12-22)** —
  `ts-scan` (mode detail, default) menghasilkan
  `.output/ts-scan-paths.json` atau `.output/ts-scan_<folder>.json`
  (envelope `ScanFileJsonOutput`: `root`, `ext`, `total`, `truncated`,
  `files: ScannedFileSymbols[]`). Target: `ts-functions` (v2)
  membaca file ini langsung untuk inventaris symbol (nama,
  `startLine`/`endLine`, `isAsync`/`isArrow`, `inferredType`)
  dan menghitung call-site per function di seluruh `src/`
  (angka kolom "Dipakai di" §1a) — menggantikan grep-based
  `extractFunctions()` yang sengaja hanya `function` declaration.
  Dampak: satu sumber kebenaran, tanpa duplikasi regex di dua
  command; arrow constant ikut diaudit (bukan hanya declaration).
- **AST parsing** (pakai `typescript` API yang sudah ada di `devDependencies`):
  `--ast` flag untuk parsing penuh; regex tetap jadi fallback cepat.
- **Rekursif** — include `src/functions/**/*.ts` (subfolder).
- **`--fix`** — perbaiki otomatis `warn` tertentu (mis. tambah
  `@ts-ignore` → `@ts-expect-error`, atau `var` → `let`/`const`)
  dengan konfirmasi; `error` tetap manual.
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

- `.output/ts-scan-paths.json` tidak ada (tanpa `--folder`) → exit 1, pesan
  instruksi:
  ```
  Run: zhi ts-scan --folder src/functions --save
  atau: zhi ts-functions --folder src/functions
  ```
  dicetak ke stderr, tidak ada output lain.

**Jalur lama (tanpa `--folder`, via `.output/ts-scan-paths.json`):**
- `.output/ts-scan-paths.json` berisi path bersubsisi (mis. dari
  `ts-scan --root .`) → exit 1, daftar entri bermasalah dicetak ke
  stderr.
- `zhi ts-functions` (setelah `ts-scan --root src/functions --save`)
  menjalankan seluruh aturan §3 per function di setiap
  `src/functions/<nama>` yang valid di JSON (unit audit = function;
  lihat §1), cetak daftar teks **satu baris per function** dengan
  prefix status rata, baris ringkasan `N ok · N warn · N error · N
  info`, dan konklusi.

**`--folder` (Fix #9, §4a — TERIMPLEMENTASI 2026-12-22):**
- `zhi ts-functions --folder src/functions` menjalankan
  `scanFiles({ ext: ["ts"], folder: "src/functions" })` secara internal,
  lanjut audit hanya bila scan sukses; path bersubsidi langsung jadi target
  (bypass `resolveAuditTargets()` / `.output/ts-scan-paths.json`).
- `zhi ts-functions --folder` (default `src`) → scan subtree `src/`
  secara utuh, file di luar `src/functions/` ikut diaudit bila cocok
  aturan §3.
- `zhi ts-functions --folder src/nonexistent` → exit 3 (`ENV_GUARD`),
  audit tidak dijalankan, pesan ke stderr.
- `zhi ts-functions --folder src/functions --print` → stdout 100%
  JSON (`AuditFileReport[]`), scan internal tidak menghasilkan file
  `.output/ts-scan-paths.json`.
- `zhi ts-functions --folder src/functions --save` → menulis
  `.output/ts-functions_src_functions.json` (suffix `--folder`,
  aturan `save.md` §4a).
- File yang tidak punya function declaration sama sekali **tidak
  muncul** di daftar temuan (bukan temuan, tidak dilaporkan, tidak
  memengaruhi exit code).
- Exit code `0` bila `error`-nya = 0 (ada `warn`/`info` masih 0);
  exit `1` bila ada minimal 1 `error`.
- `zhi ts-functions --print` menghasilkan array `AuditFileReport[]`
  yang 100% `JSON.parse()`-able di stdout (lihat §4 `--print` (JSON)
  untuk bentuk & tipe lengkap).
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
