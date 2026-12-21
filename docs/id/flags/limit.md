# Proposal: `--limit` — Batasi Jumlah Hasil yang Dikembalikan

> Status: **TERIMPLEMENTASI** (v1, 2026-12-21) — `zhi ts-scan --limit`.
> Diupdate: 2026-12-22 (`--symbols` dihapus, detail symbol jadi default;
> `--paths` opt-out ke bentuk path list).
> Dibuat: 2026-12-22.

## 1. Konteks

`zhi ts-scan` memindai seluruh project dan mengembalikan daftar file
yang cocok. Untuk project besar, output bisa ratusan hingga ribuan baris —
banyaknya melebihi yang dibutuhkan untuk sebagian use-case:

1. **Cek cepat** — user hanya ingin melihat file pertama untuk memastikan
   scan berjalan benar, tanpa perlu scrolling seluruh daftar.
2. **CI gate ringan** — pipeline ingin memverifikasi bahwa *minimal ada*
   N file di subtree tertentu (mis. `src/functions/`) tanpa memproses
   seluruh daftar.
3. **Input terkontrol untuk `ts-functions`** — mengaudit subset kecil
   saat development (`--limit 3` cukup untuk mencoba rule baru) tanpa
   memuat seluruh `src/functions/`.
4. **Envelope detail symbol (default)** — `ScanFileJsonOutput` memuat
   `total` (jumlah file sebelum `--limit`) dan `truncated`
   (boolean: apakah `--limit` memang memotong hasil). Konsumen dapat
   membedakan "scan benar-benar hanya menemukan N file" dari
   "scan menemukan M file tapi hanya N yang ditampilkan".

Flag `--limit <n>` mengisi kebutuhan ini: memotong daftar hasil ke
`n` entri pertama (setelah sort alfabetis), tanpa mengubah semantik
scan-nya.

**Default: tidak ada limit** — bila `--limit` tidak diberikan, seluruh
hasil dikembalikan. Perilaku lama (tanpa `--limit`) tidak berubah.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--limit` flag **global** atau **per-subcommand**? | **Per-subcommand**, spesifik `zhi ts-scan` (v1). Tidak ada subcommand lain yang mengembalikan daftar file saat ini. Alasannya di §3. |
| 2 | Apakah `--limit` mengubah *scan* (I/O) atau hanya *output* (filter)? | Hanya **output** — `scanFiles()` tetap memindai seluruh subtree; `--limit` dipotong di handler *setelah* scan selesai (bukan short-circuit di `scanFiles()`). Konsekuensi: `total` di envelope detail symbol selalu angka pre-limit, bukan jumlah file yang dipotong. |
| 3 | Apakah `--limit` memotong hasil atau *window* temporal? | Memotong hasil (list), bukan window temporal. Tidak ada notion "N file terakhir" — selalu N file pertama dari daftar yang sudah di-sort alfabetis. |
| 4 | Nilai valid `--limit`? | **Wajib bilangan bulat ≥ 1** — nilai harus berupa integer dan minimal 1. Aturan validasi: (a) `Number.isInteger(n)` harus `true` (non-integer seperti `2.5` → `USAGE`); (b) `n >= 1` harus terpenuhi (`0`, negatif → `USAGE`); (c) input non-numerik (`abc`, `""`) → `USAGE`. `--limit 1` legal (minimal, 1 file pertama). |
| 5 | Apakah `--limit` mengubah exit code? | **Tidak** — bila scan sukses dan `--limit` diberikan, exit tetap `OK` (0). 0 hasil (tidak ada file cocok) tetap exit `OK` dengan pesan stderr `(no files matched)`. |
| 6 | Apakah `--limit` bisa digabung dengan `--print`? | **Ya** — stdout berisi JSON array dengan ≤ N entri. Tanpa `--limit`, stdout memuat seluruh array. |
| 7 | Apakah `--limit` bisa digabung dengan `--save`? | **Ya** — file `.output/` hanya memuat ≤ N entri (sesuai hasil yang dipotong). |
| 8 | Apakah `--limit` bisa digabung dengan mode detail symbol (default)? | **Ya** — `--limit` memotong `files[]` di `ScanFileJsonOutput`. Envelope `total` = jumlah file cocok **sebelum** `--limit`; `truncated` = `true` bila `--limit` diberikan **dan** `total > limit`. Lihat §4.3 untuk detail. |
| 9 | Apakah `--limit` bisa digabung dengan `--folder`? | **Ya** — `--limit` dipotong setelah scan subtree `--folder` selesai. Order: filter folder → sort → limit (set extension `{ts,tsx,mjs}` hardcode, tak ada filter ext). |
| 10 | Apakah `--limit` bisa digabung dengan `--root` (jalur lama)? | **Ya** — `--limit` dipotong setelah scan subtree `--root` selesai. Sama seperti `--folder`: filter root → sort → limit. |
| 11 | Apakah `--limit` bisa digabung dengan `--ext`? | **Tidak relevan** — flag `--ext` dihapus (update 2026-12-22; set `{ts,tsx,mjs}` hardcode). `--limit` tetap bekerja: sort → limit. |
| 12 | `--limit` dengan `total === limit` (pasang persis)? | `truncated = false` — tidak ada file yang terpotong. `total` tetap dilaporkan. |
| 13 | Apakah `--limit` mempengaruhi validasi `.output/scan-file.json` di `ts-functions`? | **Tidak** — `--limit` adalah flag `ts-scan`, bukan input `ts-functions`. Bila user ingin audit subset, gunakan `--limit` di `ts-scan` lalu simpan; `ts-functions` membaca file hasil `--save` apa adanya (termasuk bila di-limit). |
| 14 | Apakah `--limit` berlaku untuk subcommand lain di v1? | **Tidak** — hanya `zhi ts-scan`. `zhi log`, `zhi doctor`, `zhi ts-functions` tidak menerima daftar file dari scan, jadi `--limit` tidak bermakna untuk mereka. |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--folder` (§3 `folder.md`) dan `--print`
(§3 `print.md`):

