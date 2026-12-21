# Proposal: `zhi scan:file` — File Scanner & Symbol Inventory

> Status: **TERIMPLEMENTASI** — `zhi scan:file` (mode path list) sudah live
> sejak Fix #2; upgrade granularitas symbol (mode `--symbols`) adalah target
> implementasi berikutnya.
> Dibuat: 2026-12-21. Update: 2026-12-21 (mode symbol + tipe output
> `ScannedFileSymbols`, `docs/id/commands/audit/functions.md` §1a).

## 1. Ringkasan

`zhi scan:file` memindai file-file yang sesuai pola di dalam project berjalan
dan menampilkan hasil pemindaian. Default extension yang dipindai adalah
`ts` dan `tsx`. Hasil dapat ditampilkan sebagai teks (default) atau JSON
(`--print`), sesuai konvensi output dua moda `zhi-cli`.

**Dua mode:**

- **Mode path list (default, sudah live)** — output: daftar path relatif
  string, satu per baris (teks) atau `string[]` (JSON `--print`). Dipakai
  sebagai input pipeline `zhi audit:functions` (audit.md §1, §4
  Prasyarat).
- **Mode symbol (`--symbols`, target implementasi)** — output:
  `ScannedFileSymbols[]` — inventaris **function / type / constant**
  per file (bukan hanya path). Dipakai oleh `docs/id/commands/audit/
  functions.md` §1a sebagai data *independen* untuk menghitung call-site
  tiap function di seluruh `src/`, tanpa bergantung `audit:functions`
  untuk mengisi angka itu (lihat §7 v2).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command | `scan:file` (nama command tunggal, bukan subcommand bertingkat) |
| 2 | Default extension | `.ts`, `.tsx` |
| 3 | Extension lain | Override via flag `--ext` (repeatable: `--ext js --ext jsx`) |
| 4 | Root scan | CWD secara default; `--root <path>` untuk override |
| 5 | Output default | Teks: daftar path relatif, satu per baris |
| 6 | Output JSON | `--print`: array string (path relatif) — mode path list. Mode symbol (`--symbols --print`) → `ScannedFileSymbols[]`. |
| 7 | Batas hasil | `--limit <n>` (default tak terbatas); entri terlama? tidak — hanya membatasi total, bukan window temporal |
| 8 | Sort | alfabetis (path relatif, case-sensitive) |
| 9 | Follow symlink | Tidak (hindari siklus & keluar dari project) |
| 10 | Exit code | `0` sukses (termasuk 0 hasil), `2` USAGE (argumen salah), `3` ENV_GUARD (root tidak ada / bukan directory) |
| 11 | Mode symbol (`--symbols`) | Mengambil *nama & metadata* function/type/constant per file (regex-based, v1) — bukan call-site cross-file (itu tetap domain `audit:functions`, lihat §7 v2). Output shape: `ScannedFileSymbols[]` (§4.2). |
| 12 | Apakah `--symbols` mengubah exit code? | Tidak — tetap `0` bila scan sukses (termasuk 0 file), `2`/`3` sesuai #10; mode-nya tidak menambah exit code baru. |

## 3. Interface CLI

```
zhi scan:file [options]

Options:
  --ext <ext>       Tambah extension untuk dipindai (tanpa titik, repeatable).
                    Default: ts, tsx. Flag ini MENIMPA default bila diberikan
                    minimal satu kali.
  --root <path>   Root directory untuk scan. Default: CWD.
  --limit <n>     Batasi total hasil yang ditampilkan (bilangan bulat ≥ 1).
  --print         Output JSON array ke stdout (tanpa teks).
  --include <glob>  (v2, belum diimplementasikan) — filter tambahan berbasis glob.
```

### Contoh

```
$ zhi scan:file
src/cli/index.ts
src/cli/commands/log.ts
src/constants/exit-codes.ts
...

$ zhi scan:file --ext js --ext jsx --ext json
package.json
...

$ zhi scan:file --print
["src/cli/index.ts", "src/cli/commands/log.ts", ...]

$ zhi scan:file --limit 3
src/cli/index.ts
src/cli/commands/log.ts
src/constants/exit-codes.ts
```

## 4. Perilaku & Aturan

1. **Deterministic** — hasil selalu terurut alfabetis path relatif, sehingga
   output dapat di-diff antar-runnning.
