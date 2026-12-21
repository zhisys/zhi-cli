# Proposal: `zhi scan:file` — File Scanner & Symbol Inventory

> Status: **TERIMPLEMENTASI** — `zhi scan:file` (mode path list) live
> sejak Fix #2; mode `--symbols` live sejak Fix #7; flag `--folder`
> live sejak Fix #8; suffix nama file `--save` berdasarkan `--folder`
> live sejak Fix #9.
> Update 2026-12-22: **`--symbols` dihapus; detail symbol jadi default
> output.** Flag `--symbols` tidak lagi tersedia — inventaris symbol
> (function/type/constant per file) adalah bentuk output default
> `scan:file`. Mode path list (hanya daftar path) tetap tersedia via
> flag `--paths` (opt-out ke bentuk ringkas).
> Update 2026-12-22 (migrasi): dokumen pindah ke `docs/id/commands/ts/scan.md`;
> scope fix `{ts,tsx,mjs}` — flag `--ext` **dihapus** (set extension
> di-hardcode, tanpa override).
> Dibuat: 2026-12-21. Update: 2026-12-22 (Fix #8 `--folder`,
> Fix #9 suffix `--save`, default symbol detail, hapus `--symbols`,
> hapus `--ext`).

## 1. Ringkasan

`zhi scan:file` memindai file-file yang sesuai pola di dalam project
berjalan dan menampilkan **inventaris symbol** per file (function,
type, constant) sebagai output default. Extension yang dipindai
dipatok `{ts, tsx, mjs}` — hardcode, **tanpa flag `--ext`** (flag ini
dihapus, update 2026-12-22). Hasil dapat ditampilkan sebagai teks
(default) atau JSON (`--print`), sesuai konvensi output dua moda
`zhi-cli`.

**Dua bentuk output:**

- **Mode symbol detail (default, sejak update 2026-12-22)** — output:
  `ScanFileJsonOutput` (objek JSON envelope: `root`, `ext`, `total`,
  `truncated`, `files: ScannedFileSymbols[]`) atau teks blok per file
  (header path + `[fn]`/`[ty]`/`[ct]` + nama + range baris). Dipakai
  oleh `docs/id/commands/ts/functions.md` §1a sebagai data
  *independen* untuk menghitung call-site tiap function di seluruh
  `src/`, tanpa bergantung `audit:functions` untuk mengisi angka itu
  (lihat §7 v2).

- **Mode path list (opt-out, `--paths`)** — output: daftar path relatif
  string, satu per baris (teks) atau `string[]` (JSON `--print`).
  Dipakai sebagai input pipeline `zhi audit:functions` jalur lama
  (audit.md §1, §4 Prasyarat). Flag `--paths` adalah *opt-out*:
  bila diberikan, output kembali ke bentuk ringkas path-list.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command | `scan:file` (nama command tunggal, bukan subcommand bertingkat) |
| 2 | Extension | `.ts`, `.tsx`, `.mjs` — **di-hardcode** (`DEFAULT_SCAN_EXTS =
                  ["ts", "tsx", "mjs"]`), satu set untuk semua scan;
                  tidak ada flag untuk mengubahnya (update 2026-12-22). |
| 3 | Extension lain | **Tidak ada** — flag `--ext` dihapus. Argument
                  `--ext` bila diberikan → exit `2` (USAGE, tak
                  dikenal). Cakupan tetap `{ts,tsx,mjs}`. |
| 4 | Root scan | CWD secara default; `--folder <dir>` untuk membatasi ke subtree
                  (path hasil relatif terhadap project root, default `src`
                  bila flag tanpa nilai). `--root <path>` masih tersedia
                  untuk scan di luar project root (jalur lama, jalur
                  flat). Kedua flag saling eksklusif — keduanya → USAGE 2.
                  Detail: `docs/id/flags/folder.md`. |