1. **Hanya `ts-scan` yang mengembalikan daftar file.** Subcommand lain
   (`log`, `doctor`, `ts-functions`) tidak memindai file — `--limit`
   tidak bermakna untuk mereka. Flag global akan menyesatkan user.
2. **Semantik spesifik `ts-scan`.** `--limit` berinteraksi dengan
   `--folder` (filter cakupan), `--root`
   (jalur lama), mode detail symbol (envelope `total`/`truncated`),
   `--paths` (mode path list) — semua detail ini hanya relevan di
   `ts-scan`.
3. **Konsisten dengan pola yang sudah ada** — `--root`,
   `--folder`, `--limit`, `--print`, `--save`, dan `--paths` semuanya
   per-subcommand di `ts-scan`.

## 4. Perilaku Rinci

### 4.1 Parser

Tambah `limit: number | undefined` ke `ScanFileFlags` di
`src/functions/commands/ts-scan.ts` (sejak Fix #19 handler di `functions/`,
bukan `cli/`):

```ts
export interface ScanFileFlags {
  ext: string[];
  root: string | undefined;
  folder: string | undefined;
  limit: number | undefined;  // baru; undefined = tidak ada limit
  print: boolean;
  save: boolean;
  paths: boolean;   // --paths: mode path list (opt-out, default = detail symbol)
  unknown: string[];
}
```

Parser (value-taking, single value):

```ts
case "--limit": {
  const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
  if (next === undefined || next.startsWith("-")) {
    // --limit tanpa nilai → USAGE (2)
    flags.unknown.push("--limit");
    i += 1;
  } else {
    const n = Number(next);
    // Validasi: wajib integer dan minimal 1
    if (!Number.isInteger(n) || n < 1) {
      // Kasus ditolak: 0, negatif, non-integer (2.5), non-numerik ("abc")
      flags.unknown.push("--limit");
      flags.unknown.push(next);
      i += 2;
    } else {
      flags.limit = n;
      i += 2;
    }
  }
  break;
}
```

**Catatan:** validasi wajib dilakukan di parser, bukan di handler:
- **Wajib number** — `Number(next)` menghasilkan `NaN` untuk string
  non-numerik (`abc`, `""`) → `Number.isInteger(NaN)` = `false` →
  ditolak. Input harus berupa representasi integer valid.
- **Minimal 1** — `n < 1` mencakup `0` dan semua nilai negatif.
- Kasus ditolak masuk `unknown[]` → pesan error spesifik:
  `[zhi ts-scan] Unknown option(s): --limit, 0` → exit `USAGE` (2).

### 4.2 Aturan

- `--limit` dipotong **setelah** semua filter lain (folder, ext, sort).
  Order: scan → filter ext → filter folder (atau root) → sort alfabetis
  → potong N entri pertama.
- 0 hasil = exit `OK`, pesan stderr: `[zhi ts-scan] (no files matched)`.
  `--limit` tidak mengubah exit code pada kasus ini.
