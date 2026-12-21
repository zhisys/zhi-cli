# CHANGELOG_FIXES — @zhisystem/zhi-cli

Log perbaikan terverifikasi. Tertulis terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

### Fix #1 — Flag global `--print` dihapus; kini per-subcommand

**Gejala:** `--print` di-parse di level global (`parse-flags.ts`) dan dicatat di
`CliFlags.print`, tapi tak pernah dikonsulkan — perilaku `--print` sebenarnya
hanya hidup di parser lokal `zhi log` dan `zhi scan:file`, dan flag global yang
tersisa menyesatkan user (`zhi --print <cmd>` lolos tanpa error).

**Akbar:** Flag global tanpa kontrak keluaran — bentuk JSON berbeda per
subcommand, sehingga tidak bisa dijanjikan di level global.

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | `src/types/cli.ts`, `src/functions/parse-flags.ts`, `src/cli/index.ts` | `--print` global tak berfungsi, menyesatkan | Flag tanpa kontrak output terpusat | Hapus `print` dari `CliFlags` + `parse-flags.ts`; bersihkan referensi di `index.ts` | `zhi --print log` → exit 2 ✅ · `zhi log --print` & `zhi scan:file --ext ts --print` → JSON valid ✅ · `tsc --noEmit` + `npm run build` hijau ✅ | Flag tanpa konsumen global tidak boleh dicatat di parser global — milik subcommand | flags/print, --print, parse-flags, USAGE | ✅ lokal (dist) 2026-12-21 |

Rujukan desain: `docs/id/flags/print.md` (proposal, sekarang terimplementasi untuk §5 & §8).