| 5 | Output default | **Detail symbol** — teks blok per file (path header +
                  `[fn]`/`[ty]`/`[ct]` + nama + range `[startLine-endLine]`),
                  atau JSON `ScanFileJsonOutput` bila `--print`. Detail
                  symbol adalah bentuk output utama `scan:file` sejak
                  update 2026-12-22; flag `--symbols` dihapus karena
                  detail sudah jadi default. |
| 6 | Output JSON | `--print`: objek `ScanFileJsonOutput` (envelope
                  `root`/`ext`/`total`/`truncated`/`files`) — mode detail
                  symbol (default); field `ext` selalu `["ts","tsx","mjs"]`
                  (hardcode, update 2026-12-22). `--paths --print`: array
                  `string[]` (path relatif) — mode path list (opt-out). |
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
                  `audit:functions`, lihat §7 v2). Output shape:
                  `ScanFileJsonOutput` (envelope `root`/`ext`/`total`/
                  `truncated`/`files`), tiap `files[]` berisi
                  `ScannedFileSymbols` (§4.2). **Ini adalah bentuk
                  default** — user tidak perlu flag tambahan. |
| 12 | Mode path list (opt-out, `--paths`) | Flag `--paths`
                  mengembalikan output ke bentuk ringkas: daftar path
                  relatif string (teks) atau `string[]` (JSON `--print`).
                  Dipakai oleh pipeline `audit:functions` jalur lama
                  (input `.output/scan-file.json`). Tidak memuat symbol
                  — hanya nama file. `--paths` + `--print` →
                  `string[]` JSON; `--paths` tanpa `--print` → teks
                  satu baris per path. |
| 13 | `--folder <dir>` | Batasi scan ke subtree `dir`; path hasil
                  relatif terhadap **project root** (bukan terhadap `dir`
                  itu sendiri). Default `dir` = `src` bila flag
                  diberikan tanpa nilai. Saling eksklusif dengan
                  `--root` (keduanya → USAGE 2). Detail:
                  `docs/id/flags/folder.md`. |
| 14 | Apakah `--paths` mengubah exit code? | Tidak — tetap `0` bila
                  scan sukses (termasuk 0 file), `2`/`3` sesuai #10. |

## 3. Interface CLI

```
zhi scan:file [options]

Options:
  --folder <dir>  Batasi scan ke subtree folder (default `src` bila flag
                  diberikan tanpa nilai). Path hasil relatif terhadap
                  project root. Saling eksklusif dengan `--root`.
                  Lihat docs/id/flags/folder.md.
  --root <path>   Root directory untuk scan di luar project root (jalur
                  lama; flat, relatif terhadap `--root`). Saling
                  eksklusif dengan `--folder`. Default: CWD.
  --limit <n>     Batasi total hasil yang ditampilkan (bilangan bulat ≥ 1).
  --paths         Output mode path list (ringkas, hanya daftar path).
                  Default: mode detail symbol (function/type/constant per
                  file). `--paths` + `--print` → `string[]` JSON;
                  `--paths` tanpa `--print` → teks satu baris per path.
  --print         Output JSON ke stdout (tanpa teks).
                  Mode detail (default): `ScanFileJsonOutput` (envelope).
                  Mode `--paths`: `string[]` (array path relatif).
  --save          Simpan output ke `.output/scan-file*.json`
                  (nama suffix mengikuti `--folder`, aturan save.md §4a).
  --include <glob>  (v2, belum diimplementasikan) — filter tambahan berbasis glob.

Extension dipindai: `{ts, tsx, mjs}` — hardcode, tidak dapat diubah
(flag `--ext` dihapus, update 2026-12-22). Argumen `--ext` bila
diberikan → exit 2 (USAGE, flag tak dikenal).
```

### Contoh