- Bila `--limit` diberikan dan jumlah hasil scan > `--limit`, hanya
  N file pertama yang dicetak/dikembalikan. **Tanpa** pesan
  tambahan di stderr (tidak ada baris `... (M more)` — stdout tetap
  bersih, konsisten dengan aturan `--print`).
- `--limit 1` legal — hanya file pertama (secara alfabetis) yang
  dikembalikan.

### 4.3 Mode detail symbol (default) + `--limit`

`ScanFileJsonOutput` (envelope) di `ts/scan.md` §4.2

- `total` = jumlah file yang cocok dengan scan **sebelum** `--limit`
  diterapkan (selalu angka pre-truncation).
- `truncated` = `true` hanya bila `--limit` diberikan **dan**
  `total > limit`. Bila `total <= limit` atau `--limit` tidak diberikan,
  `truncated = false`.
- `files[]` hanya memuat ≤ `limit` entri (potongan dari daftar yang
  sudah di-sort).

Contoh:

```json
{
  "root": "src/functions",
  "ext": ["ts", "tsx", "mjs"],
  "total": 15,
  "truncated": true,
  "files": [
    { "path": "src/functions/shared/audit-rules.ts", "functions": [...] },
    { "path": "src/functions/shared/audit-targets.ts", "functions": [...] }
  ]
}
```

(Di atas: `zhi ts-scan --limit 2 --folder src/functions --print`;
15 file cocok, hanya 2 yang ditampilkan, `truncated: true`.)

### 4.4 Mode `--paths` (path list) + `--limit`

Dengan `--paths`, `--limit` hanya memotong array `string[]`. Tidak ada
envelope; hanya baris-baris path di stdout atau entri JSON array.

### 4.5 `--save` + `--limit`

`--save` menulis hasil **yang sudah di-limit** (≤ N entri) ke
`.output/scan-file*.json`. Nama file mengikuti aturan `save.md` §4a:
- Mode detail (default), tanpa `--folder`: `.output/scan-file.json`
- Mode detail + `--folder src/functions`: `.output/scan-file_src_functions.json`
- Mode `--paths`, tanpa `--folder`: `.output/scan-file-paths.json`
- Mode `--paths` + `--folder src/functions`: `.output/scan-file-paths_src_functions.json`

Pesan stderr: `[zhi ts-scan] saved <path> (N files)` — `N` = jumlah
entri setelah limit (bukan total pre-limit).

