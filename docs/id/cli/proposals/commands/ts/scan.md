# Proposal: `zhi ts-scan` — File Scanner & Symbol Inventory

> Status: **TERIMPLEMENTASI** — `zhi ts-scan` (mode path list) live
> sejak Fix #2; mode `--symbols` live sejak Fix #7; flag `--folder`
> live sejak Fix #8; suffix nama file `--save` berdasarkan `--folder`
> live sejak Fix #9.
> Update 2026-12-22: **`--symbols` dihapus; detail symbol jadi default
> output.** Flag `--symbols` tidak lagi tersedia — inventaris symbol
> (function/type/constant per file) adalah bentuk output default
> `ts-scan`.
> Update 2026-12-22 (Fix #23): **`--root` & `--paths` dihapus.** Flag
> `--paths` (opt-out ke mode path list) tak lagi tersedia — mode detail
> symbol (`ScanFileJsonOutput`) kini satu-satunya bentuk output
> `ts-scan`. Flag `--root` (scan base flat, jalur lama) juga tak lagi
> tersedia — batasi scan dengan `--folder`.
> Update 2026-12-22 (migrasi): dokumen pindah ke `docs/id/proposals/commands/ts/scan.md`;
> scope fix `{ts,tsx,mts}` — flag `--ext` **dihapus** (set extension
> di-hardcode, tanpa override).
> Dibuat: 2026-12-21. Update: 2026-12-22 (Fix #8 `--folder`,
> Fix #9 suffix `--save`, default symbol detail, hapus `--symbols`,
> hapus `--ext`).
> Update 2026-12-23: **`--file <path>` live** (docs/id/proposals/flags/file.md) —
> single-file scan target, eksklusif dengan `--folder`.

## 1. Ringkasan

`zhi ts-scan` memindai file-file yang sesuai pola di dalam project
berjalan dan menampilkan **inventaris symbol** per file (function,
type, constant) sebagai output default. Extension yang dipindai
dipatok `{ts, tsx, mts}` — hardcode, **tanpa flag `--ext`** (flag ini
dihapus, update 2026-12-22). Hasil dapat ditampilkan sebagai teks
(default) atau JSON (`--print`), sesuai konvensi output dua moda
`zhi-cli`. (Sejak Fix #23, update 2026-12-22: `ts-scan` kini hanya
memiliki **satu** bentuk output — detail symbol; "dua moda" di atas
merujuk pada bentuk teks vs JSON, bukan dua mode output.)

**Bentuk output (satu mode sejak Fix #23):**

- **Mode symbol detail (default, sejak update 2026-12-22)** — output:
  `ScanFileJsonOutput` (objek JSON envelope: `root`, `ext`, `total`,
  `truncated`, `files: ScannedFileSymbols[]`) atau teks blok per file
  (header path + `[fn]`/`[ty]`/`[ct]` + nama + range baris). Dipakai
  oleh `docs/id/proposals/commands/ts/functions.md` §1a sebagai data
  *independen* untuk menghitung call-site tiap function di seluruh
  `src/`, tanpa bergantung `ts-functions` untuk mengisi angka itu
  (lihat §7 v2).

- **Mode path list (opt-out, `--paths`) — dihapus 2026-12-22 (Fix #23).**
  Bentuk output lama: daftar path relatif string, satu per baris (teks)
  atau `string[]` (JSON `--print`). Flag `--paths` tak lagi tersedia —
  bila diberikan → exit 2 (USAGE, flag tak dikenal). Detail symbol kini
  satu-satunya mode output; `zhi ts-functions` kini **wajib** memakai
  `--folder` (input jalur lama `.output/ts-scan-paths.json` dihapus,
  `src/functions/shared/audit-targets.ts` terhapus).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command | `ts-scan` (nama command tunggal, bukan subcommand bertingkat) |
| 2 | Extension | `.ts`, `.tsx`, `.mts` — **di-hardcode** (`DEFAULT_SCAN_EXTS =
                  ["ts", "tsx", "mts"]`), satu set untuk semua scan;
                  tidak ada flag untuk mengubahnya (update 2026-12-22;
                  set diperketat 2026-12-22: `.mjs` tak lagi dipindai). |
| 3 | Extension lain | **Tidak ada** — flag `--ext` dihapus. Argument
                  `--ext` bila diberikan → exit `2` (USAGE, tak
                  dikenal). Cakupan tetap `{ts,tsx,mts}`. |
| 4 | Root scan | CWD secara default (tanpa flag apa pun). `--folder <dir>`
                  untuk membatasi ke subtree (path hasil relatif
                  terhadap project root); bila `--folder` diberikan
                  tanpa nilai, default subtree = `src` (tetap bukan
                  default scan base — scan tetap dari CWD tanpa flag).
                  **Update 2026-12-22 (Fix #23):** `--root <path>`
                  (jalur lama, scan flat di luar project root)
                  **dihapus** — argument `--root` → exit 2 (USAGE,
                  flag tak dikenal); gunakan `--folder` untuk subtree.
                  Detail: `docs/id/proposals/flags/folder.md`. |
| 5 | Output default | **Detail symbol** — teks blok per file (path header +
                  `[fn]`/`[ty]`/`[ct]` + nama + range `[startLine-endLine]`),
                  atau JSON `ScanFileJsonOutput` bila `--print`. Detail
                  symbol adalah bentuk output utama `ts-scan` sejak
                  update 2026-12-22; flag `--symbols` dihapus karena
                  detail sudah jadi default. |
| 6 | Output JSON | `--print`: objek `ScanFileJsonOutput` (envelope
                  `root`/`ext`/`total`/`truncated`/`files`) — mode detail
                  symbol (satu-satunya mode sejak update 2026-12-22;
                  `--paths` dihapus, Fix #23); field `ext` selalu
                  `["ts","tsx","mts"]` (hardcode, update 2026-12-22). |
| 7 | Batas hasil | `--limit <n>` (default tak terbatas); entri terlama?
                  tidak — hanya membatasi total, bukan window temporal.
                  Dipotong setelah sort alfabetis; `total` di envelope
                  selalu angka pre-limit. |
| 8 | Sort | alfabetis (path relatif, case-sensitive) |
| 9 | Follow symlink | Tidak (hindari siklus & keluar dari project) |
| 10 | Exit code | `0` sukses (termasuk 0 hasil), `2` USAGE (argumen
                  salah), `3` ENV_GUARD (root tidak ada / bukan directory) |
| 11 | Mode detail symbol (default) | Mengambil *nama & metadata*
                  function/type/constant per file (regex-based, v1) —
                  bukan call-site cross-file (itu tetap domain
                  `ts-functions`, lihat §7 v2). Output shape:
                  `ScanFileJsonOutput` (envelope `root`/`ext`/`total`/
                  `truncated`/`files`), tiap `files[]` berisi
                  `ScannedFileSymbols` (§4.2). **Ini adalah bentuk
                  default** — user tidak perlu flag tambahan. |
| 12 | Mode path list (opt-out, `--paths`) | **Dihapus 2026-12-22 (Fix #23)** —
                  flag `--paths` tak lagi tersedia (unknown flag → exit 2,
                  USAGE). Bentuk lama: daftar path relatif string (teks)
                  atau `string[]` (JSON `--print`), tanpa symbol — hanya
                  nama file. Dipakai oleh pipeline `ts-functions` jalur
                  lama (input `.output/ts-scan-paths.json`); jalur itu
                  kini dihapus — `ts-functions` wajib `--folder`. Detail
                  symbol adalah satu-satunya mode output. |
| 13 | `--folder <dir>` | Batasi scan ke subtree `dir`; path hasil
                  relatif terhadap **project root** (bukan terhadap `dir`
                  itu sendiri). Default `dir` = `src` bila flag
                  diberikan tanpa nilai. `--root` dihapus 2026-12-22
                  (Fix #23) — tidak ada lagi pasangan flag eksklusif.
                  Detail: `docs/id/proposals/flags/folder.md`. |
| 14 | Apakah `--paths` mengubah exit code? | N/A — `--paths` dihapus
                  2026-12-22 (Fix #23); argument `--paths` → exit 2
                  (USAGE, flag tak dikenal). Exit code lain tetap sesuai
                  #10. |

## 3. Interface CLI

```
zhi ts-scan [options]

Options:
  --folder <dir>  Batasi scan ke subtree folder (default `src` bila flag
                  diberikan tanpa nilai). Path hasil relatif terhadap
                  project root. Lihat docs/id/proposals/flags/folder.md.
  --file <path>   Batasi scan ke satu file spesifik (docs/id/proposals/flags/file.md).
                  Eksklusif dengan `--folder` (keduanya → exit 2 USAGE).
  --limit <n>     Batasi total hasil yang ditampilkan (bilangan bulat ≥ 1).
  --print         Output JSON ke stdout (tanpa teks).
                  Mode detail (default & satu-satunya): `ScanFileJsonOutput`
                  (envelope).
  --save          Simpan output ke `.output/ts-scan*.json`
                  (nama suffix mengikuti `--folder` / `--file`, aturan
                  save.md §4a; update 2026-12-22: basis nama `scan-file` →
                  `ts-scan`, mengikuti rename command Fix #18).
  --include <glob>  (v2, belum diimplementasikan) — filter tambahan berbasis glob.

Extension dipindai: `{ts, tsx, mts}` — hardcode, tidak dapat diubah
(flag `--ext` dihapus, update 2026-12-22). Argumen `--ext` bila
diberikan → exit 2 (USAGE, flag tak dikenal).

Flag `--root <path>` & `--paths` dihapus 2026-12-22 (Fix #23): keduanya
kini flag tak dikenal → exit 2 (USAGE). `--root` (scan base flat jalur
lama) diganti `--folder`; mode path list diganti mode detail symbol
(satu-satunya bentuk output sekarang).
```

### Contoh

```
# Detail symbol (default) — teks blok per file:
$ zhi ts-scan
src/cli/index.ts
  [fn]  ~ main               [31-81]
  [fn]  * printHelp          [102-141]
src/constants/shared/exit-codes.ts
  [ty]  * ExitCode           [19-19]
  [ct]  * ExitCode           [12-17]
...
# (Cek: file .mjs (mis. scripts/postbuild-check.mjs) TIDAK lagi
#  dipindai sejak update 2026-12-22 — DEFAULT_SCAN_EXTS = {ts,tsx,mts};
#  path relatif terhadap CWD/scan base, tanpa prefix src/ bila
#  --folder tak diberikan)

# Detail symbol (default) — JSON envelope:
$ zhi ts-scan --print
{
  "root": ".",
  "ext": ["ts", "tsx", "mts"],
  "total": 46,
  "truncated": false,
  "files": [
    {
      "path": "src/cli/index.ts",
      "functions": [
        { "name": "main", "isAsync": true, "startLine": 31, "endLine": 81 },
        { "name": "printHelp", "exported": true, "startLine": 102, "endLine": 141 }
      ]
    },
    ...
  ]
}
# (total = semua file .ts/.tsx/.mts yang cocok CWD saat ini; file .mjs
#  seperti scripts/postbuild-check.mjs TIDAK ikut — update 2026-12-22.
#  Angka berubah tiap kali struktur repo berubah — contoh di-verify
#  terhadap `node dist/cli/index.js ts-scan --print` per Fix #19)

# --folder batasi subtree + detail symbol:
$ zhi ts-scan --folder src/functions
src/functions/commands/doctor.ts
  [fn]  * runDoctorChecks   [473-513]
  [fn]  * parseDoctorArgs   [530-551]
  [fn]  *~ handleDoctor     [590-643]
  [ty]  * DoctorContext     [22-27]
...

# --folder default (src/) + detail symbol:
$ zhi ts-scan --folder
src/cli/index.ts
  ...
src/functions/commands/ts-scan.ts
  [fn]  *~  scanFiles       [...]
...

# --file: scan satu file spesifik (docs/id/proposals/flags/file.md):
$ zhi ts-scan --file src/constants/commands/ts-scan.ts
src/constants/commands/ts-scan.ts
  [ct]  *  DEFAULT_SCAN_EXTS     [4-8]
  [ct]  *  DEFAULT_SCAN_FOLDER   [10-12]
  [ct]  *  SCAN_IGNORED_DIR_NAMES [48-54]

# --file + --print: envelope dengan root = path file, total = 1:
$ zhi ts-scan --file src/constants/commands/ts-scan.ts --print
{
  "root": "src/constants/commands/ts-scan.ts",
  "ext": ["ts", "tsx", "mts"],
  "total": 1,
  "truncated": false,
  "files": [ { "path": "src/constants/commands/ts-scan.ts", ... } ]
}

# (Mode path list & flag `--paths`/`--root` dihapus 2026-12-22, Fix #23:
#  `zhi ts-scan --paths` maupun `--root x` → exit 2 (USAGE, flag
#  tak dikenal). Detail symbol satu-satunya bentuk output.)
```

## 4. Perilaku & Aturan

1. **Deterministic** — hasil selalu terurut alfabetis path relatif, sehingga
   output dapat di-diff antar-runnning.
2. **Relatif terhadap scan base** — semua path yang ditampilkan relatif
   terhadap `--folder` (subtree, relatif project root, bersubsidi); CWD
   bila `--folder` tidak diberikan. Diawali `./` **tidak** — langsung
   `src/...`, `dist/...`, dsb. (tanpa prefix `./`).
3. **Filter berdasarkan `src/constants/shared/gitignore-entries.ts`** — daftar
   folder/file yang dilewati di-ambil dari konstanta yang sudah ada,
   bukan hard-coded ulang:
   ```ts
   import { GITIGNORE_MANDATORY, GITIGNORE_RECOMMENDED } from
     "../../constants/shared/gitignore-entries.js";
   ```
   Pola yang dipakai = union `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
   (semua `pattern` yang diakhiri `/` atau `*`). Konsekuensi: kalau nanti
   ada entri baru di `gitignore-entries.ts`, `ts-scan` otomatis
   menghormatinya tanpa perlu diubah — satu sumber kebenaran.
   - Saat ini berarti: `node_modules/`, `dist/`, `.output/`, `.zhi/`,
     `.env`, `.env.*`, `*.log` otomatis di-exclude.
   - `.git/` **tidak** ada di `gitignore-entries.ts` (git menangani
     sendiri, tidak perlu di-gitignore oleh project) — tetap
     di-exclude secara eksplisit di `scan.ts` sebagai satu-satunya
     pengecualian, dengan komentar kenapa.
4. **Extension matching** — set `{ts,tsx,mts}` di-hardcode
   (`DEFAULT_SCAN_EXTS`); matching case-insensitive terhadap extension
   (`.TS` dianggap sama dengan `.ts` agar aman di Windows/NTFS).
5. **File, bukan directory** — hanya entry yang `fs.statSync().isFile()`
   benar. Symlink ke file diikutkan; symlink ke directory tidak
   di-follow (lihat #9).
6. **0 hasil = exit 0**, dengan pesan ke stderr: `[zhi ts-scan] (no files matched)`.
   Ini penting: "tidak ada file" bukan kegagalan.
7. **Root tidak valid** (tidak ada / bukan directory) → exit `3`
   (`ENV_GUARD`), pesan ke stderr. (Aturan lama tentang `--root`
   hanya menerima nama directory satu tingkat — nilai berisi
   separator path → exit 2 — tidak berlaku lagi: `--root` sendiri
   dihapus 2026-12-22, Fix #23; argumen `--root` → exit 2 sebagai
   flag tak dikenal; subtree memakai `--folder`.)
8. **Argumen `--ext` tidak dikenal** → exit `2` (`USAGE`) — flag
   `--ext` dihapus (update 2026-12-22); set extension
   `{ts,tsx,mts}` di-hardcode di `DEFAULT_SCAN_EXTS` dan tidak dapat
   di-override dari CLI.
9. **Baca isi file (mode detail symbol, satu-satunya mode)** — mode
   detail membaca isi file untuk mengekstrak nama function/type/
   constant (regex-based, bukan AST — lihat §4.2 "Aturan v1"). File
   yang tidak terbaca di-skip tanpa error. AST parsing adalah
   upgrade v2 (§7).
10. **`--file <path>`** (docs/id/proposals/flags/file.md) — batasi
   scan ke satu file spesifik. Aturan tambahan:
   - `--file` dan `--folder` saling eksklusif — keduanya → `USAGE` (2).
   - `--file ""` atau tanpa nilai → `USAGE` (2).
   - File tidak ada / bukan file / di luar project root → `ENV_GUARD` (3).
   - `--file` menghasilkan `total: 1`, `truncated: false`.
   - `--save` + `--file` → `.output/ts-scan_<basename>.json`
     (basename tanpa extension, contoh: `ts-scan_ts-scan.json`).

### 4.1 Mode yang dihapus (Fix #23)

Flag `--paths` (mode path list opt-out: path relatif satu per baris
(teks) atau `string[]` (JSON `--print`), dipakai sebagai input
pipeline `zhi ts-functions` jalur lama — audit.md §4 Prasyarat)
**dihapus 2026-12-22 (Fix #23)**: bila diberikan → exit 2 (USAGE,
flag tak dikenal). Input jalur lama (`.output/ts-scan-paths.json`)
turut dihapus; `zhi ts-functions` kini **wajib** memakai `--folder`
(`src/functions/shared/audit-targets.ts` terhapus). Detail symbol
(§4.2) kini satu-satunya mode output.

Flag `--root <path>` (scan base flat, jalur lama) juga dihapus
2026-12-22 (Fix #23): argument `--root` → exit 2 (USAGE, flag tak
dikenal); gunakan `--folder` untuk subtree.

### 4.2 Mode detail symbol (default)

Output default `ts-scan` — ekstraksi symbol per file (regex, v1).
Output teks: blok per file (header path + `[fn]`/`[ty]`/`[ct]`
+ nama + range baris). Output JSON (`--print`): objek
`ScanFileJsonOutput` — envelope berisi metadata scan
(`root`, `ext`, `total`, `truncated`) + `files: ScannedFileSymbols[]`
(satu entri per file yang punya minimal 1 symbol terdeteksi; file
tanpa function/type/constant tidak masuk array).

**Tipe output** (`src/types/commands/ts-scan.ts`, mode detail symbol):

```ts
export type SymbolKind = "type" | "interface";

/**
 * Shared metadata for every symbol entry (function, type, or
 * constant): the declaration's name, whether it is `export`ed, and
 * its source-line range (1-based, both endpoints inclusive).
 */
export interface ScannedSymbolBase {
  readonly name: string;
  /** Present only when the declaration carries the `export` keyword. */
  readonly exported?: true;
  /** 1-based line of the declaration. */
  readonly startLine: number;
  /**
   * 1-based line of the declaration's closing delimiter (`}` / `;` /
   * end-of-expression). For single-line declarations, `startLine ===
   * endLine`. Best-effort in v1 (regex, not AST — see §7).
   */
  readonly endLine: number;
}

export interface ScannedFunction extends ScannedSymbolBase {
  /**
   * Present only when the declaration is `async` — either a
   * `async function`/`export async function` declaration or an
   * arrow constant of the form `const f = async (…) => …`.
   */
  readonly isAsync?: true;
  /**
   * Present only when the declaration is an arrow-function constant,
   * e.g. `const f = (x) => …` / `const f = async (x) => …`
   * (top-level, column-0). Function declarations never set this.
   */
  readonly isArrow?: true;
}

export interface ScannedType extends ScannedSymbolBase {
  /** `"type"` for `type X = …`, `"interface"` for `interface X { … }`. */
  readonly kind: SymbolKind;
}

export interface ScannedConstant extends ScannedSymbolBase {
  /**
   * Explicit type annotation text, when present and short (≤ 40 chars).
   * Absent (key omitted) when the constant has no annotation — full
   * type inference is v2/AST (§7).
   */
  readonly inferredType?: string;
}

export interface ScannedFileSymbols {
  /** Path relative to the scan base: the `--folder` value (project-
   *  root-relative, bersubsidi) when `--folder` is used, or CWD when
   *  it is not. */
  readonly path: string;
  /** Present only when at least one function declaration was found. */
  readonly functions?: readonly ScannedFunction[];
  /** Present only when at least one type/interface declaration was found. */
  readonly types?: readonly ScannedType[];
  /** Present only when at least one top-level constant was found. */
  readonly constants?: readonly ScannedConstant[];
}

/**
 * Top-level JSON envelope for `zhi ts-scan --print`
 * (default detail symbol mode).
 * Carries the scan context alongside the per-file symbol inventory so
 * consumers can verify the scan matched the parameters they requested.
 */
export interface ScanFileJsonOutput {
  /** The scan base actually used: the `--folder` value (project-root-
   *  relative, e.g. `"src/functions"`) when `--folder` is given, or
   *  CWD when it is not. Resolved to a project-root-relative path,
   *  same convention as `path` in `ScannedFileSymbols`. */
  readonly root: string;
  /** Always `["ts", "tsx", "mts"]` — the extension set is hardcoded in
   *  `DEFAULT_SCAN_EXTS` (flag `--ext` removed 2026-12-22, decision #2). */
  readonly ext: readonly string[];
  /** Total number of files that matched the scan (before `--limit`). */
  readonly total: number;
  /**
   * `true` when `--limit` was given and the actual match count
   * exceeded it — `files` then contains only the first `limit`
   * entries (stable sort order, §2 #8), and `total` reflects the
   * pre-truncation count.
   */
  readonly truncated: boolean;
  /** Per-file symbol inventory (only files with ≥1 symbol found). */
  readonly files: readonly ScannedFileSymbols[];
}
```

**Field `ScanFileJsonOutput`**

| Field | Tipe | Keterangan |
|---|---|---|
| `root` | `string` | Nilai basis scan yang dipakai: `--folder` (bila diberikan) atau CWD — di-resolve ke path relatif project (konvensi sama dengan `path` di `ScannedFileSymbols`). `--root` (jalur lama) dihapus 2026-12-22 (Fix #23). |
| `ext` | `readonly string[]` | Selalu `["ts","tsx","mts"]` — hardcode dari `DEFAULT_SCAN_EXTS` (keputusan #2, update 2026-12-22: `--ext` dihapus; set diperketat `mjs`→`mts` update 2026-12-22) |
| `total` | `number` | Jumlah file yang cocok dengan scan, **sebelum** `--limit` diterapkan |
| `truncated` | `boolean` | `true` bila `--limit` diberikan dan `total > limit` — `files` hanya berisi `limit` entri pertama (urutan sort stabil, §2 #8) |
| `files` | `readonly ScannedFileSymbols[]` | Inventaris symbol per-file (hanya file dengan ≥1 symbol) |

**Field `ScannedFileSymbols`**

| Field | Keterangan |
|---|---|
| `path` | Path relatif file — relatif terhadap `--folder` (bersubsidi, project-root-relative) atau CWD (tanpa `--folder`) |
| `functions` / `types` / `constants` | Ada hanya bila non-empty (key di-omit — `exactOptionalPropertyTypes`) |

**Field bersama `ScannedSymbolBase`** (diwarisi `ScannedFunction`,
`ScannedType`, `ScannedConstant`)

| Field | Keterangan |
|---|---|
| `name` | Nama symbol |
| `exported` | `true` bila diawali `export` (key di-omit saat tak di-export — `exactOptionalPropertyTypes`) |
| `startLine` | Baris deklarasi (1-based) |
| `endLine` | Baris penutup (`}` / `;` / akhir expression, 1-based); `startLine === endLine` untuk declaration satu baris |

**Field khusus**

| Field | Keterangan |
|---|---|
| `ScannedFunction.isAsync` | `true` bila `async function` / `export async function` **atau** arrow constant `const nama = async (…) => …` |
| `ScannedFunction.isArrow` | `true` hanya untuk bentuk arrow constant; declaration `function` biasa tak pernah `isArrow` |
| `ScannedType.kind` | `"type"` untuk `type Nama = …`, `"interface"` untuk `interface Nama { … }` |
| `ScannedConstant.inferredType` | Isi annotation eksplisit (mis. `string`, `Map<string, X>`) bila ada dan pendek (≤ 40 char); key di-omit bila tanpa annotation (inference penuh = v2/AST, §7) |

**Teks (default, tanpa `--print`)**: satu blok per file, path sebagai
header, lalu satu baris per symbol (prefix `[fn]`/`[ty]`/`[ct]` +
nama, tandai `*` bila exported, `~` bila async (`isAsync`), `=>` bila
arrow (`isArrow`)), diikuti range baris `[startLine-endLine]`:

```
src/functions/commands/ts-scan.ts
  [fn]  *~  scanFiles                         [48-80]
  [fn]  *   extractSymbols                    [278-403]
src/constants/shared/exit-codes.ts
  [ty]  *  ExitCode                          [19-19]
  [ct]  *  ExitCode                          [12-17]
```
# (Catatan: `scanFiles` adalah `async function` → tandai `~`, bukan arrow
#  constant → `=>` tak muncul; `exit-codes.ts` punya dua `ExitCode`
#  (type + const) yang keduanya tercatat — konsisten dengan regex v1
#  yang tak deduplicate antar kategori)

**JSON (`--print`)**: objek `ScanFileJsonOutput` (envelope
`root`/`ext`/`total`/`truncated`/`files`) persis seperti blok tipe di
atas, `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`). Contoh:

```json
{
  "root": "src/functions",
  "ext": ["ts", "tsx", "mts"],
  "total": 15,
  "truncated": false,
  "files": [
    {
      "path": "src/functions/commands/doctor.ts",
      "functions": [
        { "name": "runDoctorChecks", "exported": true, "startLine": 473, "endLine": 513 },
        { "name": "handleDoctor", "exported": true, "isAsync": true, "startLine": 590, "endLine": 643 }
      ],
      "types": [
        { "name": "DoctorContext", "exported": true, "kind": "interface", "startLine": 22, "endLine": 27 }
      ]
    }
  ]
}
```

**Aturan v1 (regex, bukan AST — lihat §7):**
- Hanya **top-level** declaration (kolom-0, anchor `^`) — function/
  constant di dalam function body atau nested expression tidak dihitung
  (konsisten dengan `extractFunctions()` di `audit-rules.ts`, Fix #5).
- `startLine` = baris deklarasi; `endLine` = baris penutup blok
  (`}` / `;` / akhir expression) via brace-walking sederhana (best-effort
  v1, sama pendekatannya dengan `findFunctionEnd()` di
  `audit-rules.ts` — string-literal braces tidak di-tracked penuh).
  Untuk declaration satu baris, `endLine === startLine`.
- **Dua bentuk function** masuk `functions[]`:
  - **Declaration** — `function nama(` / `export (async) function nama(`
    → `isArrow` di-omit.
  - **Arrow constant** — `const nama = (…) => …` /
    `const nama = async (…) => …` / dengan `export` → `isArrow: true`.
    (Ini memperluas cakupan `extractFunctions()` di `audit-rules.ts`
    yang sengaja hanya declaration — lihat keterbatasan §6 dokumen
    tersebut; `ts-scan` (mode detail, default) boleh lebih luas karena tujuannya
    inventaris, bukan audit unit.)
- `export type` / `export interface` dipecah sesuai `kind`; `export
  default` tidak masuk (aturan §3 `ts/functions.md`: tak ada default
  export).
- `inferredType` hanya dari annotation eksplisit di baris deklarasi;
  tidak ada inference silang-file (v2).
- Arrow constant **tanpa nama** (`export const f = () => …` di mana
  `f` bukan identifier valid, atau function expression anonim) tetap
  terdeteksi sebagai `functions[]` dengan nama identifier-nya;
  function expression **anonim** (tak punya nama, mis. argument
  callback) bukan top-level constant sehingga tidak dihitung —
  konsisten dengan "top-level constant" rule di atas.

## 5. Struktur Implementasi

| File | Isi |
|---|---|
| `src/types/commands/ts-scan.ts` | `interface ScanOptions { ext, folder?, limit? }` (hanya opsi yang diteruskan `scanFiles()`; `root` dihapus 2026-12-22, Fix #23; `--root`/`--paths`/`--print`/`--save` — flag tak dikenal atau milik handler `ScanFileFlags`, bukan opsi scan); `type ScanResult = readonly string[]`— kini hanya dipakai internal (`scanFiles()`); tak lagi diekspos ke luar via flag apa pun (mode path list, satu-satunya pemakainya, dihapus 2026-12-22, Fix #23); tipe mode detail symbol (satu-satunya mode): `SymbolKind`, `ScannedSymbolBase`, `ScannedFunction`, `ScannedType`, `ScannedConstant`, `ScannedFileSymbols`, `ScanFileJsonOutput` (§4.2). |
| `src/constants/commands/ts-scan.ts` | `DEFAULT_SCAN_EXTS = ["ts", "tsx", "mts"]` — set extension hardcode (update 2026-12-22: `--ext` dihapus, set tidak dapat diubah dari CLI); `DEFAULT_SCAN_FOLDER = "src"` (default nilai `--folder` tanpa argumen — `docs/id/proposals/flags/folder.md` §5.1); `SCAN_ALWAYS_IGNORED: readonly string[] = [".git"]` — satu-satunya pengecualian di luar `gitignore-entries.ts` (git menangani sendiri, tidak perlu di-gitignore oleh project); `SCAN_IGNORED_DIR_NAMES: ReadonlySet<string>` — union `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED` + `SCAN_ALWAYS_IGNORED` (pattern di-strip ke directory name, file-level pattern di-drop), dibangun sekali saat modul dimuat |
| `src/functions/commands/ts-scan.ts` | `scanFiles(options): Promise<string[]>` (baris 48–80 setelah Fix #19 merge handler) — DFS iteratif (bukan rekursif, hindari stack overflow di tree dalam), filter extension + pola dari `gitignore-entries.ts` + `SCAN_ALWAYS_IGNORED`, sort, limit. `SCAN_IGNORED_DIR_NAMES` dibangun sekali saat modul dimuat (bukan per-panggilan), lalu matching per-segment path (pola berakhir `/` = cocok di level directory mana pun di bawah root; pola `*` = glob sederhana). Helper `extractSymbols(content, relPath): ScannedFileSymbols \| null` (baris 278–403, mode detail symbol, §4.2): regex top-level (kolom-0) untuk — (a) function declaration (`^(?:export\s+)?(?:async\s+)?function\s+NAMA\s*\(`), (b) arrow constant (`^(?:export\s+)?const\s+NAMA\s*=\s*(?:async\s+)?\(`) → masuk `functions[]` dengan `isArrow: true` (`isAsync: true` bila ada `async`), (c) type alias (`^(?:export\s+)?type\s+NAMA`), (d) interface (`^(?:export\s+)?interface\s+NAMA`), (e) constant top-level lain (`^(?:export\s+)?const\s+NAMA\s*(?::\s*annotation)?\s*=` yang **bukan** arrow function → masuk `constants[]`). Anchor kolom-0, konsisten dengan `extractFunctions()` di `audit-rules.ts` (Fix #5), tetapi lebih luas: ikut menangkap arrow constant. Setiap match mengisi `ScannedSymbolBase` (`startLine` = baris match; `endLine` via brace-walking `findBlockEnd` / `findExpressionEnd`, best-effort v1). Handler (mode detail, default) merangkai semua `ScannedFileSymbols[]` + `root`/`ext`/`total`/`truncated` (dari `--limit` vs. jumlah file cocok) menjadi satu objek `ScanFileJsonOutput` sebelum `JSON.stringify` (mode `--print`) atau menulis `.output/ts-scan.json` (bila `--save`, mengikuti pola `save.md` §4; dengan `--folder` → `.output/ts-scan_<folder>.json`; update 2026-12-22: basis nama lama `scan-file` diganti `ts-scan`). |
| `src/functions/commands/ts-scan.ts` (lanjutan, handler di `functions/` sejak Fix #19) | Handler: `parseScanFileArgs(argv)` parse arg khusus `ts-scan` (`--folder` (default `src`), `--file` (single-file target, eksklusif dengan `--folder`), `--limit`, `--print`, `--save`; argumen `--root`/`--paths` → exit 2 sebagai flag tak dikenal, dihapus 2026-12-22, Fix #23; argumen `--ext`/`--symbols` → exit 2, flag dihapus update 2026-12-22), panggil `scanFiles` + `extractSymbols` (selalu — detail symbol satu-satunya mode), output teks/JSON, kembalikan `ExitCode`. Jalur `--file`: direct `fs.statSync` + `fs.readFileSync` (tanpa `scanFiles`), `total: 1`, `truncated: false`, `root` = path relatif file. Helper `scanSaveName(folder)`: bila `--save` + `--folder` aktif, nama file di-suffix: `ts-scan${folderSuffix}.json` (`docs/id/proposals/flags/save.md` §4a); tanpa `--folder` → `ts-scan.json`. Helper `scanFileSaveName(file)`: bila `--save` + `--file` aktif → `ts-scan_<basename>.json` (basename tanpa extension; docs/id/proposals/flags/file.md §9). (Catatan: sejak Fix #19, handler sudah di-merge dari `src/cli/commands/ts-scan.ts` ke `src/functions/commands/ts-scan.ts` — `src/cli/` kini hanya berisi `index.ts`.) |
| `src/cli/index.ts` | Dispatch `ts-scan` (dicatat sebagai satu string, bukan dua arg) |

### Parser subcommand
Beda dari `parse-flags.ts` global, handler `ts-scan` menulis parser
sendiri untuk argumen subcommand — konsisten dengan pola yang sudah
dibangun di `docs/id/proposals/commands/log.md` (setiap subcommand mem-parse
argumennya sendiri, flag global tetap diverifikasi terpisah di
`index.ts`). Flag `--ext` dihapus pada update 2026-12-22 (set extension
`{ts,tsx,mts}` di-hardcode di `DEFAULT_SCAN_EXTS`), sehingga tidak ada
lagi kebutuhan parser nilai + repeatable di subcommand ini.

## 6. Keterbatasan v1

- Filter pakai **konstanta** `GITIGNORE_MANDATORY`/`GITIGNORE_RECOMMENDED`
  (bukan parser `.gitignore` sesungguhnya) — jadi file yang di-gitignore
  secara lokal (via `.git/info/exclude` atau gitignore tambahan di luar
  `gitignore-entries.ts`) tidak ikut terfilter. Ini trade-off: sederhana,
  deterministik, dan selalu selaras dengan daftar wajib di repo.
- Tidak ada paralelisasi I/O — DFS sequensial cukup untuk project skala
  developer (ribuan file, bukan jutaan).
- `--include` glob ditunda ke v2 (butuh library glob atau implementasi
  sendiri; di luar scope v1 untuk menjaga "zero deps baru").
- Tidak ada progress indicator — scan cukup cepat sehingga tidak perlu.
- Mode detail symbol (default) hanya menangkap **top-level** declaration
  (kolom-0) via regex — nested function/constant di dalam body tidak
  masuk. Dua bentuk function yang **diakui**: declaration
  (`function nama(`, `export (async) function`) dan **arrow constant**
  (`const nama = (…) => …` / `const nama = async (…) => …`, dengan atau
  tanpa `export`) — ini memang memperluas cakupan `extractFunctions()`
  di `audit-rules.ts` (yang sengaja hanya declaration, Fix #5);
  perbedaannya di-dokumentasikan di §4.2 "Aturan v1". Function
  expression **anonim** (tanpa nama) tetap tidak dihitung.
  `inferredType` hanya dari annotation eksplisit, tanpa inference
  silang-file (v2, lihat §7).
- Mode detail symbol membaca isi file (`fs.readFileSync`) — untuk
  project besar dengan banyak file, overhead I/O meningkat.
  (Mode `--paths` path list — satu-satunya mode yang tak membaca isi
  file — dihapus 2026-12-22, Fix #23; kini detail symbol satu-satunya
  mode, jadi setiap scan selalu membaca isi file yang cocok.)

## 7. Arah v2 (catatan, bukan komitmen)

- `--include <glob>` / `--exclude <glob>` (filter berbasis pattern,
  kompatibel `**/`).
- Opsi `--ast` untuk memindai isi file (mis. ekstrak export/import,
  pakai `typescript` API yang sudah ada di devDependencies). Upgrade ini
  juga menangkap nested function/arrow, dan mengisi `inferredType`
  melalui type-checker (bukan hanya annotation eksplisit).
- **Call-site analysis** — `ts-scan` (mode detail, default) saat ini
  hanya inventaris *nama & metadata*; menghitung call-site tiap
  function di seluruh `src/` (angka kolom "Dipakai di" di
  `docs/id/proposals/commands/ts/functions.md` §1a) masih dilakukan oleh
  `zhi ts-functions` (v1, grep-based, §7 v2 di audit.md). Target
  v2: `ts-scan` mengambil alih itu, dan `ts-functions` hanya
  mengonsumsi `ScannedFileSymbols[]` (satu sumber kebenaran, tanpa
  duplikasi regex di dua command).
- Integrasi dengan `zhi vcs`: `zhi vcs` bisa memakai `scanFiles()` untuk
  mengetahui file mana yang perlu di-classify.

## 8. Definition of Done

### Mode detail symbol (default, tanpa flag)

- `zhi ts-scan` (tanpa arg) menampilkan inventaris symbol per file —
  blok teks (header path + `[fn]`/`[ty]`/`[ct]` + nama + range),
  terurut alfabetis, exit 0. File tanpa symbol sama sekali tidak muncul.
- `zhi ts-scan --ext js` → exit 2 (USAGE) — flag `--ext` dihapus
  (update 2026-12-22); set extension `{ts,tsx,mts}` hardcode. File
  `.mjs` (mis. `scripts/*.mjs`) **tidak** lagi dipindai — update
  2026-12-22: set diperketat dari `{ts,tsx,mjs}` ke `{ts,tsx,mts}`.
- `zhi ts-scan --print` menghasilkan objek `ScanFileJsonOutput`
  valid `JSON.parse()` — envelope `root`/`ext`/`total`/`truncated`/
  `files[]`, stdout 100% JSON.
- `zhi ts-scan --limit 3` menghasilkan ≤ 3 file di output
  (mode detail: `ScanFileJsonOutput` tidak berlaku di mode teks;
  teks hanya menampilkan 3 blok file pertama).
- `zhi ts-scan --folder src/functions` menghasilkan blok teks per
  file di subtree `src/functions/`, envelope `root` = `src/functions`
  (bila `--print`).
- `zhi ts-scan --folder` (default `src`) → path bersubsidi
  `src/...` di blok teks, exit 0.
- Semua pola di `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
  (`node_modules/`, `dist/`, `.output/`, `.zhi/`, `.env`, `.env.*`,
  `*.log`) serta `.git/` tidak pernah muncul di hasil.
- `zhi ts-scan --folder src/nonexistent` → exit 3 (ENV_GUARD).
- `zhi ts-scan --root x` → exit 2 (USAGE) — `--root` tak dikenal lagi
  (dihapus 2026-12-22, Fix #23); pakai `--folder` untuk subtree.
- `zhi ts-scan --paths` → exit 2 (USAGE) — `--paths` tak dikenal lagi
  (dihapus 2026-12-22, Fix #23); detail symbol satu-satunya mode output.
- `zhi ts-scan --folder src/functions --save` →
  `.output/ts-scan_src_functions.json` berisi `ScanFileJsonOutput`
  (Fix #9; basis nama `ts-scan`, update 2026-12-22 — sebelumnya
  `scan-file`).
- `zhi ts-scan --folder --save` → `.output/ts-scan_src.json`
  (default `src`).
- `zhi ts-scan --save` (tanpa `--folder`) →
  `.output/ts-scan.json` berisi `ScanFileJsonOutput`.
- `zhi ts-scan --file src/constants/commands/ts-scan.ts` → blok teks
  1 file, `total: 1`, `truncated: false`, exit 0
  (docs/id/proposals/flags/file.md).
- `zhi ts-scan --file src/constants/commands/ts-scan.ts --print` →
  `ScanFileJsonOutput` dengan `root` = `"src/constants/commands/ts-scan.ts"`,
  `files.length <= 1`.
- `zhi ts-scan --file src/nonexistent.ts` → exit 3 (ENV_GUARD),
  pesan `[zhi ts-scan] file does not exist: ...`.
- `zhi ts-scan --file src` → exit 3 (ENV_GUARD),
  pesan `[zhi ts-scan] src is not a file`.
- `zhi ts-scan --file src/x.ts --folder src` → exit 2 (USAGE),
  pesan `[zhi ts-scan] --file and --folder are mutually exclusive`.
- `zhi ts-scan --file ""` → exit 2 (USAGE).
- `zhi ts-scan --file src/constants/commands/ts-scan.ts --save` →
  `.output/ts-scan_ts-scan.json`, exit 0.
- `zhi ts-scan --ext x` → exit 2 (USAGE) — flag tak dikenal sejak
  update 2026-12-22 (`--ext` dihapus; extension `{ts,tsx,mts}`
  hardcode).
- `zhi ts-scan --symbols` → exit 2 (USAGE) — `--symbols` tidak
  dikenali sejak update 2026-12-22 (flag dihapus; detail sudah default).
- Arrow constant top-level (mis. `export const f = () => …`) **harus**
  muncul di `functions[]` dengan `isArrow: true`
  (`export const zz = async () => 0;` → `isArrow: true`
  **dan** `isAsync: true`).
- Function declaration biasa **tidak** pernah mendapat `isArrow`
  (key di-omit, bukan `false`).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

### Mode yang dihapus (Fix #23)

Flag `--paths` (mode path list) & `--root` (scan base flat)
**dihapus 2026-12-22 (Fix #23)** — keduanya kini flag tak dikenal.
Test case:

- `zhi ts-scan --root x` → exit 2 (USAGE) — `--root` tak dikenal
  lagi; batasi scan dengan `--folder`.
- `zhi ts-scan --paths` → exit 2 (USAGE) — `--paths` tak dikenal
  lagi; detail symbol satu-satunya mode output.
- `zhi ts-scan --root --folder src` → exit 2 (USAGE) — `--root`
  tak dikenal (pasangan eksklusif lama tak ada lagi).
- `zhi ts-scan --folder src/nonexistent` → exit 3 (ENV_GUARD) —
  perilaku `--folder` tetap sesuai DoD di atas.
