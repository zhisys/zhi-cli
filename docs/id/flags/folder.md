# Proposal: `--folder` — Batasi Scan ke Satu Pohon Sub-Direktori

> Status: **TERIMPLEMENTASI** (v1, 2026-12-21) — `zhi scan:file --folder`
> (default `src`) live; `--root` tetap tersedia untuk scan di luar project
> root. `resolveAuditTargets()` belum support path bersubsidi (v2, §8).
> Dibuat: 2026-12-21. Diupdate: 2026-12-21 (implementasi).

## 1. Konteks

`zhi scan:file` saat ini sudah bisa membatasi cakupan scan lewat
`--root <path>`. Tapi `--root` mengubah *akar* scan: semua path relatif
di hasil adalah relatif terhadap `--root`, dan semua path yang keluar
dari akar itu tidak pernah terlihat. Ini masalahnya untuk dua use-case
yang ada sekarang:

1. **`--root` tidak mendukung path absolut atau path di luar CWD.**
   Bila `--root` tidak diberikan, default adalah CWD. Untuk scan subtree
   dalam proyek (`src/functions/`, `src/cli/commands/`), user harus
   sudah berada di project root atau menulis path relatif — dan path
   yang keluar selalu relatif terhadap `--root`, bukan terhadap project
   root. Konvensi project (path relatif terhadap project root) tidak
   bisa diterapkan saat `--root` menunjuk ke subdirectory.