## 5. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/commands/ts-scan.ts` | Tambah `limit?: number` ke `ScanOptions` (sudah ada sejak awal, tapi perlu dikonfirmasi bahwa `scanFiles()` meneruskannya ke potongan hasil). Tambah `truncated?: boolean` ke `ScanFileJsonOutput` bila belum ada. |
| `src/functions/commands/ts-scan.ts` | `scanFiles()`: setelah filter + sort, bila `options.limit !== undefined` → potong `result` ke `options.limit` entri pertama. Return `ScanResult` (mode `--paths`) atau `ScanFileJsonOutput` (mode detail, default). Di mode detail: set `total` = pre-limit count, `truncated` = `(limit !== undefined && total > limit)`. |
| `src/functions/commands/ts-scan.ts` | Tambah `limit: number | undefined` ke `ScanFileFlags` + parser (validasi integer ≥ 1). Teruskan ke `ScanOptions`. Update usage string: `[--limit <n>]`. (Sejak Fix #19: handler di `functions/`, bukan `cli/`.) |
| `src/cli/index.ts` | **Tidak berubah** — `--limit` tidak global. |
| `docs/id/commands/ts/scan.md` | Update §3 (tambah `--limit` di Options), §2 (keputusan #7 sudah ada), §4.2 (tambah `truncated` di `ScanFileJsonOutput` bila belum), §8 DoD. |

## 6. Keterbatasan v1

- `--limit` tidak short-circuit scan — `scanFiles()` tetap memindai
  seluruh subtree sebelum memotong. Untuk project dengan ribuan file,
  overhead I/O tetap ada meski user hanya mau 1 file. Optimisasi
  short-circuit adalah item v2.
- Tidak ada `--limit` di subcommand lain (`log`, `doctor`,
  `ts-functions`) di v1 — mereka tidak mengembalikan daftar file.
- `--limit` tidak bisa dipakai untuk *window* ("file ke-N sampai
  ke-M") — hanya potong N pertama.
- Tidak ada pesan di stderr yang mengindikasikan hasil dipotong
  (stdout tetap 100% bersih). Konsumen harus cek `total` vs
  `files.length` (mode detail, default) atau jumlah baris stdout
  (mode `--paths`) untuk tahu apakah truncation terjadi.

## 7. Arah v2

- **Short-circuit di `scanFiles()`** — hentikan DFS begitu N file
  terkumpul (hemat I/O untuk project besar).
- `--limit` di `zhi log` — batasi N entry terbaru dari log.
- `--limit` di `zhi doctor` — batasi N check (bila ada mode subset).
- `--limit` di `zhi ts-functions` — batasi N file yang diaudit
  (subset untuk development rule baru).
- Window: `--limit <n> --offset <m>` (skip m, ambil n) — butuh
  perubahan urutan sort (mungkin `--sort` juga v2).
- `--limit` dengan glob `--include` (v2, §7 `ts/scan.md`).

## 8. Definition of Done

**Mode detail symbol (default):**
- `zhi ts-scan --limit 3 --print` menghasilkan `ScanFileJsonOutput`
  dengan `files.length` = 3 (bila ≥ 3 file cocok) dan `total` =
  jumlah pre-limit; valid `JSON.parse()`.
- `zhi ts-scan --folder src/functions --limit 3 --print` menghasilkan
  `ScanFileJsonOutput`:
  - `total` = jumlah file `.ts` di `src/functions/` (pre-limit, mis. 8)
  - `truncated` = `true` (8 > 3)
  - `files.length` = 3
- `zhi ts-scan --folder src/functions --limit 10 --print`
  (10 ≥ total 8):
  - `total` = 8
  - `truncated` = `false`
  - `files.length` = 8
- `zhi ts-scan --folder src/functions --limit 3 --save` menulis
  `.output/scan-file_src_functions.json` berisi `ScanFileJsonOutput`
  dengan ≤ 3 entri di `files[]`, exit `OK`.
- `zhi ts-scan --limit 3` (mode teks, default) menampilkan 3 blok
  file pertama, exit `OK`.

**Mode `--paths` (path list, opt-out):**
- `zhi ts-scan --paths --limit 3` menampilkan tepat 3 baris path
  pertama (secara alfabetis), exit `OK`, stdout bersih.
- `zhi ts-scan --paths --limit 3 --print` menghasilkan JSON array
  `string[]` dengan tepat 3 entri, valid `JSON.parse()`.
- `zhi ts-scan --paths --folder src/functions --limit 3 --save`
  menulis `.output/scan-file-paths_src_functions.json` berisi ≤ 3
  entri (path bersubsidi), exit `OK`.
- `zhi ts-scan --paths --root src/functions --limit 2` → 2 file
  flat (jalur lama, relatif terhadap `--root`), exit `OK`.

**Validasi nilai `--limit`:**
- `zhi ts-scan --limit 0` → exit `USAGE` (2), pesan
  `[zhi ts-scan] Unknown option(s): --limit, 0`
  (minimal 1 — 0 tidak valid).
- `zhi ts-scan --limit -1` → exit `USAGE` (2), pesan
  `[zhi ts-scan] Unknown option(s): --limit, -1`
  (minimal 1 — negatif tidak valid).
- `zhi ts-scan --limit 2.5` → exit `USAGE` (2), pesan
  `[zhi ts-scan] Unknown option(s): --limit, 2.5`
  (wajib integer — desimal tidak valid).
- `zhi ts-scan --limit abc` → exit `USAGE` (2), pesan
  `[zhi ts-scan] Unknown option(s): --limit, abc`
  (wajib number — string non-numerik tidak valid).
- `zhi ts-scan --limit` (tanpa nilai) → exit `USAGE` (2).
- `zhi ts-scan --limit 1` → exit `OK`, menampilkan 1 blok file
  pertama (batas minimal, legal).

**Kasus umum:**
- `zhi ts-scan` (tanpa `--limit`) → seluruh hasil dikembalikan,
  `truncated` = `false` di mode detail; tidak ada `truncated` di
  mode `--paths` (mode `--paths` tidak menghasilkan envelope).
- `zhi ts-scan --limit 5` di project dengan hanya 3 file `.ts`
  → 3 entri, exit `OK` (limit tidak menambah file yang tidak ada).
- 0 hasil dengan `--limit`: `zhi ts-scan --paths --limit 5`
  → exit `OK`, pesan stderr `[zhi ts-scan] (no files matched)`.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