```
# Detail symbol (default) — teks blok per file:
$ zhi scan:file
src/cli/index.ts
  [fn]  * parseFlags          [5-22]
  [fn]  * dispatch            [24-68]
src/cli/commands/audit-functions.ts
  [fn]  * parseAuditFunctionsArgs   [28-51]
  [fn]  *~=> handleAuditFunctions   [114-223]
src/constants/core/exit-codes.ts
  [ct]  * ExitCode           [3-8]
...

# Detail symbol (default) — JSON envelope:
$ zhi scan:file --print
{
  "root": ".",
  "ext": ["ts", "tsx", "mjs"],
  "total": 35,
  "truncated": false,
  "files": [
    {
      "path": "src/cli/index.ts",
      "functions": [
        { "name": "parseFlags", "exported": true, "startLine": 5, "endLine": 22 },
        { "name": "dispatch", "exported": true, "isAsync": true, "startLine": 24, "endLine": 68 }
      ]
    },
    ...
  ]
}

# Mode path list (opt-out) — hanya daftar path:
$ zhi scan:file --paths
src/cli/index.ts
src/cli/commands/audit-functions.ts
src/constants/core/exit-codes.ts
...

# Mode path list + JSON:
$ zhi scan:file --paths --print
["src/cli/index.ts", "src/cli/commands/audit-functions.ts", ...]

# --folder batasi subtree + detail symbol:
$ zhi scan:file --folder src/functions
src/functions/commands/audit-rules.ts
  [fn]  * auditFile         [55-140]
  [fn]  * extractFunctions  [106-130]
...

# --folder default (src/) + --paths:
$ zhi scan:file --folder --paths
src/cli/index.ts
src/functions/commands/scan-file.ts
...
```

## 4. Perilaku & Aturan

1. **Deterministic** — hasil selalu terurut alfabetis path relatif, sehingga
   output dapat di-diff antar-runnning.
2. **Relatif terhadap scan base** — semua path yang ditampilkan relatif
   terhadap `--folder` (subtree, relatif project root, bersubsidi) atau
   `--root` (jalur lama, flat, relatif terhadap `--root`); CWD bila
   keduanya tidak diberikan. Diawali `./` **tidak** — langsung `src/...`,
   `dist/...`, dsb. (tanpa prefix `./`).
