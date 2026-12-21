# Proposal: `--save` — Simpan Hasil Command ke `.output/`

> Status: **TERIMPLEMENTASI** (v1, 2026-12-21) — `log` & `scan:file` + helper `output-dir.ts`.
> Dibuat: 2026-12-21.

## 1. Konteks

`zhi log` dan `zhi scan:file` saat ini hanya bisa mengeluarkan data ke
**stdout** — teks (default) atau JSON (dengan `--print`, lihat
`docs/id/flags/print.md`). Ini cocok untuk pipe (`| head`, `| wc -l`), tapi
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
| 2 | `--save` menyimpan format apa? | **JSON, persis seperti bentuk `--print`** — `zhi log --save` → `LogEntry[]`, `zhi scan:file --save` → `string[]`, `zhi doctor --save` → `DoctorCheck[]`. Aturan v1: *JSON yang disimpan harus identik dengan JSON yang dicetak `--print`*. |
| 3 | Nama file tujuan? | **Nama tetap per-subcommand**: `.output/log.json`, `.output/scan-file.json` (nama subcommand, `:` diganti `-` agar legal di Windows/NTFS). Ditulis ulang (overwrite) setiap kali dijalankan. |
| 4 | Apakah `--save` mengubah keluaran **stdout**? | **Tidak** — stdout tetap perilaku default (teks) atau `--print` (JSON) seperti biasa. `--save` adalah *efek samping tambahan*, bukan pengganti. |
| 5 | Apakah `--save` mengubah exit code? | **Tidak** untuk keberhasilan normal — tetap `OK`. Kegagalan penulisan file (mis. izin filesystem) → `FAIL` (1), bukan `USAGE`. |
| 6 | Bagaimana jika tidak ada data (mis. `scan:file` tanpa kecocokan)? | **File tetap ditulis** berisi `[]` (array kosong), exit tetap `OK` — konsumen boleh mengandalkan file-nya pasti ada setelah command sukses. |
| 7 | Pesan sukses disimpan di mana? | **stderr** satu baris, mis. `[zhi log] saved .output/log.json (13 entries)` — stdout tetap 100% bersih (teks-nya atau JSON-nya), konsisten dengan aturan `--print` §4 `print.md`. |
| 8 | Apakah `--save` bisa digabung dengan `--print`? | **Ya** — keduanya independen: `--print` mengontrol stdout, `--save` mengontrol file. `zhi log --print --save` = JSON ke stdout **dan** JSON ke file (identik). |
| 9 | Subcommand apa yang punya `--save` di v1? | `zhi log` (mode list, bukan `clear`), `zhi scan:file`, `zhi doctor`, dan `zhi audit:functions` — sama dengan cakupan `--print`. |
| 10 | Apakah `zhi log clear --save` valid? | **Tidak** — `clear` adalah efek-samping, bukan data. `--save` di mode `clear` ditolak eksplisit dengan pesan "[zhi log] --save is not valid with clear" → `USAGE` (2). |

## 3. Kenapa Per-Subcommand, Bukan Global

Argumentasi sama dengan `--print` (§3 `print.md`), ditambah satu alasan
spesifik:

1. **Tidak semua subcommand menghasilkan data** — `zhi log clear`,
   `zhi vcs commit` (ke depan) tidak punya *hasil* yang bisa disimpan
   secara bermakna; memaksakan flag global menyesatkan user.
2. **Nama file tujuan berbeda-beda per subcommand** (`log.json` vs
   `scan-file.json`) — satu flag global tidak bisa menjanjikan nama file
   yang sama; lebih jujur mendokumentasikan per-subcommand.
3. **Konsisten dengan pola yang sudah ada** — `log` dan `scan:file` sudah
   mendefinisikan `--print` di parser lokal mereka; `--save` mengikuti
   pola yang sama persis (satu flag, satu subcommand, satu tempat
   didokumentasikan).

## 4. Perilaku Rinci

**Default (tanpa `--save`)**: tidak ada yang ditulis ke `.output/` —
perilaku semua command tidak berubah.

**Dengan `--save`**:

| Subcommand | File | Isi (JSON) |
|---|---|---|
| `zhi log` | `.output/log.json` | `LogEntry[]` (sesuai `src/types/log.ts`) |
| `zhi scan:file` | `.output/scan-file.json` | `string[]` (path relatif; sesuai `src/types/scan.ts`) |
| `zhi doctor` | `.output/doctor.json` | `DoctorCheck[]` (sesuai `src/types/doctor.ts`) |
| `zhi audit:functions` | `.output/audit-functions.json` | `AuditFinding[]` (sesuai `src/types/audit.ts`) |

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

## 5. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/cli/commands/log.ts` | Tambah `save: boolean` di `LogSubFlags` + parser; cabang output: tulis `.output/log.json` bila `flags.save`. Tidak menyentuh path `clear` (keputusan #10). |
| `src/cli/commands/scan-file.ts` | Tambah `save: boolean` di `ScanFileFlags` + parser; tulis `.output/scan-file.json` bila `flags.save`. |
| `src/types/log.ts` | Tambah `save: boolean` di `LogSubFlags`. |
| File baru (usulan) | `src/functions/output-dir.ts` (atau serupa) — helper `saveJsonFile(name, data)`: bikin `.output/` bila perlu, tulis file, kembalikan error. Dipakai dua command; mencegah duplikasi. |
| `src/cli/index.ts`, `src/functions/parse-flags.ts` | **Tidak berubah** — `--save` tidak global (lihat §3). |

## 6. Keterbatasan v1

- Hanya tiga subcommand (`log`, `scan:file`, `doctor`) — subcommand baru
  wajib memutuskan sendiri apakah perlu `--save`, dan bila ya, mengikuti
  aturan §4 (JSON = bentuk `--print`, overwrite, stderr, exit code).
- Tidak ada opsi nama file (`--save <path>`) — nama tetap, overwrite.
- Tidak ada timestamp/rotasi file — hasil terakhir satu file per
  subcommand.
- Format selalu JSON; tidak ada opsi menyimpan format teks.

## 7. Arah v2

- `--save <path>` eksplisit (default tetap `.output/<cmd>.json`).
- `--save` ber-timestamp (`.output/scan-file-20261221-1430.json`) dengan
  opsi rotasi, untuk arsip sementara antar-pipeline.
- `--save` ikut menyimpan format teks (pasangan `.json` + `.txt`).
- `--save` untuk subcommand efek-samping: simpan metadata hasil
  (mis. `zhi vcs commit --save` → detail commit), pola sama dengan arah
  `--print` di §7 `print.md`.
- Validasi skema `zod` untuk isi file yang disimpan (mengikuti §7
  `print.md`, kontrak stabil untuk agen).

## 8. Definition of Done

- `zhi log --save` menulis `.output/log.json` berisi `LogEntry[]`
  (identik dengan `zhi log --print`), exit `OK`, satu baris
  `[zhi log] saved .output/log.json (n entries)` di stderr, stdout tidak
  berubah (teks default / JSON bila `--print`).
- `zhi scan:file --save` menulis `.output/scan-file.json` berisi
  `string[]`; kasus tanpa kecocokan menulis `[]`, exit `OK`.
- `zhi log clear --save` → exit `USAGE` (2), flag tak dikenal.
- `.output/` tetap gitignored; tidak ada file lain yang dibuat/diubah
  selain file yang ditentukan §4.
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
