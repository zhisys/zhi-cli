# Proposal: `--print` — Machine-Readable Output Flag

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-21.

## 1. Konteks

`--print` saat ini (sejak bootstrap) adalah flag *global* yang di-parse oleh
`src/functions/parse-flags.ts` dan dicatat di `CliFlags.print`, tetapi
**belum memiliki perilaku terdefinisi** — ia hanya dikenali, tidak
dilakukan apa-apa. Dua subcommand (`zhi log`, `zhi scan:file`) sudah
mengimplementasikan `--print` secara *lokal* di parser-nya masing-masing
(§5 `docs/id/commands/log.md`, §5 `docs/id/commands/scan/file.md`), tanpa
mengacu ke flag global — sehingga perilaku `--print` saat ini **berbeda-beda
per subcommand** dan belum ada kontrak terpusat.

Proposal ini menetapkan kontrak satu-satunya bagi `--print` di seluruh
`zhi`, dan menentukan apakah flag ini global, per-subcommand, atau
keduanya.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--print` flag **global** atau **per-subcommand**? | **Per-subcommand** (bukan global). Alasannya di §3. |
| 2 | Output `--print` dalam format apa? | **JSON** (bukan YAML, bukan TSV) — konsisten dengan `zod` yang sudah menjadi dependensi, dan mudah di-parse di Node tanpa dependensi baru. |
| 3 | Apakah `--print` mengubah exit code? | **Tidak** — `--print` hanya mengubah *format keluaran*, bukan keberhasilan/kegagalan operasi. Exit code tetap mengikuti aturan normal (`OK`/`FAIL`/`USAGE`/`ENV_GUARD`). |
| 4 | Apakah output teks (tanpa `--print`) boleh di-grep? | Ya — mode teks tetap ada dan tetap manusia-readable; `--print` adalah *opsi tambahan*, bukan penggantian. |
| 5 | Apakah `--print` perlu validasi skema output (zod)? | **Tidak di v1** — output JSON diserialisasi langsung dari tipe TypeScript yang sudah terdefinisi; validasi skema adalah item v2 (lihat §7). |
| 6 | Perintah apa saja yang memakai `--print` di v1? | `zhi log`, `zhi scan:file` (sudah ada), dan perintah baru yang memang menghasilkan *data* (bukan perintah efek samping murni). `help`/`version` tidak butuh `--print`. |

## 3. Kenapa Per-Subcommand, Bukan Global

Flag global `--print` (yang dicatat di `CliFlags.print` oleh
`parse-flags.ts`) terdengar rapi di atas kertas, tapi memunculkan masalah:

1. **Tidak semua subcommand menghasilkan data.** `zhi vcs commit` (desain
   di `docs/id/commands/vcs.md`) menghasilkan *efek* (commit), bukan data
   yang bisa di-print secara bermakna — memaksakan `--print` global
   membuat flag ini tidak berarti untuk subcommand semacam itu, dan
   menyesatkan user yang mengira flag-nya berfungsi di mana saja.
2. **Kontrak output berbeda-beda.** `zhi log --print` menghasilkan
   *array* entri; `zhi scan:file --print` menghasilkan *array* path;
   subcommand lain akan menghasilkan bentuk lain. Satu flag global tidak
   bisa menjanjikan bentuk keluaran yang sama untuk semua — lebih jujur
   mendokumentasikan bentuk JSON per-subcommand.
3. **Konsisten dengan pola dispatch yang sudah ada.** `src/cli/index.ts`
   sudah memisahkan "global flags" (diverifikasi di `parseFlags`) dari
   "subcommand args" (diberikan utuh ke handler masing-masing). Memindahkan
   `--print` ke tingkat global berarti mematahkan pemisahan itu.

**Konsekuensi:** `CliFlags.print` di `src/types/cli.ts` akan
**dihapus** di v1 (lihat §5), karena tidak ada lagi yang mengonsumsinya di
tingkat global. Subcommand yang butuh `--print` mendefinisikan flag itu
sendiri di parser-nya (persis pola yang sudah dipakai `log` dan
`scan:file`).

## 4. Bentuk Output JSON (per subcommand)

| Subcommand | Bentuk JSON `--print` |
|---|---|
| `zhi log` | `LogEntry[]` (sesuai `src/types/log.ts`) |
| `zhi scan:file` | `string[]` (path relatif, sesuai `src/types/scan.ts`) |

Aturan umum:
- JSON selalu dicetak dengan `JSON.stringify(data, null, 2)` (indented,
  konsisten antar subcommand).
- Output `--print` hanya ke **stdout**; pesan error tetap ke **stderr**
  (memisahkan channel, agar agen bisa `2>/dev/null` bila hanya mau data).
- Tidak ada prefix `[zhi]` atau baris lain yang tercampur di stdout saat
  `--print` aktif — stdout harus 100% bisa di-parse `JSON.parse()`.

## 5. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/types/cli.ts` | Hapus field `print: boolean` dari `CliFlags` (tidak ada konsumen global lagi) |
| `src/functions/parse-flags.ts` | Hapus penanganan `--print` (flag itu kini milik subcommand, bukan global) |
| `src/cli/commands/log.ts` | Tidak berubah (sudah benar) |
| `src/cli/commands/scan-file.ts` | Tidak berubah (sudah benar) |
| Subcommand baru | Wajib mendefinisikan `--print` sendiri di parser-nya, dan mengikuti aturan §4 |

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
  §2 keputusan #6).

## 7. Arah v2

- Validasi output `--print` dengan skema `zod` yang sudah ada di
  dependensi, agar bentuk JSON terjamin stabil (breaking-change detector
  untuk agen).
- Opsi `--print` untuk subcommand efek-samping (mis. `zhi vcs commit
  --print` mencetak metadata commit, bukan log).
- `--print=minimal` (compact JSON, tanpa indent) untuk konsumsi
  mesin/CI.

## 8. Definition of Done

- `CliFlags.print` dihapus dari `src/types/cli.ts` dan
  `src/functions/parse-flags.ts`; `zhi --print` (tanpa subcommand)
  menghasilkan exit code 2 (`USAGE`) dengan pesan flag tidak dikenal.
- `zhi log --print` dan `zhi scan:file --print` berperilaku persis seperti
  sekarang (tidak ada regresi), dan output stdout-nya 100%
  `JSON.parse()`-able.
- Setiap subcommand baru yang punya `--print` mengikuti aturan §4
  (stdout murni, stderr terpisah, exit code tidak terpengaruh).
- `tsc --noEmit` + `npm run build` (postbuild-check) tetap hijau.