3. **Filter berdasarkan `src/constants/core/gitignore-entries.ts`** — daftar
   folder/file yang dilewati di-ambil dari konstanta yang sudah ada,
   bukan hard-coded ulang:
   ```ts
   import { GITIGNORE_MANDATORY, GITIGNORE_RECOMMENDED } from
     "../../constants/gitignore-entries.js";
   ```
   Pola yang dipakai = union `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
   (semua `pattern` yang diakhiri `/` atau `*`). Konsekuensi: kalau nanti
   ada entri baru di `gitignore-entries.ts`, `scan:file` otomatis
   menghormatinya tanpa perlu diubah — satu sumber kebenaran.
   - Saat ini berarti: `node_modules/`, `dist/`, `.output/`, `.zhi/`,
     `.env`, `.env.*`, `*.log` otomatis di-exclude.
   - `.git/` **tidak** ada di `gitignore-entries.ts` (git menangani
     sendiri, tidak perlu di-gitignore oleh project) — tetap
     di-exclude secara eksplisit di `scan.ts` sebagai satu-satunya
     pengecualian, dengan komentar kenapa.
4. **Extension matching** — set `{ts,tsx,mjs}` di-hardcode
   (`DEFAULT_SCAN_EXTS`); matching case-insensitive terhadap extension
   (`.TS` dianggap sama dengan `.ts` agar aman di Windows/NTFS).
5. **File, bukan directory** — hanya entry yang `fs.statSync().isFile()`
   benar. Symlink ke file diikutkan; symlink ke directory tidak
   di-follow (lihat #9).
6. **0 hasil = exit 0**, dengan pesan ke stderr: `[zhi scan:file] (no files matched)`.
   Ini penting: "tidak ada file" bukan kegagalan.
7. **Root tidak valid** (tidak ada / bukan directory) → exit `3`
   (`ENV_GUARD`), pesan ke stderr.
8. **Argumen `--ext` tidak dikenal** → exit `2` (`USAGE`) — flag
   `--ext` dihapus (update 2026-12-22); set extension
   `{ts,tsx,mjs}` di-hardcode di `DEFAULT_SCAN_EXTS` dan tidak dapat
   di-override dari CLI.
9. **Baca isi file (mode detail symbol, default)** — mode detail
   membaca isi file untuk mengekstrak nama function/type/constant
   (regex-based, bukan AST — lihat §4.2 "Aturan v1"). File yang
   tidak terbaca di-skip tanpa error. Mode `--paths` (path list)
   **tidak** membaca isi file — hanya nama & stat.
   AST parsing adalah upgrade v2 (§7).

### 4.1 Mode path list (opt-out, `--paths`)

Flag `--paths` mengembalikan output ke bentuk ringkas: path relatif
satu per baris (teks) atau `string[]` (JSON `--print`). Dipakai
sebagai input pipeline `zhi audit:functions` jalur lama
(audit.md §4 Prasyarat) — input-nya adalah *nama file* flat,
bukan symbol.

Bila `--paths` tidak diberikan, output default adalah mode detail
symbol (§4.2).

### 4.2 Mode detail symbol (default)

Output default `scan:file` — ekstraksi symbol per file (regex, v1).
Output teks: blok per file (header path + `[fn]`/`[ty]`/`[ct]`
+ nama + range baris). Output JSON (`--print`): objek
`ScanFileJsonOutput` — envelope berisi metadata scan
(`root`, `ext`, `total`, `truncated`) + `files: ScannedFileSymbols[]`
(satu entri per file yang punya minimal 1 symbol terdeteksi; file
tanpa function/type/constant tidak masuk array).

**Tipe output** (`src/types/core/scan.ts`, mode detail symbol):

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
  /** Path relative to `--folder` (project-root-relative, bersubsidi)
   *  when `--folder` is used; relative to `--root` in legacy mode.
   *  Same convention as path-list mode. */
  readonly path: string;
  /** Present only when at least one function declaration was found. */
  readonly functions?: readonly ScannedFunction[];
  /** Present only when at least one type/interface declaration was found. */
  readonly types?: readonly ScannedType[];
  /** Present only when at least one top-level constant was found. */
  readonly constants?: readonly ScannedConstant[];
}

/**
 * Top-level JSON envelope for `zhi scan:file --print`
 * (default detail symbol mode).
 * Carries the scan context alongside the per-file symbol inventory so
 * consumers can verify the scan matched the parameters they requested.
 */
export interface ScanFileJsonOutput {
  /** The scan base actually used: the `--folder` value (project-root-
   *  relative, e.g. `"src/functions"`) when `--folder` is given, or
   *  the `--root` value / CWD in legacy mode. Resolved to a
   *  project-root-relative path, same convention as `path` in
   *  `ScannedFileSymbols`. */
  readonly root: string;
  /** The `--ext` values actually used (default `["ts", "tsx"]` when
   *  the flag was not given). */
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
| `root` | `string` | Nilai basis scan yang dipakai: `--folder` (bila diberikan), `--root` (jalur lama), atau CWD — di-resolve ke path relatif project (konvensi sama dengan `path` di `ScannedFileSymbols`) |
| `ext` | `readonly string[]` | Selalu `["ts","tsx","mjs"]` — hardcode dari `DEFAULT_SCAN_EXTS` (keputusan #2, update 2026-12-22: `--ext` dihapus) |
| `total` | `number` | Jumlah file yang cocok dengan scan, **sebelum** `--limit` diterapkan |
| `truncated` | `boolean` | `true` bila `--limit` diberikan dan `total > limit` — `files` hanya berisi `limit` entri pertama (urutan sort stabil, §2 #8) |
| `files` | `readonly ScannedFileSymbols[]` | Inventaris symbol per-file (hanya file dengan ≥1 symbol) |

**Field `ScannedFileSymbols`**

| Field | Keterangan |
|---|---|
| `path` | Path relatif file — relatif terhadap `--folder` (bersubsidi, project-root-relative) atau `--root` (jalur lama, flat) |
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
src/functions/commands/scan-file.ts
  [ty]  * ScanOptions        [12-14]
  [ty]  * ScanResult         [16-17]
  [fn]  *~ scanFiles         [22-58]
src/cli/commands/audit-functions.ts
  [fn]  * parseAuditFunctionsArgs   [26-49]
  [fn]  *~=> handleAuditFunctions   [83-188]
src/constants/core/exit-codes.ts
  [ct]  * ExitCode           [3-8]
```

