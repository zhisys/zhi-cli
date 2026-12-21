# Proposal: `zhi audit:functions` — Function Quality Audit

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21.

## 1. Ringkasan

`zhi audit:functions` adalah subcommand **audit** yang memeriksa fungsi-fungsi
di `src/functions/` terhadap aturan konvensi agen yang terdefinisi di
`AGENTS.md`, dan melaporkan hasilnya sebagai daftar temuan ber-status.
Mirip `zhi doctor` tapi **fokusspecific**: `doctor` memeriksa *lingkungan*
(mesin, tooling, layout); `audit:functions` memeriksa *kode* (kepatuhan
konvensi `src/functions/`).

Command ini **hanya membaca/analyse** — tidak mengubah apa pun di `src/`,
tidak menjalankan build, tidak menulis file (kecuali `--save` yang
menulis ke `.output/`). Ia menjawab satu pertanyaan: **"apakah fungsi-fungsi
di `src/functions/` mematuhi aturan konvensi zhi-cli, dan kalau tidak,
mana yang melanggar?"**

Audit di v1 bersifat **static-analysis-lite**: pola regex terhadap isi file,
tanpa parsing AST penuh (AST adalah fitur v2, lihat §7).

**Alur dua tahap (pipeline).** `audit:functions` tidak menscan file sendiri —
ia menerima **input berupa JSON** yang dihasilkan oleh `zhi scan:file`:

```
zhi scan:file --ext ts --root src/functions --save
    → .output/scan-file.json
      (array string: nama file flat, relatif terhadap --root src/functions)

zhi audit:functions
    → baca .output/scan-file.json
    → validasi: semua entri harus flat (tanpa "/"); kalau tidak → exit 1
    → bangun path target = "src/functions/" + nama file
    → ekstrak daftar nama function per file (function declaration,
      exported maupun non-exported)
    → file TANPA function sama sekali → dikeluarkan dari daftar temuan
      (bukan temuan, tidak dilaporkan, tidak memengaruhi exit code)
    → apply aturan §3 per function (scope-nya per function, bukan per file
      secara keseluruhan)
    → report: satu baris per function (bukan per file)
```

Ini membuat `scan:file` dan `audit:functions` saling terkait: `scan:file`
bertanggung jawab **mengumpulkan** daftar file (I/O), `audit:functions`
bertanggung jawab **menganalisa** (pure analysis). Jika `.output/scan-file.json`
belum ada, `audit:functions` akan menampilkan instruksi untuk menjalankan
`scan:file` terlebih dahulu dan exit 1 (bukan exit 0, karena tidak bisa
melanjutkan tanpa data). Detail validasi input di §4 "Prasyarat: input JSON".

**Granularitas: per-function, bukan per-file.** Unit audit adalah
function-nya, bukan file-nya. Setiap function yang terdeteksi (function
declaration `function nama(`, termasuk `export`/`async` dan function
non-exported) dicatat dengan nama + path file-nya, dan aturan §3
dievaluasi dalam scope function itu (baris dari deklarasi sampai akhir
blok). Konsekuensi:

- File dengan beberapa function → beberapa baris temuan (satu per
  function), masing-masing dengan status/rule-nya sendiri.
- Aturan berbasis file (mis. `file-kebab-case`, `import-extensions`)
  diterapkan **sekali per file**, dilaporkan di baris function pertama
  file tersebut (agar tidak diduplikasi di tiap function).
- File **tanpa** function declaration (mis. hanya constant/interface/
  re-ekspor) → **tidak muncul sama sekali** di daftar temuan: tidak
  dilaporkan, tidak dihitung, tidak memengaruhi exit code. File seperti
  itu tidak relevan bagi *function quality audit*.

## 1a. Inventaris Fungsi di `src/functions/`

Berikut daftar semua function yang di-export di `src/functions/`, apakah
function tersebut di-export atau tidak (semua function di folder ini
di-export eksplisit sesuai aturan §3 "Export eksplisit"), dan berapa
banyak kali function itu dipanggil di seluruh `src/`:

| File | Function | Export | Dipakai di (jumlah call-site) |
|---|---|---|---|
| `doctor-checks.ts` | `runDoctorChecks` | ✅ `export function` | 1 — `cli/commands/doctor.ts` |
| `ensure-zhi-dir.ts` | `findProjectRoot` | ✅ `export function` | 3 — `ensure-zhi-dir.ts` (internal), `doctor-checks.ts`, `output-dir.ts` |
| `ensure-zhi-dir.ts` | `ensureZhiDir` | ✅ `export function` | 1 — `log.ts` |
| `log.ts` | `logFilePath` | ✅ `export function` | 3 — `log.ts` (internal) |
| `log.ts` | `readLog` | ✅ `export function` | 3 — `log.ts` (internal) |
| `log.ts` | `appendLog` | ✅ `export function` | 1 — `cli/index.ts` |
| `log.ts` | `readLast` | ✅ `export function` | 1 — `cli/commands/log.ts` |
| `log.ts` | `readSince` | ✅ `export function` | 1 — `cli/commands/log.ts` |
| `log.ts` | `clearLog` | ✅ `export function` | 1 — `cli/commands/log.ts` |
| `output-dir.ts` | `ensureOutputDir` | ✅ `export function` | 1 — `output-dir.ts` (internal) |
| `output-dir.ts` | `saveJsonFile` | ✅ `export function` | 3 — `cli/commands/doctor.ts`, `cli/commands/log.ts`, `cli/commands/scan-file.ts` |
| `parse-flags.ts` | `parseFlags` | ✅ `export function` | 1 — `cli/index.ts` |
| `scan.ts` | `scanFiles` | ✅ `export async function` | 1 — `cli/commands/scan-file.ts` |

**Ringkasan:** 13 function total, semuanya `export function` /
`export async function` (tidak ada default export). Tidak ada function
yang tidak di-export (private tanpa `export`).

