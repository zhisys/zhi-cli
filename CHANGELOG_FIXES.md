# CHANGELOG_FIXES

Riwayat perbaikan zhi-cli. Terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

## Fix #4 — Implementasi `zhi audit:functions`

Implementasi proposal `docs/id/commands/audit/functions.md`: subcommand audit
yang membaca `.output/scan-file.json` (output `zhi scan:file`) dan
menganalisa kepatuhan `src/functions/*.ts` terhadap aturan §3.

| | |
|---|---|
| **Tanggal** | 2026-12-21 |
| **File** | `src/types/audit.ts` (baru), `src/functions/audit-rules.ts` (baru), `src/functions/audit-targets.ts` (baru), `src/cli/commands/audit-functions.ts` (baru), `src/cli/index.ts` (dispatch + help), `src/functions/parse-flags.ts` (JSDoc), `docs/id/flags/print.md` + `save.md` (entri tabel) |
| **Masalah** | Proposal audit:functions belum diimplementasikan; tak ada tool untuk cek kepatuhan konvensi kode `src/functions/` |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | 4 file baru + wiring `index.ts`. Aturan regex-based (13 rule), exit 1 bila ada error, `--print` JSON, `--save` → `.output/audit-functions.json` |
| **Verifikasi** | `npm run typecheck` + `npm run build` hijau. Pipeline end-to-end: `scan:file --ext ts --root src/functions --save` → `audit:functions` exit 0 (8 warn, 0 error). File test `any` → exit 1 + rule `no-any` terpicu. Input hilang → exit 1. `--print --save` identik (`diff` bersih), stdout JSON.parse-able |
| **Pelajaran** | Aturan regex di `audit-rules.ts` false-positive pada string literal (mis. aturan `no-ts-ignore` mendeteksi `@ts-ignore` yang disebut di regex/dokumentasi module-nya sendiri) — perlu string-literal-awareness saat mendeteksi directive. Fix: `isInsideStringLiteral()` check |
| **Log Keyword** | `audit:functions`, `audit-rules.ts`, `audit-targets.ts`, `no-ts-ignore`, `jsdoc-tags` |
| **Deploy** | ✅ LIVE 2026-12-21 (commit lokal; push belum) |
