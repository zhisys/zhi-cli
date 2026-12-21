# CHANGELOG_FIXES

Riwayat perbaikan zhi-cli. Terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

## Fix #6 — `zhi audit:functions` output jadi `AuditFileReport` (moduleDetails + functions[])

Implementasi perubahan tipe output dari `docs/id/commands/audit/functions.md`
(commit `59392ae`): output `--print`/`--save` sekarang `AuditFileReport[]`
(report per-file bersarang), bukan `AuditFinding[]` datar per-function.

| | |
|---|---|
| **Tanggal** | 2026-12-21 |
| **File** | `src/types/audit.ts` (rewrite: `AuditDetail{rule,line,message}`, `AuditFunctionFinding{func,line,status,details}`, `AuditFileReport{file,status,moduleDetails,functions}`), `src/functions/audit-rules.ts` (`RuleHit.snippet`→`message` human-readable; entry-point baru `auditFile(rel, content): AuditFileReport \| null`; aturan-file → `moduleDetails`, aturan-function → `functions[].details`), `src/cli/commands/audit-functions.ts` (handler pakai `auditFile`, emit `AuditFileReport[]`, save pesan "N reports") |
| **Masalah** | Implementasi Fix #5 masih bentuk datar per-function (`AuditFinding` + field `func` + `rules[]`); dokumen `59392ae` sudah menspesifikasikan bentuk per-file bersarang terpisah `moduleDetails` vs `functions[].details` + `AuditDetail.message` (human-readable, bukan snippet mentah) |
| **Akar** | — (alignment kode dengan tipe dokumen; `snippet`→`message` juga mengubah konten detail jadi pesan human-readable) |
| **Fix** | (1) `AuditDetail.message` menggantikan `snippet`; tiap aturan menulis pesan human-readable. (2) Aturan scope `file` (konvensi modul & konstanta) dievaluasi sekali per file → `moduleDetails`; aturan scope `function` dievaluasi per slice → `functions[i].details`. (3) `auditFile()` return `AuditFileReport \| null` — `null` saat file tanpa function declaration (drop, §1). (4) File `status` = worst dari `moduleDetails` ∪ semua `functions[].status` |
| **Verifikasi** | typecheck + build hijau. `--print` = `AuditFileReport[]` (8 report), semua entri `file/status/moduleDetails/functions` valid. File `zz-modtest.ts` dengan import tak ber-extension → `moduleDetails[import-extensions]` error + `functions[0].details[jsdoc-tags]` warn terpisah, file status=error. `any` → function status=error, exit 1. File hanya constant → 0 report. `--print --save` identik, exit code 0/1/2 sesuai |
| **Pelajaran** | Pemisahan scope aturan (file vs function) ke wadah berbeda (`moduleDetails` vs `details`) menghapus heuristik lama "temukan aturan-file di function pertama" yang membingungkan; `null` sebagai sinyal drop lebih jernih daripada array kosong di level file |
| **Log Keyword** | `AuditFileReport`, `moduleDetails`, `AuditFunctionFinding`, `auditFile`, `59392ae` |
| **Deploy** | ✅ LIVE 2026-12-21 (commit lokal; push belum) |

## Fix #5 — `zhi audit:functions` granularitas per-function

Upgrade implementasi Fix #4 dari per-file ke **per-function** sesuai
`docs/id/commands/audit/functions.md` §1 "Granularitas: per-function"
(commit `12f1852`): unit audit-nya function declaration, bukan file.

| | |
|---|---|
| **Tanggal** | 2026-12-21 |
| **File** | `src/types/audit.ts` (`AuditFinding` + field `func`), `src/functions/audit-rules.ts` (rewrite: `extractFunctions()`, aturan ber-scope `function`/`file`, `jsdocHitsFor()`), `src/cli/commands/audit-functions.ts` (loop per-function, format `path · funcName`, konklusi hitung function) |
| **Masalah** | Implementasi Fix #4 masih per-file (satu `AuditFinding` per file, tanpa nama function) — tidak selaras dengan spec per-function di doc `12f1852` |
| **Akar** | — (implementasi mengikuti spec dokumen; bug regex juga terdeteksi: `extractFunctions()` versi awal menangkap kata "function" di string literal → nama palsu `name`/`declaration`) |
| **Fix** | (1) `extractFunctions()` hanya ambil deklarasi di kolom 0 (`^(?:export\s+(?:async\s+)?)?function …` + `m` flag) — menolak nested expression & string-literal. (2) Aturan di-tag scope: `function` (tipe/I/O/penamaan-function/dokumentasi/state-fn) dievaluasi per slice function; `file` (konvensi modul/konstanta/kebab/export) dilaporkan sekali, di function **pertama** file. (3) File tanpa function declaration → tidak menghasilkan finding (di-drop, bukan di-flag). (4) `AuditFinding.func` = nama function; output teks `path · funcName`; konklusi "N functions across M files" |
| **Verifikasi** | typecheck + build hijau. 43 finding di 8 file (sebelumnya 8 finding per-file). `any` di test function → 1 error `no-any` + exit 1. File hanya constant → 0 kemunculan di output. `--print --save` identik, JSON parseable, semua entri punya `func`. Input hilang → exit 1, entri 0 → exit 0, flag tak dikenal → exit 2 |
| **Pelajaran** | Regex `function\s+(\w+)` tanpa anchor `^` + `m` flag menangkap kata "function" yang muncul di string literal/regex di dalam file (false-positive nama function). Anchor kolom-0 adalah guard yang murah dan efektif untuk v1 regex |
| **Log Keyword** | `extractFunctions`, `audit-rules.ts`, `per-function`, `func`, `jsdocHitsFor`, `12f1852` |
| **Deploy** | ✅ LIVE 2026-12-21 (commit lokal; push belum) |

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
