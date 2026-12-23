# `zhi-cli health --fix` — implementasi flag dari proposal
Status: SELESAI · Service: src/cli + src/functions/commands · Diperbarui: 2026-12-22

Pekerjaan selesai & di-commit (`c136675`… benar: `c136f1c`, Fix #12 di
`CHANGELOG_FIXES.md`). File handoff ini dipertahankan singkat hanya untuk
mencatat jebakan yang ditemukan, sesuai aturan "sengaja ditunda / selesai
terverifikasi" — hapus bila sudah di-sweep oleh `adacode handoffs`.

## Jebakan (jangan ulang)
- Regex named-export (`export function|const|class`) melewatkan
  `export type`/`export interface` → meng-overwrite `types/commands/*.ts`.
  Solusi final: kondisi skip = keberadaan file saja.
- `IMPLEMENTED_FLAGS` tanpa proposal (`ext`, `force`, `paths`, `root`,
  `since`) jangan dibuatkan modul `*/flags/` — menambah pelanggaran
  `flag-1to1-*`.
- Jangan tulis `*/` literal di dalam komentar JSDoc di `health.ts`
  (memutus block comment → syntax error cascade).