| Metrik | Nilai |
|---|---|
| Total function | 13 |
| Export eksplisit | 13 (100%) |
| Tidak di-export (private) | 0 |
| Total call-site di seluruh `src/` | 22 |
| Paling sering dipanggil | `findProjectRoot`, `logFilePath`, `readLog`, `saveJsonFile` (masing-masing 3×) |
| Paling jarang dipanggil | `runDoctorChecks`, `ensureZhiDir`, `appendLog`, `readLast`, `readSince`, `clearLog`, `ensureOutputDir`, `parseFlags`, `scanFiles` (masing-masing 1×) |

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `zhi audit:functions` mengubah state? | **Tidak** — pure read/analysis. Tidak menulis ke `src/`, tidak menjalankan build. (Sesuai pola `doctor`: meng-*amati*, bukan *berbuat*.) |
| 2 | Apakah `zhi audit:functions` tercatat di `.zhi/log.json`? | **Ya** — ia tetap sebuah `zhi <command>`, jadi auto-append log berlaku seperti command lain (mekanisme global zhi, bukan efek dari audit). |
| 3 | Output default? | **Teks** — satu baris per **function** (unit audit-nya per-function, bukan per-file — lihat §1), prefix status, siap di-grep (lihat §4). File tanpa function declaration tidak masuk daftar sama sekali. |
| 4 | Output `--print`? | **JSON** — array objek `AuditFinding[]` (lihat §4), konsisten dengan pola `--print` per-subcommand di `docs/id/flags/print.md`. |
| 5 | `zhi audit:functions` dukung `--save`? | **Ya, v1** — hasil audit adalah *data* yang bermakna untuk disimpan (mirip `scan:file` & `doctor`), mengikuti aturan `docs/id/flags/save.md` → `.output/audit-functions.json`. |
| 6 | Exit code `zhi audit:functions`? | **0** bila *tidak ada* temuan `error`. **1 (FAIL)** bila ada minimal 1 temuan `error`. Temuan `warn`/`info`/`ok` saja → exit 0. `--print`/`--save` tidak mengubah exit code (aturan `--print` §2 #4 & `--save` §2 #5). |
| 7 | Apa yang diaudit? | Daftar aturan di §3 — dikelompokkan: konvensi modul, tipe, I/O, penamaan, konstanta. |
| 8 | Apakah ada flag `--fix`? | **Tidak di v1** (lihat §7). `audit:functions` hanya mendiagnosis; perbaiki manual. |
| 9 | Data dari mana? | Dari `.output/scan-file.json` yang dihasilkan `zhi scan:file --ext ts --root src/functions --save`. Jika file belum ada → exit 1 + instruksi. |
| 10 | File mana yang **tidak** diaudit? | `src/functions/output-dir.ts` & `src/functions/log.ts` (yang memang mengandung I/O fs write) — aturan "no I/O" di `src/functions/` mengasumsikan fungsi *pure*; I/O fs write di `log.ts` & `output-dir.ts` adalah pengecualian yang sudah didokumentasikan di `doctor.md` §5 catatan. |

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

- `src/functions/output-dir.ts` & `src/functions/log.ts` — pengecualian
  I/O write (sudah didokumentasikan di `doctor.md` §5).
- Parsing AST (v2, lihat §7).
- Deteksi siklus import antar file `src/functions/` (v2).

## 4. Bentuk Output

### Prasyarat: input JSON

`audit:functions` membaca daftar file dari `.output/scan-file.json`
(digenerate oleh `zhi scan:file`). Jika file tidak ada:

```
[zhi audit:functions] .output/scan-file.json not found.
  Run: zhi scan:file --ext ts --root src/functions --save
zhi audit:functions: cannot start — missing input data.
```
Exit code: **1** (FAIL).

**Membaca path dari JSON.** Setiap string di `.output/scan-file.json` adalah
path relatif terhadap `--root` yang dipakai saat `scan:file` dijalankan
(bukan terhadap root project). Ini terverifikasi langsung:

```jsonc
// .output/scan-file.json
// (dibuat oleh: zhi scan:file --ext ts --root src/functions --save)
["doctor-checks.ts", "ensure-zhi-dir.ts", "log.ts", "output-dir.ts", "parse-flags.ts", "scan.ts"]
```

Perhatikan: **tanpa** prefix `src/functions/` — path relatif terhadap
`--root`, bukan root project.

**Konsekuensi desain.** `audit:functions` tidak bisa membaca path dari
JSON secara langsung sebagai path absolut. Ia harus:

1. Tahu secara internal bahwa input ini dihasilkan dengan `--root src/functions`.
2. Membangun path target = `src/functions/` + tiap string di JSON.
3. Validasi: hanya terima string yang **tidak mengandung `/`** (nama file
   flat, tanpa subfolder). String dengan `/` (mis. dari `--root .` yang
   menghasilkan `src/functions/scan.ts`) ditolak dengan pesan stderr.

```
[zhi audit:functions] .output/scan-file.json tidak sesuai harapan.
  Ditemukan path bersubsisi: "src/functions/scan.ts"
  (expected flat file names from --root src/functions;
   run: zhi scan:file --ext ts --root src/functions --save)
```
Exit code: **1** (FAIL).

Jika validasi lolos → tiap nama file di-prefiks `src/functions/` dan
diproses sebagai target audit:

```
src/functions/doctor-checks.ts
src/functions/ensure-zhi-dir.ts
src/functions/log.ts
src/functions/output-dir.ts
src/functions/parse-flags.ts
src/functions/scan.ts
```

Jika JSON berisi 0 entri → 0 file diaudit, exit 0, pesan stderr:
`[zhi audit:functions] 0 files from .output/scan-file.json (nothing to audit)`.

### Default (teks)

Satu baris per **function** (unit audit, lihat §1), format:

```
  [ok]    src/functions/doctor-checks.ts · runDoctorChecks
          import-extensions, no-any, no-ts-ignore, jsdoc
  [warn]  src/functions/scan.ts · scanFiles
          fs-read-only (readFileSync, statSync)
  [error] src/functions/bad-module.ts · doThing
          any-type: "x: any" at line 42
----------------------------------------
  12 ok · 3 warn · 1 error · 2 info
zhi audit:functions: 1 violation found in 8 functions across 5 files.
```

- Prefix bracket 4 kolom rata (`[ok]`, `[warn]`, `[error]`, `[info]`) —
  siap di-grep dengan `^\s*\[error\]` untuk pelanggaran.
- Baris pertama per temuan = `path relatif file · nama function`
  (dipisah `·`). Baris kedua = daftar aturan yang dipicu
  (comma-separated, stable order).
- File **tanpa function declaration tidak muncul** di daftar (lihat §1) —
  konklusinya menghitung function, bukan file.
- Baris ringkasan + konklusi di akhir.
- **stdout** hanya berisi daftar temuan (bersih); pesan konklusi juga ke
  stdout, stderr untuk error fatal bila tak bisa mulai sama sekali.

### Dukungan flag `--print` & `--save`

| Flag | Berfungsi di `zhi audit:functions`? | Efek |
|---|---|---|
| `--print` | Ya | stdout diganti array JSON `AuditFinding[]` |
| `--save` | Ya | hasil JSON (identik `--print`) ditulis ke `.output/audit-functions.json`, overwrite |

**Parser lokal.** Sesuai keputusan per-subcommand di `print.md` §3 dan
`save.md` §3, kedua flag di-parse oleh parser lokal `zhi audit:functions`
(`parseAuditFunctionsArgs`), **bukan** oleh `parse-flags.ts` global.
Konsekuensi: `zhi --print audit:functions` / `zhi --save audit:functions`
(flag di depan subcommand) → exit 2 (USAGE), flag tidak dikenal di level
global — perilaku yang sama seperti `--print` sejak Fix #1.

**Matriks kombinasi.**

| Kombinasi | stdout | `.output/audit-functions.json` | stderr | exit |
|---|---|---|---|---|
| (tanpa flag) | daftar temuan teks | — | — | 0 / 1* |
| `--print` | JSON | — | — | 0 / 1* |
| `--save` | daftar temuan teks | ditulis | `[zhi audit:functions] saved .output/audit-functions.json (N findings)` | 0 / 1* |
| `--print --save` | JSON (≡ isi file) | ditulis | pesan saved | 0 / 1* |

\* Exit code ditentukan hasil temuan (§2 keputusan #6: ada `error` → 1,
`warn`/`info`/`ok` → 0) dan **tidak dipengaruhi** oleh flag (aturan global
`--print` §2 #4, `--save` §2 #5).

**Aturan channel** (mengikuti `print.md` §4 & `save.md` §4):

- Saat `--print`, stdout 100% `JSON.parse()`-able — tidak ada prefix
  `[zhi audit:functions]` atau baris lain yang tercampur.
- Saat default (teks), pesan sukses `--save` tetap ke **stderr**; stdout
  hanya berisi baris-per-temuan + ringkasan.
- Kegagalan `--save` (error filesystem, tak ada project root) → exit 1
  (FAIL), pesan ke stderr; daftar temuan tetap dicetak sesuai flag yang ada.

**Flag tak dikenal.** Flag di luar `--print`/`--save` (mis. `--json`,
`--fix`, `--ast`) masuk `unknown` → exit 2 (USAGE), dengan pesan:

```
[zhi audit:functions] Unknown option(s): <…>
  Usage: zhi audit:functions [--print] [--save]
```

### `--print` (JSON)

Array objek, satu entri per **function**, bentuknya:

```json
[
  { "file": "src/functions/scan.ts", "function": "scanFiles", "status": "ok", "rules": ["import-extensions", "no-any", "no-ts-ignore"], "details": [] },
  { "file": "src/functions/bad-module.ts", "function": "doThing", "status": "error", "rules": ["no-any"], "details": [{ "rule": "no-any", "line": 42, "snippet": "x: any" }] }
]
```

| Field | Tipe | Keterangan |
|---|---|---|
| `file` | `string` | Path relatif file (dari root project) |
| `function` | `string` | Nama function di file ini (unit audit). Ada minimal 1 entri per file yang punya function. |
| `status` | `"ok" \| "warn" \| "error" \| "info"` | Hasil audit function ini |
| `rules` | `string[]` | Daftar aturan yang dipicu (slug stabil, untuk diff oleh agen/CI) |
| `details` | `Array<{ rule, line, snippet }>` | Detail per-temuan. Default `[]` (kosong bila status `ok` atau tidak ada detail). |

**Aturan berbasis file** (mis. `file-kebab-case`, `import-extensions`)
dilaporkan sekali per file — di entri function **pertama** file tersebut
(order stabel = urutan deklarasi di source). Function lain di file yang
sama tidak menduplikasi temuan aturan-file; mereka hanya membawa
aturan yang relevan dengan scope-nya sendiri.

JSON dicetak `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`).

### `--save`

Menulis isi JSON yang sama ke `.output/audit-functions.json` (nama tetap,
overwrite; aturan `save.md` §4), pesan sukses ke stderr.

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/cli/commands/audit-functions.ts` (baru) | Handler: `parseAuditFunctionsArgs` (mengenal `--print`, `--save`) + `runAuditFunctions()` + `handleAuditFunctions(argv): Promise<ExitCode>`. Pola sama dengan `doctor.ts`. Handler memuat loop per-function: untuk tiap target, panggil `extractFunctions(content)` → untuk tiap function yang ditemukan, buat satu `AuditFinding` (field `function` = nama-nya); aturan berbasis file ditempelkan ke temuan function pertama. |
| `src/types/audit.ts` (baru) | `type AuditStatus = "ok" \| "warn" \| "error" \| "info"`; `interface AuditFinding { file, function, status, rules, details }`; `interface AuditFunctionsFlags { print, save, unknown }`. `details` default `[]` (bukan optional). Field `function` = nama function (unit audit, lihat §1). |
| `src/functions/audit-rules.ts` (baru) | Kumpulan aturan sebagai fungsi pure-per-aturan. Dua scope: (a) **per-function** — menerima nama function + slice baris function-nya (baris deklarasi → akhir blok), dipakai aturan tipe/I/O/penamaan/dokumentasi/state; (b) **per-file** — menerima isi file utuh, dipakai aturan konvensi modul & konstanta. Masing-masing aturan terisolasi agar mudah diuji & ditambah. Aturan regex-based (v1), siap di-gantikan AST (v2). Fungsi helper `extractFunctions(content): Array<{ name, startLine, endLine, exported }>` memotong slice per-function untuk scope (a). |
| `src/functions/audit-targets.ts` (baru) | Membaca `.output/scan-file.json`, memvalidasi tiap entri adalah nama file flat (tanpa `/`), lalu membangun path target `src/functions/<nama>`. Pengecualian: `log.ts` & `output-dir.ts` (I/O write, di-*skip* dari aturan I/O tapi tetap dilaporkan). Bila file tidak ada → return `{ status: "missing" }`; bila ada entri bersubsisi → return `{ status: "invalid", offending: string[] }`. Handler (`audit-functions.ts`) memetakan `missing`/`invalid` → exit 1 + pesan instruksi. |
| `src/cli/index.ts` | Tambah `case "audit:functions"` → `handleAuditFunctions(subcommandArgs)`. |
| `src/functions/output-dir.ts` | Dipakai untuk `--save` (sudah ada sejak Fix #2). |
| `docs` | Proposal ini + entri `docs/id/flags/print.md`/`save.md` (§4) yang menambahkan `zhi audit:functions` ke tabel subcommand. |

> Catatan: audit membaca isi file `src/functions/*.ts` via `fs.readFileSync`
> (read-only) — sesuai aturan "pure utility, no I/O state" di `src/functions/`
> tetap berlaku karena I/O-nya terbatas fs read-only (mirip `scan.ts` &
> `doctor-checks.ts`). Regex scanning (bukan AST) menjaga dependensi nol
> tambahan.

## 6. Keterbatasan v1

- **Dependensi pada `scan:file`** — `audit:functions` tidak bisa berjalan
  tanpa `.output/scan-file.json`. Jika file tidak ada → exit 1. Jika JSON
  berisi path bersubsisi (bukan flat) → exit 1 (input tidak sesuai
  `--root src/functions`). CI harus menjalankan
  `zhi scan:file --ext ts --root src/functions --save` sebelum
  `audit:functions`. V2: auto-generate fallback (lihat §7).
- **Flat only** — daftar file di `.output/scan-file.json` bergantung pada
  `--root` yang diberikan saat `scan:file` dijalankan; gunakan
  `--root src/functions` agar scope tepat. File di subfolder
  (mis. `src/functions/sub/helper.ts`) ikut tercantum jika ada —
  bila ingin flat-only, filter manual atau upgrade `scan:file` ke
  mendukung `--depth` (v2).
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

- **Auto-generate input** — bila `.output/scan-file.json` tidak ada,
  `audit:functions` menjalankan `scanFiles({ ext: ["ts"], root: "src/functions" })`
  secara internal sebagai fallback (tanpa `--save`), sehingga
  `zhi audit:functions` bisa dijalankan satu-perintah. Flag `--require-scan`
  untuk memaksa prasyarat eksplisit (CI: pastikan `scan:file` sudah
  dijalankan terpisah; tidak auto-generate).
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
- **CI hook**: `zhi audit:functions --print | CI-checker` — exit 1 bila
  ada `error`.
- **`audit:types` & `audit:constants`** — command serupa untuk folder
  `src/types/` & `src/constants/` (aturan berbeda per-folder).

## 8. Definition of Done

- `.output/scan-file.json` tidak ada → exit 1, pesan instruksi
  `zhi scan:file --ext ts --root src/functions --save` dicetak ke
  stderr, tidak ada output lain.
- `.output/scan-file.json` berisi path bersubsisi (mis. dari
  `scan:file --root .`) → exit 1, daftar entri bermasalah dicetak ke
  stderr.
- `zhi audit:functions` (setelah `scan:file --save` dengan
  `--root src/functions`) menjalankan seluruh aturan §3 per function
  di setiap `src/functions/<nama>` yang valid di JSON (unit audit =
  function; lihat §1), cetak daftar teks **satu baris per function**
  dengan prefix status rata, baris ringkasan
  `N ok · N warn · N error · N info`, dan konklusi.
- File yang tidak punya function declaration sama sekali **tidak
  muncul** di daftar temuan (bukan temuan, tidak dilaporkan, tidak
  memengaruhi exit code).
- Exit code `0` bila `error`-nya = 0 (ada `warn`/`info` masih 0);
  exit `1` bila ada minimal 1 `error`.
- `zhi audit:functions --print` menghasilkan array `AuditFinding[]`
  yang 100% `JSON.parse()`-able di stdout.
- `zhi audit:functions --save` menulis `.output/audit-functions.json`
  (isi identik `--print`), pesan sukses di stderr.
- `zhi audit:functions --print --save` → stdout JSON ≡ isi file.
- Tidak ada file di `src/` yang dibuat/diubah oleh `zhi audit:functions`
  (selain `.zhi/log.json` via mekanisme global log, dan
  `.output/audit-functions.json` bila `--save`).
- Function dengan `any` di `src/functions/` → 1 `error` pada entri
  function itu, exit 1.
  Function dengan `readFileSync` (di luar `log.ts`/`output-dir.ts`)
  → 1 `warn`, exit tetap 0.
  File kosong / file tanpa function declaration → tidak muncul di
  daftar sama sekali, exit 0.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