2. **`audit:functions` hanya bisa membaca file flat tanpa `/`.**
   `resolveAuditTargets()` (Fix #4) menolak semua entri yang mengandung
   `/` karena input-nya diasumsikan berasal dari
   `scan:file --root src/functions` (path flat, relatif terhadap
   `--root`). Bila user menjalankan `scan:file` dengan CWD di project
   root dan tanpa `--root`, hasilnya berisi path bersubsidi
   (`src/functions/commands/scan-file.ts`) dan `audit:functions` akan menolak
   (`invalid` → exit 1) — padahal file tersebut valid dan memang ada di
   `src/functions/`.

`--folder <dir>` mengisi celah ini: batasi scan ke **satu pohon
subdirectory** dari project root, dengan semua path tetap relatif
terhadap project root (konvensi standard zhi, §4 `scan/file.md`
rule 2). Berbeda dengan `--root` yang *menggeser* akar scan dan
mengubah basis relativitas, `--folder` **memfilter** — ia membatasi
*cakupan* tanpa mengubah basis relatif dari output.

**Default `--folder` = `src`** — bila `--folder` diberikan tanpa nilai
eksplisit, scan otomatis dibatasi ke subtree `src/` di project root.
Ini mencerminkan use-case paling umum di project zhi-cli: hampir
semua operasi scan bertujuan ke `src/`, bukan ke `templates/`,
`scripts/`, atau root repo.

Bila user **tidak** menulis `--folder` sama sekali, perilaku tidak
berubah: scan dimulai dari CWD (atau `--root` bila diberikan), tanpa
filter folder.

**Contoh perbandingan:**

```
# --root membatasi cakupan DAN mengubah basis relatif:
$ zhi scan:file --root src/functions
scan.ts
audit-rules.ts
audit-targets.ts
# (path relatif terhadap src/functions/, bukan project root)

# --folder membatasi cakupan tapi path tetap relatif terhadap project root:
$ zhi scan:file --folder src/functions
src/functions/commands/scan-file.ts
src/functions/core/audit-rules.ts
src/functions/core/audit-targets.ts
# (path tetap relatif terhadap project root — konvensi standard)

# --folder tanpa nilai = default "src":
$ zhi scan:file --folder
src/cli/index.ts
src/functions/commands/scan-file.ts
...
# (scan dibatasi ke subtree src/, path tetap relatif terhadap project root)
```

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--folder` flag **global** atau **per-subcommand**? | **Per-subcommand**, spesifik `zhi scan:file` (bukan global). Alasannya di §3. |
| 2 | Apakah `--folder` **recursive**? | **Ya** — rekursif ke seluruh subtree di dalam folder. Filter pruning folder-ignored tetap berlaku di setiap level (aturan §4 `scan/file.md` rule 3). |
| 3 | Basis relatif path yang dicetak? | **Selalu project root** — sama dengan default `scan:file` tanpa `--root`/`--folder`. `--folder` tidak mengubah basis relatif. |
| 4 | Apakah `--folder` bisa digabung dengan `--root`? | **Tidak** — `--folder` dan `--root` saling eksklusif. Bila keduanya diberikan → `USAGE` (2). Alasannya di §4. |
| 5 | Apakah `--folder` bisa digabung dengan mode detail symbol (default)? | **Ya** — `--folder` hanya membatasi cakupan; mode detail symbol (default, `ScanFileJsonOutput`) tetap berlaku. Path di `ScannedFileSymbols.path` akan bersubsidi (konvensi project root, bukan relatif terhadap `--folder`). |
| 6 | Apakah `--folder` bisa digabung dengan `--save`? | **Ya** — `--folder` membatasi scan; `--save` tetap menulis file (`.output/scan-file.json` / `scan-file-paths.json` sesuai mode). |
| 7 | Apakah `--folder` mengubah exit code? | **Tidak** untuk keberhasilan normal. Folder tidak ada / bukan directory → `ENV_GUARD` (3), sesuai aturan §4 `scan/file.md` rule 7. |
| 8 | Nilai apa yang valid untuk `--folder`? | **Path relatif atau absolut** terhadap CWD, **atau tanpa nilai** (default = `src/`). Default `src/` dipilih karena hampir semua operasi scan di zhi-cli bertujuan ke `src/`, bukan `templates/`, `scripts/`, atau root repo. Path absolut yang berada di luar project root → tetap diproses (project root dicari dari CWD; bila tidak ditemukan → `ENV_GUARD`). Nilai eksplisit kosong (`--folder ""`) → `USAGE` (2). |
| 8a | Apa perilaku saat `--folder` **tidak diberikan sama sekali**? | Tidak berubah — scan dimulai dari CWD (atau `--root` bila diberikan), tanpa filter folder. `--folder` bersifat *opt-in*: flag-nya sendiri tidak aktif jika user tidak mengetiknya. |
| 9 | Apakah `--folder` mempengaruhi `--limit`? | **Tidak** — `--limit` diterapkan setelah semua filter, sama seperti saat ini. |
| 10 | Apakah `--folder` berlaku untuk subcommand lain di v1? | **Tidak** — hanya `zhi scan:file`. Subcommand lain (`log`, `doctor`, `audit:functions`) tidak memindai file, jadi tidak ada kebutuhan. |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--print` (§3 `print.md`) dan `--save` (§3
`save.md`):

1. **Hanya `scan:file` yang memindai file.** `zhi log`, `zhi doctor`,
   dan `zhi audit:functions` tidak melakukan file scan — `--folder`
   tidak bermakna untuk mereka. Flag global akan menyesatkan.
2. **Semantik spesifik `scan:file`.** `--folder` berinteraksi dengan
   `--root` (eksklusif), `--ext` (filter extension), `--limit`,
   `--paths` (mode path list, opt-out) — semua detail ini hanya
   relevan di `scan:file`. Mendokumentasikan per-subcommand
   lebih jujur.
3. **Konsisten dengan pola yang sudah ada** — `--ext`, `--root`,
   `--limit`, `--print`, `--save`, dan `--paths` semuanya
   per-subcommand di `scan:file`.

## 4. Kenapa `--folder` Bukan Ganti `--root`

Kedua flag tampak mirip (membatasi cakupan), tapi semantiknya berbeda:

| Aspek | `--root <path>` | `--folder <dir>` |
|---|---|---|
| Basis relatif output | Relatif terhadap `--root` | Selalu relatif terhadap **project root** |
| Mengubah cakupan scan | Ya — scan dimulai dari `--root` | Ya — scan dimulai dari `--folder` |
| Path absolut di output | Tidak (selalu relatif terhadap `--root`) | Tidak (selalu relatif terhadap project root) |
| `audit:functions` bisa konsumsi | Hanya jika input flat (tanpa `/`) | Selalu bersubsidi → `audit:functions` perlu update untuk handle path bersubsidi (v2, §7) |
| Use-case utama | Scan di luar project root (repo lain, monorepo, CWD berbeda) | Scan subtree dalam project root (folder tertentu) |

`--folder` dan `--root` **saling eksklusif** (keputusan #4 §2):
memberikan keduanya sekaligus membingungkan (apakah basis relatif
mengikuti `--root` atau project root?) dan tidak ada use-case nyata
yang butuh keduanya sekaligus. Bila user ingin scan di luar project
root, gunakan `--root`. Bila ingin scan subtree dalam project root
dengan konvensi path relative-to-project-root, gunakan `--folder`.

**Efek ke `audit:functions`:** saat `--folder` menghasilkan path
bersubsidi (`src/functions/commands/scan-file.ts`), `resolveAuditTargets()` (Fix #4)
akan menolaknya karena entri mengandung `/` (desain awal Fix #4
mengasumsikan input flat dari `--root src/functions`). Ini **tidak
mengubah** perilaku `audit:functions` saat ini — user tetap bisa
jalankan `zhi scan:file --ext ts --root src/functions --save` untuk
mendapatkan input valid. `--folder` adalah *alternatif* dengan basis
relatif yang berbeda; update `resolveAuditTargets()` untuk handle path
bersubsidi adalah item v2 (§7).

## 5. Perilaku Rinci

### 5.1 Parser

Tambah `folder: string | undefined` ke `ScanFileFlags` di
`src/cli/commands/scan-file.ts`:

```ts
export interface ScanFileFlags {
  ext: string[];
  root: string | undefined;
  folder: string | undefined;  // baru; undefined = flag tidak diberikan
  limit: number | undefined;
  print: boolean;
  save: boolean;
  paths: boolean;  // --paths: mode path list (opt-out, default = detail symbol)
  unknown: string[];
}
```

Parser:

```ts
// --folder adalah flag *value-taking dengan default*:
//   --folder            → folder efektif = "src" (DEFAULT_FOLDER)
//   --folder <path>     → folder efektif = <path>
//   --folder ""         → USAGE (2): nilai eksplisit kosong tidak valid
// (tanpa flag sama sekali) → folder = undefined, perilaku lama
const DEFAULT_FOLDER = "src";

case "--folder": {
  const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
  // Jika next adalah flag lain (diawali "-") atau tidak ada → pakai default "src".
  if (next === undefined || next.startsWith("-")) {
    flags.folder = DEFAULT_FOLDER;
    i += 1;
  } else if (next === "") {
    flags.unknown.push("--folder");
    flags.unknown.push(next);
    i += 2;
  } else {
    flags.folder = next;
    i += 2;
  }
  break;
}
```

**Catatan:** `folder` di `ScanFileFlags` tetap `string | undefined`
(`undefined` = flag tidak diberikan sama sekali). Default `"src"`
diterapkan di *handler* (bukan di parser), agar perilaku lama
(tanpa `--folder`) benar-benar tidak berubah dan tidak ada magic
value di tipe.

### 5.2 Validasi

- `--folder` dan `--root` tidak boleh bersamaan → `USAGE` (2):
  `[zhi scan:file] --folder and --root are mutually exclusive`
  (berlaku baik user menulis `--folder` eksplisit maupun `--folder`
  dengan default `"src"` — flag aktif = diberikan, default atau tidak)
- `--folder ""` (nilai eksplisit kosong) → `USAGE` (2)
- Folder efektif (default `"src"` atau nilai yang diberikan) tidak ada
  atau bukan directory → `ENV_GUARD` (3):
  `[zhi scan:file] folder does not exist or is not a directory: <path>`
- `--folder` berisi `..` yang keluar dari project root → tetap diproses
  (bukan error), tapi path yang dicetak akan relatif terhadap project
  root (konvensi §4 rule 2)

### 5.3 Implementasi di `scanFiles()`

Konstanta `DEFAULT_SCAN_FOLDER = "src"` ditambahkan di
`src/constants/core/scan.ts` (di samping `DEFAULT_SCAN_EXTS`).

`ScanOptions` di `src/types/core/scan.ts` tambah field:

```ts
export interface ScanOptions {
  ext: readonly string[];
  root?: string;
  folder?: string;  // baru; undefined = filter tidak aktif
  limit?: number;
}
```

Handler `scan-file.ts` (sebelum memanggil `scanFiles`):

```ts
// flags.folder:
//   undefined → user tidak menulis --folder sama sekali → filter tidak aktif
//   "src"     → user menulis --folder tanpa nilai (default) ATAU --folder src eksplisit
//   <lainnya> → user menulis --folder <path>
if (flags.root !== undefined && flags.folder !== undefined) {
  // USAGE (2): --folder and --root are mutually exclusive
  return ExitCode.USAGE;
}
const options: ScanOptions = { ext };
if (flags.root !== undefined) options.root = flags.root;
if (flags.folder !== undefined) options.folder = flags.folder;
if (flags.limit !== undefined) options.limit = flags.limit;
```

Default `"src"` sudah diterapkan **di parser** (§5.1) — handler cukup
meneruskan `flags.folder` langsung. Ini menjaga logika handler tetap
ringan: `undefined` = flag tidak aktif, non-undefined = folder aktif.

`scanFiles()` di `src/functions/commands/scan-file.ts`:

- Bila `options.folder` diberikan (non-undefined):
  - `root` efektif = `path.resolve(options.folder)` (folder sebagai
    akar scan, setara `--root` di level I/O)
  - Setelah `scanFiles()` selesai dan menghasilkan path relatif
    terhadap folder, **prefix** semua path dengan
    `path.relative(projectRoot, absFolder)` sebelum return —
    sehingga hasil selalu relatif terhadap project root.
  - Bila `projectRoot === undefined` (tidak ada project root di atas
    CWD) → `ENV_GUARD` (3): `[zhi scan:file] no project root found; --folder requires a project root`
- Bila `options.folder` tidak diberikan: perilaku tidak berubah
  (`--root` atau CWD sebagai akar, path relatif terhadap akar itu).

**Catatan penting:** prefixing hanya terjadi bila `--folder` diberikan
(non-undefined). Path di `ScannedFileSymbols.path` (mode detail,
default) juga otomatis bersubsidi karena memakai hasil `scanFiles()`
yang sudah di-prefix.

### 5.4 Contoh Output

```
# Default --folder (tanpa nilai) = subtree src/ :
$ zhi scan:file --folder
src/cli/index.ts
src/cli/commands/audit-functions.ts
src/cli/commands/doctor.ts
src/cli/commands/log.ts
src/cli/commands/scan-file.ts
src/constants/core/exit-codes.ts
src/functions/core/audit-rules.ts
src/functions/core/audit-targets.ts
src/functions/commands/doctor.ts
...
# (path relatif terhadap project root, semua di-prefix "src/")

# --folder eksplisit ke subtree tertentu:
$ zhi scan:file --folder src/functions --ext ts
src/functions/core/audit-rules.ts
src/functions/core/audit-targets.ts
src/functions/commands/doctor.ts
src/functions/core/ensure-zhi-dir.ts
src/functions/commands/log.ts
src/functions/flags/save.ts
src/functions/core/parse-flags.ts
src/functions/commands/scan-file.ts

# Mode detail symbol (default) + --folder:
$ zhi scan:file --folder src/functions
src/functions/core/audit-rules.ts
  [fn]  * auditFile         [55-140]
  [fn]  * extractFunctions  [106-130]
src/functions/commands/scan-file.ts
  [ty]  * ScanOptions       [12-14]
  [fn]  *~ scanFiles        [22-58]
...

# Mode detail symbol + --folder eksplisit + --print:
$ zhi scan:file --folder src/functions --print
{
  "root": "src/functions",
  "ext": ["ts", "tsx"],
  "total": 8,
  "truncated": false,
  "files": [
    {
      "path": "src/functions/commands/scan-file.ts",
      ...
    }
  ]
}

# Mode --paths (path list, opt-out) + --folder:
$ zhi scan:file --folder src/functions --paths
src/functions/core/audit-rules.ts
src/functions/commands/scan-file.ts
...
```

## 6. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/core/scan.ts` | Tambah `folder?: string` ke `ScanOptions` |
| `src/functions/commands/scan-file.ts` | `scanFiles()`: handle `options.folder` — resolve folder sebagai akar I/O, prefix hasil dengan path relatif project root. Bila `--folder` + `--root` bersamaan → throw (handler tangkap → `USAGE`) |
| `src/cli/commands/scan-file.ts` | Tambah `folder` ke `ScanFileFlags` + parser. Validasi eksklusivitas `--folder`/`--root`. Update usage string: `[--folder <dir>] [--root <path>]` (catatan: hanya satu boleh diberikan) |
| `src/cli/commands/audit-functions.ts` | **Tidak berubah di v1** — `resolveAuditTargets()` tetap menolak path bersubsidi (keputusan #4 §4); update untuk handle `--folder` output adalah item v2 |
| `src/cli/index.ts` | **Tidak berubah** — `--folder` tidak global |
| `docs/id/commands/scan/file.md` | Update §3 Interface CLI (tambah `--folder`), §4 Aturan (tambah rule 10 untuk `--folder`), §4.1 (path bersubsidi saat `--folder`), §5 (update `ScanOptions` + `scanFiles()`) |

## 7. Keterbatasan v1

- `audit:functions` tidak bisa langsung mengonsumsi output `--folder`
  (path bersubsidi ditolak oleh `resolveAuditTargets()`) — user tetap
  harus pakai `--root src/functions --save` untuk pipeline `audit`.
  Default `--folder` (`src/`) membuat celah ini terasa lebih jelas:
  user yang menjalankan `zhi scan:file --folder --save` akan mendapat
  file `.output/scan-file.json` berisi path bersubsidi (`src/functions/...`)
  yang `audit:functions` tolak. Pesan error `audit:functions` saat ini
  sudah mengarahkan user ke `--root src/functions` — tetap valid, tidak
  berubah. Update `resolveAuditTargets()` untuk handle path bersubsidi
  adalah item v2.
- Tidak ada `--folder` di subcommand lain (`log`, `doctor` tidak
  memindai file; tidak ada kebutuhan).
- `--folder` tidak mempengaruhi `--limit` — limit diterapkan setelah
  semua filter (aturan §4 `scan/file.md`).
- Tidak ada validasi bahwa folder masih berada di dalam project root
  secara eksplisit (bila user menulis path absolut yang kebetulan
  mengarah ke folder di luar project root, path relatif akan
  mengandung `../` — ini konsisten dengan perilaku `--root` saat
  ini).

## 8. Arah v2

- `resolveAuditTargets()` update untuk handle path bersubsidi: bila
  entri berisi `/`, ambil segmen sebelum `/` sebagai folder dan
  validasi folder-nya cocok dengan `AUDIT_FUNCTIONS_ROOT`. Output
  `zhi scan:file --folder src/functions --save` bisa langsung
  dikonsumsi `audit:functions` tanpa `--root`.
- `--folder` untuk subcommand lain bila muncul kebutuhan (mis.
  `zhi vcs commit --folder src/` untuk scope commit hanya ke folder
  tertentu).
- `--folder` mendukung glob (`--folder "src/*/tests"`) — v2,
  butuh library glob atau implementasi sendiri (sama dengan
  `--include` glob di §7 `scan/file.md`).

## 9. Definition of Done

**Default `--folder` (tanpa nilai) = `src`:**
- `zhi scan:file --folder` menghasilkan path bersubsidi yang di-prefix
  dengan `src/` (relatif terhadap project root), exit 0. Setara dengan
  `zhi scan:file --folder src` eksplisit.
- `zhi scan:file --folder` di project root `E:\zhi\zhi-cli` menghasilkan
  path seperti `src/functions/commands/scan-file.ts`, `src/cli/index.ts`, dst.

**`--folder` dengan nilai eksplisit:**
- `zhi scan:file --folder src/functions` menghasilkan path bersubsidi
  (`src/functions/core/audit-rules.ts`, dst.), exit 0, terurut alfabetis.
- `zhi scan:file --folder src/nonexistent` → exit 3 (`ENV_GUARD`),
  pesan: `[zhi scan:file] folder does not exist or is not a directory: src/nonexistent`
- `zhi scan:file --folder ""` → exit 2 (`USAGE`).

**Eksklusivitas `--folder` / `--root`:**
- `zhi scan:file --folder src/functions --root src/cli` → exit 2
  (`USAGE`), pesan: `--folder and --root are mutually exclusive`.
- `zhi scan:file --folder --root src/cli` → exit 2 (`USAGE`), sama
  (flag aktif meskipun tanpa nilai eksplisit).

**Mode detail symbol (default) dengan `--folder`:**
- `zhi scan:file --folder src/functions --print` menghasilkan
  `ScanFileJsonOutput` di mana semua `files[].path` bersubsidi
  (`src/functions/commands/scan-file.ts`), dan envelope `root` = `src/functions`.
- `zhi scan:file --folder --print` (default, tanpa nilai) → envelope
  `root` = `src`, semua `files[].path` di-prefix `src/`.

**Mode `--paths` (path list, opt-out) dengan `--folder`:**
- `zhi scan:file --folder src/functions --paths` menghasilkan
  daftar path bersubsidi (`src/functions/commands/scan-file.ts`, dst.), exit 0.

**`--save`:**
- `zhi scan:file --folder src/functions --save` menulis
  `.output/scan-file_src_functions.json` berisi `ScanFileJsonOutput`
  (mode detail, default) atau `.output/scan-file-paths_src_functions.json`
  (mode `--paths`), berisi path bersubsidi (`src/functions/...`),
  exit 0, stderr: `[zhi scan:file] saved .output/scan-file.json (N files)`.

**Perilaku tanpa `--folder` tidak berubah:**
- `zhi scan:file` (tanpa flag apa pun) → scan dari CWD, path relatif
  terhadap CWD, exit 0 — persis seperti sebelum flag ditambahkan.
- `zhi scan:file --root src/functions` → path relatif terhadap
  `src/functions` (flat, tanpa `src/` prefix) — tidak berubah.
- `zhi scan:file --root src/functions --save` tetap menghasilkan input
  valid untuk `zhi audit:functions` (entri flat tanpa `/`).

**Kombinasi dengan flag lain:**
- `zhi scan:file --folder src/functions --ext ts` hanya menampilkan
  file `.ts` di dalam `src/functions/`.
- `zhi scan:file --folder --limit 5` menampilkan 5 file pertama dari
  subtree `src/`, path bersubsidi.

- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
