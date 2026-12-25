# Proposal: `--save` — Simpan Hasil Command ke `.output/`

> Status: **TERIMPLEMENTASI** (v1, 2026-12-21) — `log` & `ts-scan` + helper `output-dir.ts`.
> §4a (suffix nama file berdasarkan `--folder`): **TERIMPLEMENTASI** (Fix #9, 2026-12-22).
> Dibuat: 2026-12-21. Diupdate: 2026-12-22 (§4a implemented; `--root` & `--paths` dihapus — Fix #23;
> `ts-scan-paths*.json` tak ada lagi; `ts-functions` wajib `--folder`).
> Diupdate: 2026-12-23 (Fix #34: `--save` v2 → `.txt` compact, bukan `.json` indent).
> Diupdate: 2026-12-23 (Fix #35 — v3: `--save` ikut format flag — `--json` →
> `.json` compact, `--print`/default → `.txt` berisi **teks P1** (bukan JSON).
> Tabel di §4 kini v3).

## 2a. Kontrak v3 (Fix #35, 2026-12-23) — Ringkas

| Flag | File `.output/` | Isi file |
|---|---|---|
| `--save` saja | `<name>.txt` | teks P1 (sama dengan stdout default) |
| `--print --save` | `<name>.txt` | teks P1 (sama dengan stdout `--print`) |
| `--json --save` | `<name>.json` | JSON compact (sama dengan stdout `--json`) |

Aturan: ekstensi file ditentukan oleh **format flag**, bukan oleh `--save`.
`--save` hanya memutuskan *apakah disimpan*; isinya mengikuti mode output.

## 1. Konteks

`zhi log` dan `zhi ts-scan` saat ini hanya bisa mengeluarkan data ke
**stdout** — teks (default) atau JSON (dengan `--print`, lihat
`docs/id/proposals/flags/print.md`). Ini cocok untuk pipe (`| head`, `| wc -l`), tapi
tidak ada cara bawaan untuk **menyimpan** hasil sebagai artefak file.

`AGENTS.md` sudah mendefinisikan `.output/` sebagai *scratch directory*
untuk artefak hasil generate/preview:

> `.output/` is the scratch directory for generated/preview artifacts —
> never imported or bundled.

Flag `--save` mengisi celah itu: menulis hasil command ke `.output/` sebagai
file JSON, sehingga agen atau pipeline lain bisa mengonsumsi file-nya tanpa
perlu menangkap stdout.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--save` flag **global** atau **per-subcommand**? | **Per-subcommand** (bukan global), sama persis dengan `--print`. Alasan di §3. |
| 2 | `--save` menyimpan format apa? | **v1:** JSON, persis seperti bentuk `--print`. **v3 (Fix #35):** ikut format flag — `--json` → `.json` berisi JSON compact; `--print`/default → `.txt` berisi **teks P1** (rendering teks yang sama dengan stdout, bukan JSON). Aturan v3: *isi file identik dengan payload stdout pada mode yang sama; ekstensi ditentukan flag format* (lihat §2a). |
| 3 | Nama file tujuan? | **v1:** `.output/log.json`, `.output/ts-scan.json` (nama subcommand, `:` diganti `-`). **v2 (Fix #34, 2026-12-23):** `.output/log.txt`, `.output/ts-scan.txt`, `.output/doctor.txt`, dst. — semua `.json` → `.txt` (compact, single-line JSON inside). Ditulis ulang (overwrite) setiap kali dijalankan. **Dengan `--folder` (§4a):** nama file di-*suffix* berdasarkan folder: `--folder src` → `.output/ts-scan_src.txt`; `--folder src/functions` → `.output/ts-scan_src_functions.txt` (slash diganti underscore; lihat §4a). |
| 4 | Apakah `--save` mengubah keluaran **stdout**? | **Tidak** — stdout tetap perilaku default (teks) atau `--print` (JSON) seperti biasa. `--save` adalah *efek samping tambahan*, bukan pengganti. |
| 5 | Apakah `--save` mengubah exit code? | **Tidak** untuk keberhasilan normal — tetap `OK`. Kegagalan penulisan file (mis. izin filesystem) → `FAIL` (1), bukan `USAGE`. |
| 6 | Bagaimana jika tidak ada data (mis. `ts-scan` tanpa kecocokan)? | **File tetap ditulis** berisi `[]` (array kosong), exit tetap `OK` — konsumen boleh mengandalkan file-nya pasti ada setelah command sukses. |
| 7 | Pesan sukses disimpan di mana? | **stderr** satu baris, mis. `[zhi log] saved .output/log.json (13 entries)` — stdout tetap 100% bersih (teks-nya atau JSON-nya), konsisten dengan aturan `--print` §4 `print.md`. |
| 8 | Apakah `--save` bisa digabung dengan `--print`? | **Ya** — keduanya independen: `--print` mengontrol stdout, `--save` mengontrol file. `zhi log --print --save` = JSON ke stdout **dan** JSON ke file (identik). |
| 9 | Subcommand apa yang punya `--save` di v1? | `zhi log` (mode list, bukan `clear`), `zhi ts-scan`, `zhi doctor`, dan `zhi ts-functions` — sama dengan cakupan `--print`. |
| 10 | Apakah `zhi log clear --save` valid? | **Tidak** — `clear` adalah efek-samping, bukan data. `--save` di mode `clear` ditolak eksplisit dengan pesan "[zhi log] --save is not valid with clear" → `USAGE` (2). |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--print` (§3 `print.md`), ditambah satu alasan
spesifik:

1. **Tidak semua subcommand menghasilkan data** — `zhi log clear`,
   `zhi vcs commit` (ke depan) tidak punya *hasil* yang bisa disimpan
   secara bermakna; memaksakan flag global menyesatkan user.
2. **Nama file tujuan berbeda-beda per subcommand** (`log.json` vs
   `ts-scan.json`) — satu flag global tidak bisa menjanjikan nama file
   yang sama; lebih jujur mendokumentasikan per-subcommand.
3. **Konsisten dengan pola yang sudah ada** — `log` dan `ts-scan` sudah
   mendefinisikan `--print` di parser lokal mereka; `--save` mengikuti
   pola yang sama persis (satu flag, satu subcommand, satu tempat
   didokumentasikan).

## 4. Perilaku Rinci

**Default (tanpa `--save`)**: tidak ada yang ditulis ke `.output/` —
perilaku semua command tidak berubah.

**Dengan `--save`**:

| Subcommand | File | Isi (JSON) |
|---|---|---|
| `zhi log` | `.output/log.json` | `LogEntry[]` (sesuai `src/types/commands/log.ts`) |
| `zhi ts-scan` (detail, default) | `.output/ts-scan.json` | `ScanFileJsonOutput` (envelope; sesuai `src/types/commands/ts-scan.ts`) |
| `zhi ts-scan --paths` _(dihapus, Fix #23)_ | _file `ts-scan-paths.json` tak ada lagi_ | _removed 2026-12-22 (Fix #23): `--paths` tak ada; detail symbol satu-satunya output mode_ |
| `zhi doctor` | `.output/doctor.json` | `DoctorCheck[]` (sesuai `src/types/commands/doctor.ts`) |
| `zhi ts-functions` | `.output/ts-functions.json` | `AuditFileReport[]` (sesuai `src/types/commands/ts-functions.ts`) |
| `zhi doctor --health` | `.output/health.json` | `HealthCheck[]` (sesuai `src/types/flags/health.ts`) |

**Dengan `--folder` (§4a):** nama file di-*suffix* berdasarkan nilai
`--folder` yang efektif (default `src` bila flag tanpa nilai). Aturan
penamaan:

- Basis nama tetap: `ts-scan` (mode detail symbol, satu-satunya output
  mode sejak Fix #23). _Basis `ts-scan-paths` (mode `--paths`) dihapus
  2026-12-22 (Fix #23)._
- Suffix = nilai `--folder` dengan semua `/` dan `\` diganti `_`:
  - `--folder src` → `ts-scan_src.json`
  - `--folder src/functions` → `ts-scan_src_functions.json`
  - `--folder` (default, tanpa nilai) → sama dengan `--folder src`
    → `ts-scan_src.json`
- File **berbeda** dari `.output/ts-scan.json` (tanpa `--folder`)
  — keduanya bisa co-exist, tidak saling overwrite.

| Subcommand + flag | File |
|---|---|
| `zhi ts-scan --save` (tanpa `--folder`) | `.output/ts-scan.json` |
| `zhi ts-scan --root src --save` _(dihapus, Fix #23)_ | _file tak ada lagi — `--root` tak tersedia_ |
| `zhi ts-scan --folder --save` | `.output/ts-scan_src.json` |
| `zhi ts-scan --folder src/functions --save` | `.output/ts-scan_src_functions.json` |
| `zhi ts-scan --folder src/cli --paths --save` _(dihapus, Fix #23)_ | _file tak ada lagi — `--paths` tak tersedia_ |

> **Update 2026-12-22 (Fix #23):** `--root` dan `--paths` telah
> **dihapus** dari `zhi ts-scan`. File `.output/ts-scan-paths*.json`
> tak ada lagi. `zhi ts-functions` kini wajib `--folder` (exit 2 bila
> tidak diberikan) dan melakukan scan in-memory via `scanFiles({ folder })`
> — tidak lagi membaca file dari jalur lama `.output/`.

Aturan umum:

- File ditulis dengan `JSON.stringify(data, null, 2)` (sama dengan
  `--print`), diakhiri newline.
- File tujuan di-overwrite penuh setiap kali (`writeFile`), bukan
  di-append — `.output/` adalah scratch, bukan arsip.
- Direktori `.output/` dibuat otomatis bila belum ada
  (`mkdir -p` semantics). `.output/` sudah di-gitignore, jadi tidak ada
  efek ke repo.
- Path yang dicetak di stderr adalah **path relatif**
  (`.output/log.json`), konsisten dengan gaya output teks zhi.
- Penulisan terjadi **setelah** data berhasil dikumpulkan (mis. scan
  selesai, log terbaca) — jika data-nya sendiri gagal, exit code
  mengikuti error tersebut dan **tidak** ada file yang ditulis.

## 4a. Suffix Nama File Berdasarkan `--folder` (Fix #9)

> Status: **TERIMPLEMENTASI** (Fix #9, 2026-12-22).
> Bergantung pada `--folder` di `ts-scan` (Fix #8, `docs/id/proposals/flags/folder.md`).

### Masalah yang Diatasi

Tanpa `--folder`, satu file `.output/ts-scan.json` dipakai untuk semua
scan — hasil scan `--folder src/functions` dan scan CWD tidak bisa
dibedakan, dan pipeline `ts-functions` hanya bisa membaca salah satu.
_(Note: klausa `--root` di sini sudah tak relevan sejak Fix #23 —
`--root` dihapus; `--folder` satu-satunya cara membatasi cakupan scan.)_
Dengan `--folder`, hasil scan subtree yang berbeda (mis. `src/functions`
vs. `src/cli`) harus bisa disimpan **separuh** agar konsumen tidak
menggunakan input yang salah.

### Aturan Penamaan

- Basis nama = nama subcommand (satu-satunya yang mendukung `--folder`
  di v1 = `ts-scan`):
  - mode detail symbol (satu-satunya output mode sejak Fix #23): `ts-scan`
  - _Basis `ts-scan-paths` (mode `--paths`) dihapus 2026-12-22 (Fix #23)._
- Suffix = nilai efektif `--folder` (default `src` bila flag tanpa
  nilai), semua separator path (`/` dan `\`) diganti `_`:

  | `--folder` | Nilai efektif | Suffix | File hasil (mode detail, default) |
  |---|---|---|---|
  | `--folder` (tanpa nilai) | `src` | `_src` | `.output/ts-scan_src.json` |
  | `--folder src` | `src` | `_src` | `.output/ts-scan_src.json` |
  | `--folder src/functions` | `src/functions` | `_src_functions` | `.output/ts-scan_src_functions.json` |
  | `--folder src/cli/commands` | `src/cli/commands` | `_src_cli_commands` | `.output/ts-scan_src_cli_commands.json` |

- _removed 2026-12-22 (Fix #23): klausa `--paths` dengan `--folder` dihapus — flag tak ada lagi._
- File **tanpa** `--folder`: `.output/ts-scan.json` (mode detail,
  satu-satunya output mode sejak Fix #23).
  _File `.output/ts-scan-paths.json` tak ada lagi sejak Fix #23._
- File dengan suffix **tidak saling menimpa** antar nilai `--folder`
  yang berbeda; tapi nilai sama (mis. `--folder` dan `--folder src`)
  menimpa file yang sama — overwrite, konsisten aturan §4.
- **Konsekuensi untuk `ts-functions` (§4a `ts/functions.md`):**
  pipeline baru dengan `--folder`:
  ```
  zhi ts-scan --folder src/functions --save
      → .output/ts-scan_src_functions.json
      (path bersubsidi, relatif terhadap project root)

  zhi ts-functions --folder src/functions
      → auto-scan in-memory, bypass .output/ts-scan.json
      → audit jalan, exit code sesuai temuan
  ```
  File `.output/ts-scan_src_functions.json` bisa dikonsumsi manual
  atau oleh pipeline lain; `ts-functions --folder` tidak
  membacanya (scan in-memory, bukan dari file).

### Aturan `--save` untuk `ts-functions --folder`

`zhi ts-functions --folder src/functions --save` →
`.output/ts-functions_src_functions.json` (suffix sama, basis
`ts-functions` — update 2026-12-22: basis nama lama `audit-functions`
diganti nama command). File tanpa `--folder` tetap
`.output/ts-functions.json`.

| Command + flag | File |
|---|---|
| `zhi ts-functions --save` | `.output/ts-functions.json` |
| `zhi ts-functions --folder --save` | `.output/ts-functions_src.json` |
| `zhi ts-functions --folder src/functions --save` | `.output/ts-functions_src_functions.json` |

### Dampak Implementasi

| File | Aksi |
|---|---|
| `src/functions/commands/ts-scan.ts` | Bila `flags.save && flags.folder !== undefined`: nama file = basis + suffix. Basis: `ts-scan` (mode detail — satu-satunya output mode sejak Fix #23; basis `ts-scan-paths` tak ada lagi). Helper `scanSaveName(folder)`: basis + `_${folder.split(/[\\/]/).join("_")}` bila `--folder` aktif. Contoh: `--folder src/functions` → `ts-scan_src_functions.json`. _(Sebelum Fix #23, helper-nya `scanSaveName(mode, folder, root)` dengan basis `ts-scan-paths` untuk mode `--paths`; kini hanya satu argumen `folder`.)_ |
| `src/functions/commands/ts-functions.ts` | Tambah parser `--folder` (Fix #9); bila `flags.save && flags.folder !== undefined`: nama file = `ts-functions${suffix}.json`. Fix #23: `ts-functions` kini **wajib** `--folder` (exit 2 bila tidak diberikan); jalur lama `.output/ts-scan-paths.json` (dibaca oleh `resolveAuditTargets()`) tak ada lagi — scan in-memory via `scanFiles({ folder })`. (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) |
| `src/functions/flags/save.ts` | Tidak berubah — `saveJsonFile(name, data)` sudah menerima nama dinamis. |

## 5. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/functions/commands/log.ts` | Tambah `save: boolean` di `LogSubFlags` + parser; cabang output: tulis `.output/log.json` bila `flags.save`. Tidak menyentuh path `clear` (keputusan #10). (Sejak Fix #19 handler di `functions/`, bukan `cli/`.) |
| `src/functions/commands/ts-scan.ts` | Tambah `save: boolean` di `ScanFileFlags` + parser; tulis `.output/ts-scan.json` bila `flags.save` (Fix #19: handler sudah di `functions/`, bukan `cli/`). |
| `src/types/commands/log.ts` | Tambah `save: boolean` di `LogSubFlags`. |
| File baru (usulan) | `src/functions/flags/save.ts` (atau serupa) — helper `saveJsonFile(name, data)`: bikin `.output/` bila perlu, tulis file, kembalikan error. Dipakai dua command; mencegah duplikasi. |
| `src/cli/index.ts`, `src/functions/shared/parse-flags.ts` | **Tidak berubah** — `--save` tidak global (lihat §3). |

## 6. Keterbatasan v1

- Hanya tiga subcommand (`log`, `ts-scan`, `doctor`) — subcommand baru
  wajib memutuskan sendiri apakah perlu `--save`, dan bila ya, mengikuti
  aturan §4 (JSON = bentuk `--print`, overwrite, stderr, exit code).
- Tidak ada opsi nama file (`--save <path>`) — nama tetap, overwrite.
- Tidak ada timestamp/rotasi file — hasil terakhir satu file per
  subcommand.
- Format selalu JSON; tidak ada opsi menyimpan format teks.

## 7. Arah v2

- `--save <path>` eksplisit (default tetap `.output/<cmd>.json`).
- `--save` ber-timestamp (`.output/ts-scan-20261221-1430.json`) dengan
  opsi rotasi, untuk arsip sementara antar-pipeline.
- `--save` ikut menyimpan format teks (pasangan `.json` + `.txt`).
- `--save` untuk subcommand efek-samping: simpan metadata hasil
  (mis. `zhi vcs commit --save` → detail commit), pola sama dengan arah
  `--print` di §7 `print.md`.
- Validasi skema `zod` untuk isi file yang disimpan (mengikuti §7
  `print.md`, kontrak stabil untuk agen).

> **Catatan:** Bila `zhi create-command` atau `zhi create-flag`
> (`docs/id/proposals/commands/create-command.md`,
> `docs/id/proposals/commands/create-flag.md`) me-scaffold command/flag baru yang
> mendukung `--save`, perilaku flag-nya mengikuti aturan §4 dokumen ini
> (JSON = bentuk `--print`, overwrite, stderr untuk pesan sukses, exit
> code tidak terpengaruh). Proposal ini adalah sumber kontrak untuk
> semua implementasi `--save` di `zhi`.

## 8. Definition of Done

- `zhi log --save` menulis `.output/log.json` berisi `LogEntry[]`
  (identik dengan `zhi log --print`), exit `OK`, satu baris
  `[zhi log] saved .output/log.json (n entries)` di stderr, stdout tidak
  berubah (teks default / JSON bila `--print`).
- `zhi ts-scan --save` menulis `.output/ts-scan.json` berisi
  `ScanFileJsonOutput` (satu-satunya output mode sejak Fix #23);
  kasus tanpa kecocokan menulis `{ "root": ..., "total": 0, "truncated": false, "files": [] }`, exit `OK`.

**`--folder` + `--save` (§4a — Fix #9, TERIMPLEMENTASI):**
- `zhi ts-scan --folder --save` menulis
  `.output/ts-scan_src.json` (default folder = `src`).
- `zhi ts-scan --folder src/functions --save` menulis
  `.output/ts-scan_src_functions.json`.
- _removed 2026-12-22 (Fix #23): klausul `--paths` dihapus — `--paths` tak ada lagi;
  file `ts-scan-paths*.json` tak lagi dibuat._
- File tanpa suffix (`.output/ts-scan.json`) dibuat bila
  `--folder` tidak diberikan. _File `.output/ts-scan-paths.json` tak ada lagi
  sejak Fix #23._
- `zhi ts-functions --folder src/functions --save` menulis
  `.output/ts-functions_src_functions.json`.
- `zhi log clear --save` → exit `USAGE` (2), flag tak dikenal.
- `.output/` tetap gitignored; tidak ada file lain yang dibuat/diubah
  selain file yang ditentukan §4.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