2. **Relatif terhadap root** — semua path yang ditampilkan relatif terhadap
   `--root` (atau CWD), diawali `./` **tidak** — langsung `src/...`,
   `dist/...`, dsb. (tanpa prefix `./`).
3. **Filter berdasarkan `src/constants/gitignore-entries.ts`** — daftar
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
4. **Extension matching** — case-sensitive terhadap nama file, tidak
   case-sensitive terhadap extension (`.TS` dianggap sama dengan `.ts`
   agar aman di Windows/NTFS).
5. **File, bukan directory** — hanya entry yang `fs.statSync().isFile()`
   benar. Symlink ke file diikutkan; symlink ke directory tidak
   di-follow (lihat #9).
6. **0 hasil = exit 0**, dengan pesan ke stderr: `[zhi scan:file] (no files matched)`.
   Ini penting: "tidak ada file" bukan kegagalan.
7. **Root tidak valid** (tidak ada / bukan directory) → exit `3`
   (`ENV_GUARD`), pesan ke stderr.
8. **`--ext` dengan nilai kosong atau mengandung `/`** → exit `2`
   (`USAGE`), karena itu bukan extension valid.
9. **Tidak membaca isi file** — hanya nama & stat. Tidak ada parsing AST
   di v1 (biar ringan & cepat; parsing AST adalah fitur v2, lihat §7).
   *Pengecualian: mode symbol (§4.2) membaca isi file untuk mengekstrak
   nama function/type/constant — tetap regex-based, bukan AST.*

### 4.1 Mode path list (default)

Output: path relatif satu per baris (teks) atau `string[]` (JSON).
Konsumen: `zhi audit:functions` (audit.md §4 Prasyarat) — input-nya
adalah *nama file* flat, bukan symbol.

### 4.2 Mode symbol (`--symbols`)

Flag `--symbols` menambah ekstraksi symbol per file (regex, v1). Output:
array `ScannedFileSymbols` — satu entri per file yang punya minimal 1
symbol terdeteksi. File tanpa function/type/constant (mis. re-export
saja, atau file kosong) tidak muncul.

**Tipe output** (`src/types/scan.ts`, mode symbol):

```ts
export type SymbolKind = "type" | "interface";

export interface ScannedFunction {
  readonly name: string;
  /** Present only when the declaration carries the `export` keyword. */
  readonly exported?: true;
  /** Present only when the declaration carries the `async` keyword. */
  readonly async?: true;
}

export interface ScannedType {
  readonly name: string;
  /** `"type"` for `type X = …`, `"interface"` for `interface X { … }`. */
  readonly kind: SymbolKind;
  /** Present only when the declaration carries the `export` keyword. */
  readonly exported?: true;
}

export interface ScannedConstant {
  readonly name: string;
  /** Present only when the declaration carries the `export` keyword. */
  readonly exported?: true;
  /**
   * Explicit type annotation text, when present and short (≤ 40 chars).
   * Absent (key omitted) when the constant has no annotation — full
   * type inference is v2/AST (§7).
   */
  readonly inferredType?: string;
}

export interface ScannedFileSymbols {
  /** Path relative to `--root` (same convention as path-list mode). */
  readonly path: string;
  /** Present only when at least one function declaration was found. */
  readonly functions?: readonly ScannedFunction[];
  /** Present only when at least one type/interface declaration was found. */
  readonly types?: readonly ScannedType[];
  /** Present only when at least one top-level constant was found. */
  readonly constants?: readonly ScannedConstant[];
}
```

| Field | Keterangan |
|---|---|
| `path` | Path relatif file (sama dengan mode path list, relatif terhadap `--root`) |
| `functions[].name` | Nama function declaration (`function nama(`, termasuk `export`/`async`); regex top-level (kolom-0) seperti `extractFunctions()` di `audit-rules.ts` |
| `functions[].exported` | `true` bila deklarasi diawali `export` (hanya diisi saat `true`; key di-omit saat `false` — `exactOptionalPropertyTypes`) |
| `functions[].async` | `true` bila deklarasi `export async function` / `async function` (key di-omit saat `false`) |
| `types[].kind` | `"type"` untuk `type Nama = …`, `"interface"` untuk `interface Nama { … }` |
| `types[].exported` | `true` bila diawali `export` |
| `constants[].name` | Nama `const` top-level module (regex `const NAMA = …`); tidak termasuk `const` di dalam function body |
| `constants[].exported` | `true` bila diawali `export` |
| `constants[].inferredType` | Isi annotation eksplisit (mis. `string`, `number`, `Map<string, X>`) bila ada dan pendek (≤ 40 char); `undefined` bila tanpa annotation (inference penuh adalah v2/AST, §7) |

**Teks (default)**: satu blok per file, path sebagai header, lalu satu baris
per symbol (prefix `[fn]`/`[ty]`/`[ct]` + nama, tandai `*` bila exported,
`~` bila async):

```
src/functions/scan.ts
  [ty]  * ScanOptions
  [ty]  * ScanResult
  [fn]  *~ scanFiles
src/constants/exit-codes.ts
  [ct]  * ExitCode
```

**JSON (`--symbols --print`)**: `ScannedFileSymbols[]` persis seperti blok
tipe di atas, `JSON.stringify(data, null, 2)`, stdout 100% parseable
(aturan `--print` §4 `print.md`).

**Aturan v1 (regex, bukan AST — lihat §7):**
- Hanya **top-level** declaration (kolom-0, anchor `^`) — function/
  constant di dalam function body atau nested expression tidak dihitung
  (konsisten dengan `extractFunctions()` di `audit-rules.ts`, Fix #5).
- `export type` / `export interface` dipecah sesuai `kind`; `export
  default` tidak masuk (aturan §3 `audit/functions.md`: tak ada default
  export).
- `inferredType` hanya dari annotation eksplisit di baris deklarasi;
  tidak ada inference silang-file (v2).

## 5. Struktur Implementasi

| File | Isi |
|---|---|
| `src/types/scan.ts` | `interface ScanOptions { ext, root, limit, print, symbols }`; `type ScanResult = readonly string[]` (mode path list); tipe mode symbol: `SymbolKind`, `ScannedFunction`, `ScannedType`, `ScannedConstant`, `ScannedFileSymbols` (§4.2) |
| `src/constants/scan.ts` | `DEFAULT_SCAN_EXTS = ["ts", "tsx"]`; `SCAN_ALWAYS_IGNORED = new Set([".git"])` — satu-satunya pengecualian di luar `gitignore-entries.ts` (git menangani sendiri, tidak perlu di-gitignore oleh project) |
| `src/functions/scan.ts` | `scanFiles(options): Promise<string[]>` — DFS iteratif (bukan rekursif, hindari stack overflow di tree dalam), filter extension + pola dari `gitignore-entries.ts` + `SCAN_ALWAYS_IGNORED`, sort, limit. Membangun `Set<string>` pola dari `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED` + `SCAN_ALWAYS_IGNORED` sekali saat modul dimuat (bukan per-panggilan), lalu matching per-segment path (pola berakhir `/` = cocok di level directory mana pun di bawah root; pola `*` = glob sederhana). Helper `extractSymbols(content): ScannedFileSymbols \| null` (mode symbol, §4.2): regex top-level untuk function declaration (`^export\s+(async\s+)?function`), type alias (`^export\s+type`), interface (`^export\s+interface`), dan constant top-level (`^export\s+const\s+NAME\s*(?::\s*(.+?))?\s*=`) — anchor kolom-0, konsisten dengan `extractFunctions()` di `audit-rules.ts` (Fix #5). |
| `src/cli/commands/scan-file.ts` | Handler: parse arg khusus `scan:file` (`--ext` repeatable, `--root`, `--limit`, `--print`, `--symbols`), panggil `scanFiles` (+ `extractSymbols` bila `--symbols`), output teks/JSON, kembalikan `ExitCode` |
| `src/cli/index.ts` | Dispatch `scan:file` (dicatat sebagai satu string, bukan dua arg) |

### Parsing `--ext` repeatable
Beda dari `parse-flags.ts` global (yang tidak mendukung nilai +
repeatable), handler `scan:file` menulis parser sendiri untuk argumen
subcommand — konsisten dengan pola yang sudah dibangun di
`docs/id/commands/log.md` (setiap subcommand mem-parse argumennya sendiri,
flag global tetap diverifikasi terpisah di `index.ts`).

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
- Mode symbol (`--symbols`) hanya menangkap **top-level** declaration
  (kolom-0) via regex — function/constant nested, function expression,
  dan arrow function tidak masuk (konsisten dengan `extractFunctions()`
  di `audit-rules.ts`, Fix #5). `inferredType` hanya dari annotation
  eksplisit, tanpa inference silang-file (v2, lihat §7).

## 7. Arah v2 (catatan, bukan komitmen)

- `--include <glob>` / `--exclude <glob>` (filter berbasis pattern,
  kompatibel `**/`).
- Opsi `--ast` untuk memindai isi file (mis. ekstrak export/import,
  pakai `typescript` API yang sudah ada di devDependencies). Upgrade ini
  juga menangkap nested function/arrow, dan mengisi `inferredType`
  melalui type-checker (bukan hanya annotation eksplisit).
- **Call-site analysis** — `--symbols` saat ini hanya inventaris
  *nama & metadata*; menghitung call-site tiap function di seluruh
  `src/` (angka kolom "Dipakai di" di `docs/id/commands/audit/
  functions.md` §1a) masih dilakukan oleh `zhi audit:functions` (v1,
  grep-based, §7 v2 di audit.md). Target v2: `scan:file --symbols`
  mengambil alih itu, dan `audit:functions` hanya mengonsumsi
  `ScannedFileSymbols[]` (satu sumber kebenaran, tanpa duplikasi
  regex di dua command).
- Integrasi dengan `zhi vcs`: `zhi vcs` bisa memakai `scanFiles()` untuk
  mengetahui file mana yang perlu di-classify.

## 8. Definition of Done

### Mode path list (sudah live — Fix #2)

- `zhi scan:file` (tanpa arg) menampilkan file `.ts`/`.tsx` di project,
  terurut alfabetis, path relatif, exit 0.
- `zhi scan:file --ext js` (tanpa ts/tsx) hanya menampilkan `.js`.
- `zhi scan:file --print` menghasilkan JSON array valid `string[]`
  (diverifikasi dengan `JSON.parse`).
- `zhi scan:file --limit N` menghasilkan ≤ N baris.
- Semua pola di `GITIGNORE_MANDATORY` + `GITIGNORE_RECOMMENDED`
  (`node_modules/`, `dist/`, `.output/`, `.zhi/`, `.env`, `.env.*`,
  `*.log`) serta `.git/` tidak pernah muncul di hasil — diverifikasi
  dengan membuat file uji sementara di tiap folder tersebut.
- `zhi scan:file --root /nonexistent` → exit 3.
- `zhi scan:file --ext ""` atau `--ext a/b` → exit 2.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.

### Mode symbol (`--symbols`, target implementasi)

- `zhi scan:file --symbols --root src/functions` menghasilkan blok teks
  per file (header path + `[fn]`/`[ty]`/`[ct]` + nama, tandai `*` bila
  exported, `~` bila async); file tanpa symbol sama sekali tidak muncul.
- `zhi scan:file --symbols --print` menghasilkan `ScannedFileSymbols[]`
  yang 100% `JSON.parse()`-able — semua entri punya `path`; field
  `functions`/`types`/`constants` ada hanya bila non-empty
  (`exactOptionalPropertyTypes`: key di-omit, bukan `undefined`).
- Untuk `src/functions/` pada saat dokumen ini ditulis, hasil harus
  memuat: `scanFiles` (`exported`, `async`), `runDoctorChecks`,
  `findProjectRoot`, `ensureZhiDir`, `logFilePath`, `readLog`,
  `appendLog`, `readLast`, `readSince`, `clearLog`, `ensureOutputDir`,
  `saveJsonFile`, `parseFlags` — sesuai tabel §1a `audit/functions.md`;
  type `ScanOptions`, `ScanResult` (kind `"type"`) bila ada di
  `src/types/scan.ts` (di luar `--root src/functions`, jadi hanya
  terdeteksi saat `--root` melebar ke `src/types/`); constant
  `DEFAULT_SCAN_EXTS` (`exported`).
- Regex top-level (kolom-0) — function/constant nested tidak muncul;
  konsisten dengan `extractFunctions()` di `audit-rules.ts`.
- Exit code tak berubah oleh `--symbols` (keputusan #12).
