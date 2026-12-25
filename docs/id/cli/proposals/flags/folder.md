# Proposal: `--folder` — Batasi Scan ke Satu Pohon Sub-Direktori

> Status: **TERIMPLEMENTASI** (v1, 2026-12-21) — `zhi ts-scan --folder`
> (default `src`) live; `--root` dihapus 2026-12-22 (Fix #23) — `--folder`
> kini satu-satunya cara membatasi cakupan scan. `resolveAuditTargets()`
> telah dihapus; `zhi ts-functions` kini wajib `--folder` (exit 2 bila tak
> diberikan).
> Dibuat: 2026-12-21. Diupdate: 2026-12-22 (Fix #23: `--root` & `--paths`
> dihapus; `ts-functions` wajib `--folder`).

## 1. Konteks

`zhi ts-scan` awalnya bisa membatasi cakupan scan lewat
`--root <path>` (jalur lama, sejak v1). Tapi `--root` mengubah *akar*
scan: semua path relatif di hasil adalah relatif terhadap `--root`, dan
semua path yang keluar dari akar itu tidak pernah terlihat. Ini masalah
untuk dua use-case yang ada saat itu:

1. **`--root` tidak mendukung path absolut atau path di luar CWD.**
   Bila `--root` tidak diberikan, default adalah CWD. Untuk scan subtree
   dalam proyek (`src/functions/`, `src/cli/commands/`), user harus
   sudah berada di project root atau menulis path relatif — dan path
   yang keluar selalu relatif terhadap `--root`, bukan terhadap project
   root. Konvensi project (path relatif terhadap project root) tidak
   bisa diterapkan saat `--root` menunjuk ke subdirectory.
2. **`ts-functions` hanya bisa membaca file flat tanpa `/`.**
   `resolveAuditTargets()` (Fix #4; dihapus 2026-12-22, Fix #23) menolak
   semua entri yang mengandung `/` karena input-nya diasumsikan berasal
   dari `ts-scan --root src/functions` (path flat, relatif terhadap
   `--root`). Bila user menjalankan `ts-scan` dengan CWD di project
   root dan tanpa `--root`, hasilnya berisi path bersubsidi
   (`src/functions/commands/ts-scan.ts`) dan `ts-functions` akan menolak
   (`invalid` → exit 1) — padahal file tersebut valid dan memang ada di
   `src/functions/`.

`--folder <dir>` mengisi celah ini: batasi scan ke **satu pohon
subdirectory** dari project root, dengan semua path tetap relatif
terhadap project root (konvensi standard zhi, §4 `ts/scan.md`
rule 2). Berbeda dengan `--root` yang *menggeser* akar scan dan
mengubah basis relativitas, `--folder` **memfilter** — ia membatasi
*cakupan* tanpa mengubah basis relatif dari output.

> **Catatan 2026-12-22 (Fix #23):** `--root` dan `--paths` telah
> **dihapus** dari `zhi ts-scan`. `--folder` kini satu-satunya cara
> membatasi cakupan scan. `zhi ts-functions` kini **wajib** menggunakan
> `--folder` (exit 2 bila tidak diberikan); jalur lama
> `.output/ts-scan-paths.json` (hasil `--paths`) tak lagi ada.

**Default `--folder` = `src`** — bila `--folder` diberikan tanpa nilai
eksplisit, scan otomatis dibatasi ke subtree `src/` di project root.
Ini mencerminkan use-case paling umum di project zhi-cli: hampir
semua operasi scan bertujuan ke `src/`, bukan ke `templates/`,
`scripts/`, atau root repo.

Bila user **tidak** menulis `--folder` sama sekali, perilaku tidak
berubah: scan dimulai dari CWD, tanpa filter folder.

**Contoh:**

```
# --folder membatasi cakupan tapi path tetap relatif terhadap project root:
$ zhi ts-scan --folder src/functions
src/functions/commands/ts-scan.ts
src/functions/shared/audit-rules.ts
# (path tetap relatif terhadap project root — konvensi standard)

# --folder tanpa nilai = default "src":
$ zhi ts-scan --folder
src/cli/index.ts
src/functions/commands/ts-scan.ts
...
# (scan dibatasi ke subtree src/, path tetap relatif terhadap project root)
```

> Contoh `--root` di atas dihapus 2026-12-22 (Fix #23) — flag tak
> tersedia lagi.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--folder` flag **global** atau **per-subcommand**? | **Per-subcommand**, spesifik `zhi ts-scan` (bukan global). Alasannya di §3. |
| 2 | Apakah `--folder` **recursive**? | **Ya** — rekursif ke seluruh subtree di dalam folder. Filter pruning folder-ignored tetap berlaku di setiap level (aturan §4 `ts/scan.md` rule 3). |
| 3 | Basis relatif path yang dicetak? | **Selalu project root** — sama dengan default `ts-scan` tanpa `--folder` (scan dari CWD). `--folder` tidak mengubah basis relatif. _Note: `--root` dihapus Fix #23._ |
| 4 | Apakah `--folder` bisa digabung dengan `--root`? | _removed 2026-12-22 (Fix #23): `--root` tak ada lagi; `--folder` satu-satunya flag cakupan — eksklusivitas moot. |
| 5 | Apakah `--folder` bisa digabung dengan mode detail symbol (default)? | **Ya** — `--folder` hanya membatasi cakupan; mode detail symbol (default, `ScanFileJsonOutput`) tetap berlaku. Path di `ScannedFileSymbols.path` akan bersubsidi (konvensi project root, bukan relatif terhadap `--folder`). |
| 6 | Apakah `--folder` bisa digabung dengan `--save`? | **Ya** — `--folder` membatasi scan; `--save` tetap menulis file (`.output/ts-scan.json`; suffix `_src_functions` bila `--folder` diberikan). _Note: `ts-scan-paths.json` dihapus 2026-12-22 (Fix #23) — detail symbol kini satu-satunya output mode._ |
| 7 | Apakah `--folder` mengubah exit code? | **Tidak** untuk keberhasilan normal. Folder tidak ada / bukan directory → `ENV_GUARD` (3), sesuai aturan §4 `ts/scan.md` rule 7. |
| 8 | Nilai apa yang valid untuk `--folder`? | **Path relatif atau absolut** terhadap CWD, **atau tanpa nilai** (default = `src/`). Default `src/` dipilih karena hampir semua operasi scan di zhi-cli bertujuan ke `src/`, bukan `templates/`, `scripts/`, atau root repo. Path absolut yang berada di luar project root → tetap diproses (project root dicari dari CWD; bila tidak ditemukan → `ENV_GUARD`). Nilai eksplisit kosong (`--folder ""`) → `USAGE` (2). |
| 8a | Apa perilaku saat `--folder` **tidak diberikan sama sekali**? | Scan dimulai dari CWD, tanpa filter folder. `--folder` bersifat *opt-in*: flag-nya sendiri tidak aktif jika user tidak mengetiknya. _(Note: klausul `--root` dihapus Fix #23)_ |
| 9 | Apakah `--folder` mempengaruhi `--limit`? | **Tidak** — `--limit` diterapkan setelah semua filter, sama seperti saat ini. |
| 10 | Apakah `--folder` berlaku untuk subcommand lain di v1? | **Tidak** — hanya `zhi ts-scan`. Subcommand lain (`log`, `doctor`, `ts-functions`) tidak memindai file, jadi tidak ada kebutuhan. |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--print` (§3 `print.md`) dan `--save` (§3
`save.md`):

1. **Hanya `ts-scan` yang memindai file.** `zhi log`, `zhi doctor`,
   dan `zhi ts-functions` tidak melakukan file scan — `--folder`
   tidak bermakna untuk mereka. Flag global akan menyesatkan.
2. **Semantik spesifik `ts-scan`.** `--folder` berinteraksi dengan
   `--limit` — semua detail ini hanya relevan di `ts-scan`.
   _(Sebelum Fix #23, `--folder` juga berinteraksi dengan `--root`
   (eksklusif) dan `--paths` (mode path list); kedua flag tersebut
   dihapus 2026-12-22.)_ Mendokumentasikan per-subcommand lebih jujur.
3. **Konsisten dengan pola yang sudah ada** — `--limit`,
   `--print`, dan `--save` semuanya per-subcommand di `ts-scan`.
   _Note: `--root` dan `--paths` dihapus 2026-12-22 (Fix #23)._

## 4. Kenapa `--folder` Bukan Ganti `--root`

> **Moot sejak Fix #23 (2026-12-22):** `--root` telah dihapus dari
> `zhi ts-scan`. Bagian ini disimpan sebagai catatan historis tentang
> keputusan desain awal; tidak ada lagi eksklusivitas yang perlu
> didokumentasikan karena `--root` tidak tersedia.

Kedua flag tampak mirip (membatasi cakupan), tapi semantiknya berbeda
(sebelum `--root` dihapus):

| Aspek | `--root <path>` _(dihapus, Fix #23)_ | `--folder <dir>` |
|---|---|---|
| Basis relatif output | Relatif terhadap `--root` | Selalu relatif terhadap **project root** |
| Mengubah cakupan scan | Ya — scan dimulai dari `--root` | Ya — scan dimulai dari `--folder` |
| Path absolut di output | Tidak (selalu relatif terhadap `--root`) | Tidak (selalu relatif terhadap project root) |
| `ts-functions` bisa konsumsi | Hanya jika input flat (tanpa `/`) | `ts-functions` kini wajib `--folder` (Fix #23); scan in-memory, `resolveAuditTargets()` dihapus |
| Use-case utama | Scan di luar project root (repo lain, monorepo, CWD berbeda) | Scan subtree dalam project root (folder tertentu) |

`--folder` dan `--root` dulunya **saling eksklusif** (keputusan #4 §2):
memberikan keduanya sekaligus membingungkan (apakah basis relatif
mengikuti `--root` atau project root?) dan tidak ada use-case nyata
yang butuh keduanya sekaligus. _Sejak Fix #23, `--root` tak ada lagi,
jadi klausul eksklusivitas moot._

**Efek ke `ts-functions` (sejak Fix #23):** `resolveAuditTargets()`
dan `src/functions/shared/audit-targets.ts` telah **dihapus**.
`zhi ts-functions` kini **wajib** menggunakan `--folder` (exit 2
USAGE bila tidak diberikan) dan melakukan scan in-memory melalui
`scanFiles({ folder })` — tidak lagi membaca file `.output/` dari
jalur lama. Path bersubsidi dari `--folder` (mis.
`src/functions/commands/ts-scan.ts`) langsung dikonsumsi `ts-functions`
tanpa masalah.

## 5. Perilaku Rinci

### 5.1 Parser

Tambah `folder: string | undefined` ke `ScanFileFlags` di
`src/functions/commands/ts-scan.ts`:

```ts
// Sebelum Fix #23 (sejarahnya):
// export interface ScanFileFlags {
//   ext: string[];
//   root: string | undefined;  // --root: jalur lama — DIHAPUS Fix #23
//   folder: string | undefined;
//   limit: number | undefined;
//   print: boolean;
//   save: boolean;
//   paths: boolean;  // --paths: DIHAPUS Fix #23 (detail symbol kini default)
//   unknown: string[];
// }

// Sejak Fix #23 (2026-12-22) — sesuai src/functions/commands/ts-scan.ts:
export interface ScanFileFlags {
  folder: string | undefined;  // undefined = flag tidak diberikan
  limit: number | undefined;
  print: boolean;
  save: boolean;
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

- _removed 2026-12-22 (Fix #23): `--root` tak ada lagi; klausul
  eksklusivitas `--folder`/`--root` moot._
- `--folder ""` (nilai eksplisit kosong) → `USAGE` (2)
- Folder efektif (default `"src"` atau nilai yang diberikan) tidak ada
  atau bukan directory → `ENV_GUARD` (3):
  `[zhi ts-scan] folder does not exist or is not a directory: <path>`
- `--folder` berisi `..` yang keluar dari project root → tetap diproses
  (bukan error), tapi path yang dicetak akan relatif terhadap project
  root (konvensi §4 rule 2)

### 5.3 Implementasi di `scanFiles()`

Konstanta `DEFAULT_SCAN_FOLDER = "src"` ditambahkan di
`src/constants/commands/ts-scan.ts` (di samping `DEFAULT_SCAN_EXTS`;
sebelumnya `src/constants/core/scan.ts`).

`ScanOptions` di `src/types/commands/ts-scan.ts` (sejak Fix #23 — `root`
field dihapus):

```ts
// Sebelum Fix #23 (sejarahnya):
// export interface ScanOptions {
//   ext: readonly string[];
//   root?: string;    // --root: DIHAPUS Fix #23
//   folder?: string;
//   limit?: number;
// }

// Sejak Fix #23 (2026-12-22):
export interface ScanOptions {
  readonly ext: readonly string[];
  folder?: string;  // undefined = filter tidak aktif (scan dari CWD)
  limit?: number;
}
```

Handler `ts-scan.ts` (sebelum memanggil `scanFiles`, sejak Fix #23):

```ts
// flags.folder:
//   undefined → user tidak menulis --folder sama sekali → filter tidak aktif
//   "src"     → user menulis --folder tanpa nilai (default) ATAU --folder src eksplisit
//   <lainnya> → user menulis --folder <path>
const options: ScanOptions = { ext };
if (flags.folder !== undefined) options.folder = flags.folder;
if (flags.limit !== undefined) options.limit = flags.limit;
// (klausul eksklusivitas --folder/--root dihapus Fix #23 — --root tak ada)
```

Default `"src"` sudah diterapkan **di parser** (§5.1) — handler cukup
meneruskan `flags.folder` langsung. Ini menjaga logika handler tetap
ringan: `undefined` = flag tidak aktif, non-undefined = folder aktif.

`scanFiles()` di `src/functions/commands/ts-scan.ts`:

- Bila `options.folder` diberikan (non-undefined):
  - `root` efektif = `path.resolve(options.folder)` (folder sebagai
    akar scan)
  - Setelah `scanFiles()` selesai dan menghasilkan path relatif
    terhadap folder, **prefix** semua path dengan
    `path.relative(projectRoot, absFolder)` sebelum return —
    sehingga hasil selalu relatif terhadap project root.
  - Bila `projectRoot === undefined` (tidak ada project root di atas
    CWD) → `ENV_GUARD` (3): `[zhi ts-scan] no project root found; --folder requires a project root`
- Bila `options.folder` tidak diberikan: scan dari CWD, path relatif
  terhadap CWD (jalur default, tanpa filter folder).

**Catatan penting:** prefixing hanya terjadi bila `--folder` diberikan
(non-undefined). Path di `ScannedFileSymbols.path` (mode detail,
default) juga otomatis bersubsidi karena memakai hasil `scanFiles()`
yang sudah di-prefix.

### 5.4 Contoh Output

```
# Default --folder (tanpa nilai) = subtree src/ :
$ zhi ts-scan --folder
src/cli/index.ts
src/constants/shared/exit-codes.ts
src/functions/commands/doctor.ts
src/functions/commands/log.ts
src/functions/commands/ts-functions.ts
src/functions/commands/ts-scan.ts
src/functions/shared/audit-rules.ts
...
# (path relatif terhadap project root, semua di-prefix "src/")
# Note: audit-targets.ts dihapus Fix #23; tak lagi muncul di hasil scan.

# --folder eksplisit ke subtree tertentu:
$ zhi ts-scan --folder src/functions
src/functions/commands/doctor.ts
src/functions/commands/log.ts
src/functions/commands/ts-functions.ts
src/functions/commands/ts-scan.ts
src/functions/shared/audit-rules.ts
src/functions/shared/ensure-zhi-dir.ts
src/functions/flags/save.ts

# Mode detail symbol (default) + --folder:
$ zhi ts-scan --folder src/functions
src/functions/commands/doctor.ts
  [fn]  * runDoctorChecks   [473-513]
  [fn]  *~ handleDoctor     [590-643]
  [ty]  * DoctorContext     [22-27]
...

# Mode detail symbol + --folder eksplisit + --print:
$ zhi ts-scan --folder src/functions --print
{
  "root": "src/functions",
  "ext": ["ts", "tsx", "mts"],
  "total": 15,
  "truncated": false,
  "files": [
    {
      "path": "src/functions/commands/doctor.ts",
      ...
    }
  ]
}

# Mode --paths (path list, opt-out) + --folder:
# _removed 2026-12-22 (Fix #23): --paths tak ada lagi; detail symbol
# kini satu-satunya output mode._
```

## 6. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/commands/ts-scan.ts` | Tambah `folder?: string` ke `ScanOptions`. Fix #23: `root` field dihapus dari `ScanOptions` dan `ScanFileFlags`. |
| `src/functions/commands/ts-scan.ts` | `scanFiles()`: handle `options.folder` — resolve folder sebagai akar I/O, prefix hasil dengan path relatif project root. Fix #23: klausul eksklusivitas `--folder`/`--root` dihapus (`--root` tak ada lagi). |
| `src/functions/commands/ts-scan.ts` | Tambah `folder` ke `ScanFileFlags` + parser (di `functions/` sejak Fix #19; handler sudah pindah dari `cli/`). Fix #23: `--root` dan `--paths` dihapus dari parser (keduanya kini → `unknown` → USAGE 2). Usage string: `[--folder <dir>]` |
| `src/functions/commands/ts-functions.ts` | Fix #23: `resolveAuditTargets()` & `audit-targets.ts` **dihapus**. `ts-functions` kini wajib `--folder` (exit 2 bila tidak diberikan); scan in-memory via `scanFiles({ folder })`. |
| `src/cli/index.ts` | **Tidak berubah** — `--folder` tidak global |
| `docs/id/proposals/commands/ts-scan.md` | Update §3 Interface CLI (tambah `--folder`), §4 Aturan (tambah rule 10 untuk `--folder`), §4.1 (path bersubsidi saat `--folder`), §5 (update `ScanOptions` + `scanFiles()`) |

## 7. Keterbatasan v1

- _removed 2026-12-22 (Fix #23): klausul tentang `ts-functions` tak bisa
  mengonsumsi output `--folder` sudah tak relevan — `resolveAuditTargets()`
  & `audit-targets.ts` dihapus; `ts-functions` kini wajib `--folder`
  dan melakukan scan in-memory, langsung mengonsumsi path bersubsidi._
- Tidak ada `--folder` di subcommand lain (`log`, `doctor` tidak
  memindai file; tidak ada kebutuhan).
- `--folder` tidak mempengaruhi `--limit` — limit diterapkan setelah
  semua filter (aturan §4 `ts/scan.md`).
- Tidak ada validasi bahwa folder masih berada di dalam project root
  secara eksplisit (bila user menulis path absolut yang kebetulan
  mengarah ke folder di luar project root, path relatif akan
  mengandung `../` — perilaku ini sama dengan jalur CWD saat `--folder`
  tidak diberikan).

## 8. Arah v2

- _done 2026-12-22 (Fix #23): `resolveAuditTargets()` tak perlu di-update
  lagi — flag dihapus, `ts-functions` kini scan in-memory via `--folder`,
  dan path bersubsidi langsung didukung._
- `--folder` untuk subcommand lain bila muncul kebutuhan (mis.
  `zhi vcs commit --folder src/` untuk scope commit hanya ke folder
  tertentu).
- `--folder` mendukung glob (`--folder "src/*/tests"`) — v2,
  butuh library glob atau implementasi sendiri (sama dengan
  `--include` glob di §7 `ts/scan.md`).

## 9. Definition of Done

**Default `--folder` (tanpa nilai) = `src`:**
- `zhi ts-scan --folder` menghasilkan path bersubsidi yang di-prefix
  dengan `src/` (relatif terhadap project root), exit 0. Setara dengan
  `zhi ts-scan --folder src` eksplisit.
- `zhi ts-scan --folder` di project root `E:\zhi\zhi-cli` menghasilkan
  path seperti `src/functions/commands/ts-scan.ts`, `src/cli/index.ts`, dst.

**`--folder` dengan nilai eksplisit:**
- `zhi ts-scan --folder src/functions` menghasilkan path bersubsidi
  (`src/functions/shared/audit-rules.ts`, dst.), exit 0, terurut alfabetis.
- `zhi ts-scan --folder src/nonexistent` → exit 3 (`ENV_GUARD`),
  pesan: `[zhi ts-scan] folder does not exist or is not a directory: src/nonexistent`
- `zhi ts-scan --folder ""` → exit 2 (`USAGE`).

**_removed 2026-12-22 (Fix #23): Klausul eksklusivitas `--folder` /
`--root` dihapus — `--root` tak ada lagi._**

**Mode detail symbol (default) dengan `--folder`:**
- `zhi ts-scan --folder src/functions --print` menghasilkan
  `ScanFileJsonOutput` di mana semua `files[].path` bersubsidi
  (`src/functions/commands/ts-scan.ts`), dan envelope `root` = `src/functions`.
- `zhi ts-scan --folder --print` (default, tanpa nilai) → envelope
  `root` = `src`, semua `files[].path` di-prefix `src/`.

**_removed 2026-12-22 (Fix #23): Klausul mode `--paths` dihapus — flag tak
ada lagi; detail symbol kini satu-satunya output mode._**

**`--save`:**
- `zhi ts-scan --folder src/functions --save` menulis
  `.output/ts-scan_src_functions.json` berisi `ScanFileJsonOutput`
  (mode detail, satu-satunya output mode sejak Fix #23),
  exit 0, stderr: `[zhi ts-scan] saved .output/ts-scan_src_functions.json (N files)`.
- _Note: `.output/ts-scan-paths.json` & `ts-scan-paths_*.json` tak ada
  lagi sejak Fix #23._

**Perilaku tanpa `--folder`:**
- `zhi ts-scan` (tanpa flag apa pun) → scan dari CWD, path relatif
  terhadap CWD, exit 0.
- _removed 2026-12-22 (Fix #23): klausul `--root` dihapus — flag tak ada lagi._

**Kombinasi dengan flag lain:**
- `zhi ts-scan --folder src/functions` hanya menampilkan
  file `.ts` di dalam `src/functions/`.
- `zhi ts-scan --folder --limit 5` menampilkan 5 file pertama dari
  subtree `src/`, path bersubsidi.

- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
