# Proposal: `--print` — Machine-Readable Output Flag

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21. Diupdate: 2026-12-21 (default teks, JSON eksplisit via `--print`).
> Diupdate: 2026-12-22 (Fix #23: `--paths` dihapus dari `ts-scan`;
> `zhi ts-scan --print` kini hanya menghasilkan `ScanFileJsonOutput`).
> Diupdate: 2026-12-23 (Fix #34: `--print` v2 compact single-line,
> `--json` = alias `--print`; `--save` → `.txt` bukan `.json`).
> Diupdate: 2026-12-23 (Fix #35 — kontrak v3: `--print` = **teks LLM (P1)**,
> `--json` = **JSON compact**; `--save` ikut format flag: `.txt` untuk
> `--print`, `.json` untuk `--json`; tanpa `--save` data hanya tampil di
> stdout. Lihat §2a).

## 2a. Kontrak v3 (Fix #35, 2026-12-23) — Ringkas

| Flag | stdout | `--save` file |
|---|---|---|
| (tanpa flag) | teks default | — |
| `--print` | **teks P1** (fokus LLM, 1 entri/baris) | `.txt` = teks P1 yang sama |
| `--json` | JSON compact single-line | `.json` = JSON compact |
| `--print --json` | JSON compact (flag format eksplisit menang) | `.json` |