**JSON (`--print`)**: objek `ScanFileJsonOutput` (envelope
`root`/`ext`/`total`/`truncated`/`files`) persis seperti blok tipe di
atas, `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`). Contoh:

```json
{
  "root": "src/functions",
  "ext": ["ts", "tsx", "mjs"],
  "total": 8,
  "truncated": false,
  "files": [
    {
      "path": "src/functions/commands/scan-file.ts",
      "types": [
        { "name": "ScanOptions", "exported": true, "kind": "type", "startLine": 12, "endLine": 14 },
        { "name": "ScanResult",  "exported": true, "kind": "type", "startLine": 16, "endLine": 17 }
      ],
      "functions": [
        { "name": "scanFiles", "exported": true, "isAsync": true, "startLine": 22, "endLine": 58 }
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
    tersebut; `scan:file` (mode detail, default) boleh lebih luas karena tujuannya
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
| `src/types/core/scan.ts` | `interface ScanOptions { ext, root, folder, limit, print, paths }`; `type ScanResult = readonly string[]` (mode path list, `--paths`); tipe mode detail symbol (default): `SymbolKind`, `ScannedSymbolBase`, `ScannedFunction`, `ScannedType`, `ScannedConstant`, `ScannedFileSymbols`, `ScanFileJsonOutput` (§4.2). `symbols` diganti `paths` — `paths: boolean` (default `false` = detail symbol). |
| `src/constants/commands/scan-file.ts` | `DEFAULT_SCAN_EXTS = ["ts", "tsx", "mjs"]` — set extension hardcode (update 2026-12-22: `--ext` dihapus, set tidak dapat diubah dari CLI); `DEFAULT_SCAN_FOLDER = "src"` (default nilai `--folder` tanpa argumen — `docs/id/flags/folder.md` §5.1); `SCAN_ALWAYS_IGNORED = new Set([".git"])` — satu-satunya pengecualian di luar `gitignore-entries.ts` (git menangani sendiri, tidak perlu di-gitignore oleh project) |
| `src/functions/commands/scan-file.ts` | `scanFiles(options): Promise<string[]>` — DFS iteratif (bukan rekursif, hindari stack overflow di tree dalam), filter extension + pola dari `gitignore-entries.ts` + `SCAN_ALWAYS_IGNORED`, sort, limit. Membangun `Set<string>` pola dari `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED` + `SCAN_ALWAYS_IGNORED` sekali saat modul dimuat (bukan per-panggilan), lalu matching per-segment path (pola berakhir `/` = cocok di level directory mana pun di bawah root; pola `*` = glob sederhana). Helper `extractSymbols(content): ScannedFileSymbols \| null` (mode symbol, §4.2): regex top-level (kolom-0) untuk — (a) function declaration (`^export\s+(async\s+)?function\s+NAMA`), (b) arrow constant (`^export\s+const\s+NAMA\s*=\s*(async\s*)?\(`) → masuk `functions[]` dengan `isArrow: true` (`isAsync: true` bila ada `async`), (c) type alias (`^export\s+type\s+NAMA`), (d) interface (`^export\s+interface\s+NAMA`), (e) constant top-level lain (`^export\s+const\s+NAMA\s*(?::\s*(.+?))?\s*=` yang **bukan** arrow function → masuk `constants[]`). Anchor kolom-0, konsisten dengan `extractFunctions()` di `audit-rules.ts` (Fix #5), tetapi lebih luas: ikut menangkap arrow constant. Setiap match mengisi `ScannedSymbolBase` (`startLine` = baris match; `endLine` via brace-walking, best-effort v1). Handler (mode detail, default) merangkai semua `ScannedFileSymbols[]` + `root`/`ext`/`total`/`truncated` (dari `--limit` vs. jumlah file cocok) menjadi satu objek `ScanFileJsonOutput` sebelum `JSON.stringify` (mode `--print`) atau menulis `.output/scan-file.json` (bila `--save`, mengikuti pola `save.md` §4; dengan `--folder` → `.output/scan-file_<folder>.json`). |
| `src/cli/commands/scan-file.ts` | Handler: parse arg khusus `scan:file` (`--root`, `--folder` (default `src`, saling eksklusif dengan `--root`), `--limit`, `--paths`, `--print`, `--save`; argumen `--ext` → exit 2, flag dihapus 2026-12-22), panggil `scanFiles` (+ `extractSymbols` selalu, kecuali `--paths`), output teks/JSON, kembalikan `ExitCode`. Helper `scanSaveName(mode, folder)`: `mode` = `"detail"` (default) atau `"paths"` (`--paths`) — bila `--save` + `--folder` aktif, nama file di-suffix: detail → `scan-file${folderSuffix}.json`, paths → `scan-file-paths${folderSuffix}.json` (`docs/id/flags/save.md` §4a); tanpa `--folder` → `scan-file.json` / `scan-file-paths.json` |
| `src/cli/index.ts` | Dispatch `scan:file` (dicatat sebagai satu string, bukan dua arg) |

### Parser subcommand
Beda dari `parse-flags.ts` global, handler `scan:file` menulis parser
sendiri untuk argumen subcommand — konsisten dengan pola yang sudah
dibangun di `docs/id/commands/log.md` (setiap subcommand mem-parse
argumennya sendiri, flag global tetap diverifikasi terpisah di
`index.ts`). Flag `--ext` dihapus pada update 2026-12-22 (set extension
`{ts,tsx,mjs}` di-hardcode di `DEFAULT_SCAN_EXTS`), sehingga tidak ada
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
  Mode `--paths` (path list) tidak membaca isi file dan lebih ringan.

## 7. Arah v2 (catatan, bukan komitmen)

- `--include <glob>` / `--exclude <glob>` (filter berbasis pattern,
  kompatibel `**/`).
- Opsi `--ast` untuk memindai isi file (mis. ekstrak export/import,
  pakai `typescript` API yang sudah ada di devDependencies). Upgrade ini
  juga menangkap nested function/arrow, dan mengisi `inferredType`
  melalui type-checker (bukan hanya annotation eksplisit).
- **Call-site analysis** — `scan:file` (mode detail, default) saat ini
  hanya inventaris *nama & metadata*; menghitung call-site tiap
  function di seluruh `src/` (angka kolom "Dipakai di" di
  `docs/id/commands/ts/functions.md` §1a) masih dilakukan oleh
  `zhi audit:functions` (v1, grep-based, §7 v2 di audit.md). Target
  v2: `scan:file` mengambil alih itu, dan `audit:functions` hanya
  mengonsumsi `ScannedFileSymbols[]` (satu sumber kebenaran, tanpa
  duplikasi regex di dua command).
- Integrasi dengan `zhi vcs`: `zhi vcs` bisa memakai `scanFiles()` untuk
  mengetahui file mana yang perlu di-classify.

## 8. Definition of Done

### Mode detail symbol (default, tanpa flag)

- `zhi scan:file` (tanpa arg) menampilkan inventaris symbol per file —
  blok teks (header path + `[fn]`/`[ty]`/`[ct]` + nama + range),
  terurut alfabetis, exit 0. File tanpa symbol sama sekali tidak muncul.
- `zhi scan:file --ext js` → exit 2 (USAGE) — flag `--ext` dihapus
  (update 2026-12-22); set extension `{ts,tsx,mjs}` hardcode. File
  `.mjs` ikut dipindai secara otomatis (mis. `scripts/*.mjs`).
- `zhi scan:file --print` menghasilkan objek `ScanFileJsonOutput`
  valid `JSON.parse()` — envelope `root`/`ext`/`total`/`truncated`/
  `files[]`, stdout 100% JSON.
- `zhi scan:file --limit 3` menghasilkan ≤ 3 file di output
  (mode detail: `ScanFileJsonOutput` tidak berlaku di mode teks;
  teks hanya menampilkan 3 blok file pertama).
- `zhi scan:file --folder src/functions` menghasilkan blok teks per
  file di subtree `src/functions/`, envelope `root` = `src/functions`
  (bila `--print`).
- `zhi scan:file --folder` (default `src`) → path bersubsidi
  `src/...` di blok teks, exit 0.
- Semua pola di `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
  (`node_modules/`, `dist/`, `.output/`, `.zhi/`, `.env`, `.env.*`,
  `*.log`) serta `.git/` tidak pernah muncul di hasil.
- `zhi scan:file --folder src/nonexistent` → exit 3 (ENV_GUARD).
- `zhi scan:file --root /nonexistent` → exit 3 (jalur lama, masih valid).
- `zhi scan:file --folder --root x` → exit 2 (USAGE, saling eksklusif).
- `zhi scan:file --folder src/functions --save` →
  `.output/scan-file_src_functions.json` berisi `ScanFileJsonOutput`
  (Fix #9, nama base detail = `scan-file`).
- `zhi scan:file --folder --save` → `.output/scan-file_src.json`
  (default `src`).
- `zhi scan:file --save` (tanpa `--folder`) →
  `.output/scan-file.json` berisi `ScanFileJsonOutput`.
- `zhi scan:file --ext x` → exit 2 (USAGE) — flag tak dikenal sejak
  update 2026-12-22 (`--ext` dihapus; extension `{ts,tsx,mjs}`
  hardcode).
- `zhi scan:file --symbols` → exit 2 (USAGE) — `--symbols` tidak
  dikenali sejak update 2026-12-22 (flag dihapus; detail sudah default).
- Arrow constant top-level (mis. `export const f = () => …`) **harus**
  muncul di `functions[]` dengan `isArrow: true`
  (`export const zz = async () => 0;` → `isArrow: true`
  **dan** `isAsync: true`).
- Function declaration biasa **tidak** pernah mendapat `isArrow`
  (key di-omit, bukan `false`).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

### Mode path list (opt-out, `--paths`)

- `zhi scan:file --paths` menampilkan daftar path relatif, satu per
  baris, exit 0 — bentuk lama (sebelum update 2026-12-22).
- `zhi scan:file --paths --print` menghasilkan JSON array `string[]`
  valid `JSON.parse()`.
- `zhi scan:file --paths --save` → `.output/scan-file-paths.json`
  (base `scan-file-paths`, bukan `scan-file`).
- `zhi scan:file --paths --folder src/functions --save` →
  `.output/scan-file-paths_src_functions.json`.
- `zhi scan:file --paths --folder --save` →
  `.output/scan-file-paths_src.json` (default `src`).
- `zhi scan:file --paths --ext zzz` → exit 2 (USAGE) — flag `--ext`
  tak dikenal sejak update 2026-12-22 (extension `{ts,tsx,mjs}`
  hardcode).
- `zhi scan:file --paths` dengan 0 file `.ts/.tsx/.mjs` yang cocok →
  exit 0, pesan stderr `[zhi scan:file] (no files matched)`
  (0 hasil tetap OK).
