# `zhi health --fix` — implementasi flag dari proposal
Status: BERJALAN · Service: src/cli + src/functions/commands · Diperbarui: 2026-12-22

## Sedang dikerjakan
Implementasi `--fix` sesuai `docs/id/flags/fix.md`: placeholder modules
di `src/{functions|constants|types}/{commands|flags}/*.ts` berdasarkan
`COMMAND_BASE_NAMES` + `COMING_FLAGS`/`IMPLEMENTED_FLAGS` (yang punya proposal).

## Status terakhir
- Kode `--fix` SELESAI & TERVERIFIKASI di working tree (belum di-commit):
  - `src/types/commands/health.ts` — `fix: boolean` di `HealthFlags`
  - `src/cli/commands/health.ts` — `parseHealthArgs` kenal `--fix`, usage string
    `[--print] [--save] [--fix]`, hasil `runFix()` di-campur ke `HealthCheck[]`
  - `src/functions/commands/health.ts` — `runFix(cwd)`: buat placeholder hanya
    bila file belum ada; skip bila sudah ada; filter `IMPLEMENTED_FLAGS` yang
    punya proposal `docs/id/flags/*.md`
  - Verifikasi: build hijau, `zhi health --fix` exit 0 (37 ok / 2 warn /
    0 error / 27 skip), re-run idempoten exit 0, `zhi health` plain exit 0
- File placeholder yang dibuat run (untracked, sudah di-working tree):
  `functions/commands/audit-functions.ts`, `constants/commands/{audit-functions,
  doctor,health,init}.ts`, `{functions,constants,types}/flags/fix.ts`
- `docs/id/flags/fix.md` di-update: §2 #2/#8, §5 langkah 2-3 + contoh output,
  §4 tabel gap, §7 keterbatasan (skip = keberadaan file, bukan inspeksi isi)

## Keputusan penting
- **Kondisi skip = keberadaan file saja** (bukan inspeksi isi / regex named
  export). Alasan: heuristik regex versi awal MENG-OVERWRITE
  `types/commands/*.ts` (memakai `export type`/`export interface`, tak tertangkap
  regex `function|const|class`) — reverted via `git checkout --`. Keberadaan
  file = sudah ada (placeholder apa pun) → skip. Lebih aman, tidak pernah
  menulis ulang file.
- **Filter proposal untuk `IMPLEMENTED_FLAGS`**: flag tanpa proposal
  (`ext`, `force`, `paths`, `root`, `since`) TIDAK dibuatkan modul —
  membuat placeholder baru justru menambah pelanggaran `flag-1to1-*`.
- `runFix` di `functions/commands/health.ts` (modul domain boleh menulis fs;
  aturan §4 src-structure.md hanya melarang *import dari* `functions/flags/`).
- `runFix` hanya import dari `constants/shared/` (graf dependensi aman).

## Langkah berikutnya
- [ ] Commit semua (kode + file placeholder + docs + handoff + changelog)
- [ ] Tulis entri `CHANGELOG_FIXES.md` Fix #12 — `zhi health --fix`
- [ ] Verifikasi `zhi health --fix --save` → `.output/health.json` pasca-fix
- [ ] Push (bila user minta)

## Jangan lakukan (jebakan)
- JANGAN periksa isi file untuk memutuskan skip — keberadaan file saja.
  Regex named-export melewatkan `export type`/`export interface` (bug yang
  sudah terjadi & sudah diperbaiki dengan pendekatan keberadaan).
- JANGAN buat modul `*/flags/` untuk flag tanpa proposal `docs/id/flags/*.md`.
- `functions/commands/` tak boleh import dari `functions/flags/`
  (graf dependensi §4 src-structure.md).