- `--print` **bukan** JSON lagi (itu v2 Fix #34, sudah diganti). JSON hanya
  dari `--json`.
- `--save` tanpa flag format → `.txt` berisi teks P1 (bukan JSON).
- File `.txt` = payload teks yang sama dengan stdout P1; `.json` = payload
  JSON yang sama dengan stdout `--json`.

## 1. Konteks

`--print` saat ini (sejak bootstrap) adalah flag *global* yang di-parse oleh
`src/functions/shared/parse-flags.ts` dan dicatat di `CliFlags.print`, tetapi
**belum memiliki perilaku terdefinisi** — ia hanya dikenali, tidak
dilakukan apa-apa. Dua subcommand (`zhi log`, `zhi ts-scan`) sudah
mengimplementasikan `--print` secara *lokal* di parser-nya masing-masing
(§5 `docs/id/proposals/commands/log.md`, §5 `docs/id/proposals/commands/ts-scan.md`), tanpa
mengacu ke flag global — sehingga perilaku `--print` saat ini **berbeda-beda
per subcommand** dan belum ada kontrak terpusat.

Proposal ini menetapkan kontrak satu-satunya bagi `--print` di seluruh
`zhi`, dan menentukan apakah flag ini global, per-subcommand, atau
keduanya.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--print` flag **global** atau **per-subcommand**? | **Per-subcommand** (bukan global). Alasannya di §3. |
| 2 | Output **default** (tanpa flag)? | **Teks** (txt) — manusia-readable, satu entri/hasil per baris. Ini perilaku semua subcommand saat ini dan tidak berubah. |
| 3 | Output `--print` dalam format apa? | **v1:** JSON. **v2 (Fix #34):** compact single-line JSON. **v3 (Fix #35, 2026-12-23):** **teks P1 untuk LLM** (1 entri per baris, human-readable — lihat §2a). JSON kini hanya dari `--json`. |
| 4 | Apakah `--print` mengubah exit code? | **Tidak** — `--print` hanya mengubah *format keluaran*, bukan keberhasilan/kegagalan operasi. Exit code tetap mengikuti aturan normal (`OK`/`FAIL`/`USAGE`/`ENV_GUARD`). |
| 5 | Apakah `--print` perlu validasi skema output (zod)? | **Tidak di v1** — output JSON diserialisasi langsung dari tipe TypeScript yang sudah terdefinisi; validasi skema adalah item v2 (lihat §7). |
| 6 | Perintah apa saja yang memakai `--print` di v1? | `zhi log`, `zhi ts-scan`, dan `zhi doctor` — ketiganya menghasilkan *data*. Subcommand efek-samping murni (`help`, `version`, `zhi log clear`) tidak butuh `--print`. |

## 3. Kenapa Per-Subcommand, Bukan Global

Flag global `--print` (yang dicatat di `CliFlags.print` oleh
`parse-flags.ts`) terdengar rapi di atas kertas, tapi memunculkan masalah:

1. **Tidak semua subcommand menghasilkan data.** `zhi vcs commit` (desain
   di `docs/id/proposals/commands/vcs.md`) menghasilkan *efek* (commit), bukan data
   yang bisa di-print secara bermakna — memaksakan `--print` global
   membuat flag ini tidak berarti untuk subcommand semacam itu, dan
   menyesatkan user yang mengira flag-nya berfungsi di mana saja.
2. **Kontrak output berbeda-beda.** `zhi log --print` menghasilkan
   *array* entri; `zhi ts-scan --print` menghasilkan *array* path;
   subcommand lain akan menghasilkan bentuk lain. Satu flag global tidak
   bisa menjanjikan bentuk keluaran yang sama untuk semua — lebih jujur
   mendokumentasikan bentuk JSON per-subcommand.
3. **Konsisten dengan pola dispatch yang sudah ada.** `src/cli/index.ts`
   sudah memisahkan "global flags" (diverifikasi di `parseFlags`) dari
   "subcommand args" (diberikan utuh ke handler masing-masing). Memindahkan
   `--print` ke tingkat global berarti mematahkan pemisahan itu.

**Konsekuensi:** `CliFlags.print` di `src/types/shared/cli.ts` akan
**dihapus** di v1 (lihat §5), karena tidak ada lagi yang mengonsumsinya di
tingkat global. Subcommand yang butuh `--print` mendefinisikan flag itu
sendiri di parser-nya (persis pola yang sudah dipakai `log` dan
`ts-scan`).

## 4. Bentuk Output (per subcommand)

**Default (tanpa `--print`) = teks.** Satu item per baris, path/entri
relatif, tanpa prefix bracket, tanpa indent — siap di-grep dan di-pipe
ke `head`/`wc -l`.

**`--print` = JSON.** Bentuk per subcommand:

| Subcommand | Default (teks) | `--print` (JSON) |
|---|---|---|
| `zhi log` | ` 2026-12-21 08:15:00  exit=0   zhi log --limit 50` (satu entri per baris) | `LogEntry[]` (sesuai `src/types/commands/log.ts`) |
| `zhi ts-scan` | blok teks per file (header path + `[fn]`/`[ty]`/`[ct]` + nama + range, detail symbol — satu-satunya output mode sejak Fix #23) | `ScanFileJsonOutput` (envelope; sesuai `src/types/commands/ts-scan.ts`). _Note: klausa `string[]` bila `--paths` dihapus 2026-12-22 (Fix #23) — `--paths` tak ada lagi._ |
| `zhi doctor` | ` [ok]  Node version  24.14.0 (need >= 22)` (satu cek per baris) | `DoctorCheck[]` (sesuai `src/types/commands/doctor.ts`) |
| `zhi ts-functions` | `  [warn]  src/functions/commands/ts-scan.ts  fs-read-only, jsdoc-tags` (satu temuan per baris) | `AuditFileReport[]` (sesuai `src/types/commands/ts-functions.ts`) |
| `zhi init` | `  [created] .zhi.json  (manifest v1, kind=cli)` (satu langkah per baris) | `InitStep[]` (sesuai `src/types/commands/init.ts`) |
| `zhi doctor --health` | `  [ok]  cmd-1to1-fn  7 file(s) valid (1:1 or allow-listed)` (satu cek per baris) | `HealthCheck[]` (sesuai `src/types/flags/health.ts`) |

Aturan umum:
- JSON selalu dicetak dengan `JSON.stringify(data)` (compact, single-line,
  konsisten antar subcommand) — **hanya** saat `--print` diberikan.
- Output (teks maupun JSON) hanya ke **stdout**; pesan error tetap ke
  **stderr** (memisahkan channel, agar agen bisa `2>/dev/null` bila hanya
  mau data).
- Saat `--print` aktif, stdout harus 100% bisa di-parse `JSON.parse()` —
  tidak boleh ada prefix `[zhi]` atau baris lain yang tercampur.
- Saat default (teks), boleh ada pesan ke stderr (mis.
  `[zhi ts-scan] (no files matched)`), stdout tetap bersih baris-per-item.

## 5. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/shared/cli.ts` | Hapus field `print: boolean` dari `CliFlags` (tidak ada konsumen global lagi) |
| `src/functions/shared/parse-flags.ts` | Hapus penanganan `--print` (flag itu kini milik subcommand, bukan global) |
| `src/functions/commands/log.ts` | Tidak berubah — sudah benar (teks default, `--print` JSON) |
| `src/functions/commands/ts-scan.ts` | Tidak berubah — sudah benar (teks default, `--print` JSON) |
| Subcommand baru | Wajib mendefinisikan `--print` sendiri di parser-nya, default tetap teks, dan mengikuti aturan §4 |

Catatan: menghapus `--print` dari *global* flag **tidak** berarti user
tidak bisa lagi mengetik `zhi --print <cmd>` — ia akan mendapat `USAGE`
error (flag tidak dikenal di level global), yang *tepat*, karena
`--print` memang hanya valid setelah nama subcommand-nya, bukan di depan.

## 6. Keterbatasan v1

- Tidak ada validasi skema (zod) untuk output `--print` — bentuknya
  dipercaya dari tipe TypeScript saja (§7).
- Tidak ada `--print=pretty|minimal` atau kontrol indention — satu
  format (2-space indent) untuk semua.
- Belum semua subcommand punya `--print` (hanya yang menghasilkan data,
  §2 keputusan #6). Default semua subcommand tetap teks.

## 7. Arah v2

- Validasi output `--print` dengan skema `zod` yang sudah ada di
  dependensi, agar bentuk JSON terjamin stabil (breaking-change detector
  untuk agen).
- Opsi `--print` untuk subcommand efek-samping (mis. `zhi vcs commit
  --print` mencetak metadata commit, bukan log).
- `--print=minimal` (compact JSON, tanpa indent) untuk konsumsi
  mesin/CI.

> **Catatan:** Bila `zhi create-command` atau `zhi create-flag`
> (`docs/id/proposals/commands/create-command.md`,
> `docs/id/proposals/commands/create-flag.md`) me-scaffold command/flag baru yang
> mendukung `--print`, perilaku flag-nya mengikuti aturan §4 dokumen ini
> (default teks, JSON saat `--print`, stdout 100% `JSON.parse()`-able,
> exit code tidak terpengaruh). Proposal ini adalah sumber kontrak
> untuk semua implementasi `--print` di `zhi`.

## 8. Definition of Done

- `CliFlags.print` dihapus dari `src/types/shared/cli.ts` dan
  `src/functions/shared/parse-flags.ts`; `zhi --print` (tanpa subcommand)
  menghasilkan exit code 2 (`USAGE`) dengan pesan flag tidak dikenal.
- Default output (tanpa flag) semua subcommand tetap **teks**:
  `zhi log` → baris per entri, `zhi ts-scan` → baris per path,
  `zhi doctor` → baris per cek.
- `zhi log --print`, `zhi ts-scan --print`, dan `zhi doctor --print`
  berperilaku sesuai aturan §4 (bentuk JSON per subcommand), dan output
  stdout-nya 100% `JSON.parse()`-able.
- Setiap subcommand baru yang punya `--print` mengikuti aturan §4
  (default teks, `--print` JSON, stdout murni, stderr terpisah, exit
  code tidak terpengaruh).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
