# CHANGELOG_FIXES — @zhisystem/zhi-cli

Log perbaikan terverifikasi. Tertulis terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

### Fix #3 — Subcommand `zhi doctor` (diagnosis lingkungan)

**Gejala:** Tidak ada cara bawaan untuk memverifikasi kesehatan lingkungan
zhi-cli (Node versi, tooling build, layout project, state dir).

**Akar:** Bukan bug — fitur baru, eksekusi `docs/id/commands/doctor.md` §5 & §8.

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | `src/functions/doctor-checks.ts` (baru), `src/cli/commands/doctor.ts` (baru), `src/types/doctor.ts` (baru), `src/cli/index.ts` | Tidak ada diagnosis lingkungan | Fitur baru per proposal `doctor.md` | 15 cek di 4 kelompok (runtime, build, layout, state) — additive & tahan-gagal, read-only; parser lokal `--print`/`--save`; exit 0 bila tak ada `error`, exit 1 bila ada; `--print`/`--save` tak mengubah exit code | Env sehat → 14 ok · 1 skip, exit 0 ✅ · hapus `dist/` → 2 warn, exit 0 ✅ · hapus `tsconfig.json` (di project sementara) → 1 error, exit 1 ✅ · `--print` saat error tetap JSON valid + exit 1 ✅ · `--print --save` stdout identik isi file ✅ · flag tak dikenal → exit 2 ✅ · global `zhi --print doctor` → exit 2 ✅ · `tsc --noEmit` + build hijau ✅ | Cek diagnosis harus read-only & tahan-gagal — satu cek gagal tak boleh menghentikan yang lain; keluaran `--print` harus parseable bahkan saat exit != 0 | commands/doctor, zhi doctor, doctor-checks, DoctorCheck | ✅ lokal (dist) 2026-12-21 |

Rujukan desain: `docs/id/commands/doctor.md` (proposal, sekarang terimplementasi untuk §5 & §8).

### Fix #2 — Flag `--save` per-subcommand menulis hasil JSON ke `.output/`

**Gejala:** Tidak ada cara bawaan untuk menyimpan hasil `zhi log` /
`zhi scan:file` sebagai file — data hanya bisa di-capture dari stdout.

**Akar:** Proposal `docs/id/flags/save.md` (bukan bug) — fitur baru,
eksekusi §5 & §8.

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | `src/functions/output-dir.ts` (baru), `src/cli/commands/log.ts`, `src/cli/commands/scan-file.ts`, `src/types/log.ts` | Tidak ada cara menyimpan hasil command | Fitur baru per proposal `save.md` | Helper `saveJsonFile` (mkdir `.output/` on-demand, overwrite, 2-space JSON + newline); parser `log` & `scan:file` tambah `--save`; `clear --save` → USAGE; no-match tetap menulis `[]` | `zhi log --limit 5 --save` → `.output/log.json` valid, 5 item, exit 0, pesan sukses di stderr ✅ · `zhi scan:file --ext ts --save` → 16 item ✅ · no-match → `[]` + exit 0 ✅ · `--save --print` konten identik ✅ · overwrite + `--limit` terapan ✅ · `zhi log clear --save` → exit 2 (ditolak eksplisit: "`--save is not valid with clear`") ✅ · `tsc --noEmit` + build hijau ✅ | `--save` adalah efek-samping tambahan, bukan pengganti stdout/stderr — aturan channel tetap dari `--print` §4 | flags/save, --save, .output, saveJsonFile | ✅ lokal (dist) 2026-12-21 |

Rujukan desain: `docs/id/flags/save.md` (proposal, sekarang terimplementasi untuk §5 & §8).

### Fix #1 — Flag global `--print` dihapus; kini per-subcommand

**Gejala:** `--print` di-parse di level global (`parse-flags.ts`) dan dicatat di
`CliFlags.print`, tapi tak pernah dipakai konsumen mana pun — perilaku `--print` sebenarnya
hanya hidup di parser lokal `zhi log` dan `zhi scan:file`, dan flag global yang
tersisa menyesatkan user (`zhi --print <cmd>` lolos tanpa error).

**Akar:** Flag global tanpa kontrak keluaran — bentuk JSON berbeda per
subcommand, sehingga tidak bisa dijanjikan di level global.

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-21 | `src/types/cli.ts`, `src/functions/parse-flags.ts`, `src/cli/index.ts` | `--print` global tak berfungsi, menyesatkan | Flag tanpa kontrak output terpusat | Hapus `print` dari `CliFlags` + `parse-flags.ts`; bersihkan referensi di `index.ts` | `zhi --print log` → exit 2 ✅ · `zhi log --print` & `zhi scan:file --ext ts --print` → JSON valid ✅ · `tsc --noEmit` + `npm run build` hijau ✅ | Flag tanpa konsumen global tidak boleh dicatat di parser global — milik subcommand | flags/print, --print, parse-flags, USAGE | ✅ lokal (dist) 2026-12-21 |

Rujukan desain: `docs/id/flags/print.md` (proposal, sekarang terimplementasi untuk §5 & §8).
