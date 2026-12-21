# CHANGELOG_FIXES

Riwayat perbaikan zhi-cli. Terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

## Fix #9 — `--folder` di `audit:functions` + suffix nama file `--save`

Implementasi dari `docs/id/flags/save.md` §4a &
`docs/id/commands/audit/functions.md` §4a:
1. `zhi audit:functions --folder <dir>` menjalankan `scanFiles()`
   secara in-memory sebelum audit — bypass `.output/scan-file.json`.
2. `--save` di `scan:file` & `audit:functions` dengan `--folder`
   menghasilkan file `.output/` dengan suffix nama folder
   (mis. `.output/scan-file_src_functions.json`).

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/types/audit.ts` (`folder: string \| undefined` di `AuditFunctionsFlags`), `src/cli/commands/audit-functions.ts` (parser `--folder`, helper `auditSaveName()`, branch `--folder` yang memanggil `scanFiles()` in-memory + `findProjectRoot`), `src/cli/commands/scan-file.ts` (helper `scanSaveName()`, `--save` dengan suffix bila `--folder` aktif), `docs/id/flags/save.md` (§4a status → TERIMPLEMENTASI), `docs/id/commands/audit/functions.md` (§4a status → TERIMPLEMENTASI) |
| **Masalah** | (1) `audit:functions` bergantung `.output/scan-file.json` yang harus digenerate terpisah; (2) hasil `--folder` di `scan:file --save` menimpa file `--root`/CWD yang sama — tidak ada cara menyimpan hasil scan subtree yang berbeda secara paralel |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | (1) `audit:functions --folder`: panggil `scanFiles({ ext: ["ts"], folder })` → target absolut via `path.join(projectRoot, rel)`, audit berjalan hanya bila scan sukses, exit `ENV_GUARD` (3) bila folder tidak ada; (2) helper `folderSuffix(folder)` (`folder.split(/[\\/]/).join("_")`) → nama file `scan-file${suffix}.json` / `scan-file-symbols${suffix}.json` / `audit-functions${suffix}.json`; tanpa `--folder` nama lama tetap dipakai |
| **Verifikasi** | typecheck + build hijau. `scan:file --folder --save` → `.output/scan-file_src.json` (23 file). `scan:file --folder src/functions --save` → `.output/scan-file_src_functions.json` (8 file). `scan:file --folder src/functions --symbols --save` → `.output/scan-file-symbols_src_functions.json`. `scan:file --save` (tanpa `--folder`) → `.output/scan-file.json` (tidak berubah). `audit:functions --folder src/functions` → 46 warn, exit 0. `audit:functions --folder src/functions --save` → `.output/audit-functions_src_functions.json`. `audit:functions --folder src/nonexistent` → exit 3 (ENV_GUARD). `audit:functions --folder` (default `src`) → 64 warn + 5 error, exit 1. Pipeline lama `audit:functions` (via `.output/scan-file.json`) tidak berubah → exit 0 |
| **Pelajaran** | `--folder` di `audit:functions` memakai `scanFiles()` yang sudah di-handle di Fix #8 — tidak perlu duplikasi logika scan. Suffix file `--save` menggunakan regex `split(/[\\/]/).join("_")` agar Windows (backslash) dan Unix (slash) menghasilkan nama file yang sama |
| **Log Keyword** | `auditSaveName`, `scanSaveName`, `folderSuffix`, `audit:functions --folder`, `scan-file_src.json`, `audit-functions_src_functions.json`, `docs/id/flags/save.md §4a` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

## Fix #8 — `zhi scan:file --folder`: batasi scan ke subtree, default `src`

Implementasi dari `docs/id/flags/folder.md`: flag `--folder` (value-taking,
default `src` bila diberikan tanpa nilai) membatasi scan ke satu pohon
subdirectory dengan path hasil relatif terhadap **project root** (bukan
terhadap folder itu sendiri). Saling eksklusif dengan `--root`.

| | |
|---|---|
| **Tanggal** | 2026-12-21 |
| **File** | `src/constants/scan.ts` (`DEFAULT_SCAN_FOLDER = "src"`), `src/types/scan.ts` (`folder?: string` di `ScanOptions`), `src/functions/scan.ts` (branch `--folder` di `scanFiles()`: resolve folder → prefix hasil dengan `path.relative(projectRoot, folderRoot)` dinormalisasi ke forward-slash untuk Windows; throw bila `--folder`+`--root` bersamaan atau `projectRoot` tak ditemukan), `src/cli/commands/scan-file.ts` (parser `--folder` dengan default, validasi eksklusivitas, `mapScanError` untuk memetakan error ke exit code yang tepat) |
| **Masalah** | `--root` mengubah basis relatif output; tidak ada cara untuk scan subtree dalam project root dengan path tetap relatif terhadap project root (konvensi standard) |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | (1) `--folder` di-parser sebagai value-taking: `--folder` → `"src"`, `--folder <path>` → `<path>`, `--folder ""` → USAGE; (2) `scanFiles()`: bila `folder` aktif, `root` efektif = `path.resolve(folder)`, hasil di-prefix dengan `path.relative(projectRoot, folderRoot)` (forward-slash, Windows-safe); (3) `--folder` + `--root` → USAGE(2); folder tidak ada / bukan directory → ENV_GUARD(3); project root tak ditemukan → ENV_GUARD(3) |
| **Verifikasi** | typecheck + build hijau. `--folder src/functions --ext ts` → 8 path bersubsidi (`src/functions/...`). `--folder` (default) + `--limit 5` → 5 path `src/...`. `--folder src/nonexistent` → exit 3. `--folder ""` → exit 2. `--folder --root x` → exit 2. `--folder src/functions --symbols --print` → envelope `root` = `"src/functions"` (forward-slash), `files[].path` bersubsidi. `--folder src/functions --save` → `.output/scan-file.json` berisi 8 path bersubsidi. Pipeline `audit:functions` (input `--root src/functions --save`, flat) tidak berubah → exit 0, 46 warn |
| **Pelajaran** | `path.relative()` di Windows menghasilkan backslash; selalu normalisasi ke forward-slash (`.split(path.sep).join("/")`) sebelum digunakan sebagai prefix untuk path yang akan di-combina dengan `path.posix.join` atau dicetak keluar |
| **Log Keyword** | `DEFAULT_SCAN_FOLDER`, `scanFiles.folder`, `--folder`, `folderPrefix`, `docs/id/flags/folder.md`, `mutually exclusive` |
| **Deploy** | ✅ LIVE 2026-12-21 (commit lokal; push belum) |

## Fix #7 — `zhi scan:file --symbols`: implementasi mode symbol (§4.2)

Implementasi perubahan dari `docs/id/commands/scan/file.md` §4.2 & §8
(commit `02f2a25`, `d8221db`, `928ece1`): flag `--symbols` mengekstrak
function / type / constant per file (regex top-level, bukan AST) dan
menghasilkan `ScanFileJsonOutput` envelope via `--print` / `--save`.

| | |
|---|---|
| **Tanggal** | 2026-12-21 |
| **File** | `src/types/scan.ts` (tipe baru: `SymbolKind`, `ScannedSymbolBase`, `ScannedFunction`, `ScannedType`, `ScannedConstant`, `ScannedFileSymbols`, `ScanFileJsonOutput`), `src/functions/scan.ts` (helper `extractSymbols(content, relPath)`, `findBlockEnd`, `findExpressionEnd`; fix off-by-one: `startLine` 1-based → index 0-based; fix regex `/g` stateful yang menyebabkan match terlewat di iterasi loop; regex arrow tanpa annotation group agar `async` tak tertelan), `src/cli/commands/scan-file.ts` (parser `--symbols`, wiring envelope, helper `fnMarks`/`tyMarks`/`ctMarks`/`padName` untuk output teks, save ke `.output/scan-file-symbols.json`) |
| **Masalah** | Mode symbol belum diimplementasikan — hanya mode path list live sejak Fix #2 |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | (1) `extractSymbols()`: regex top-level kolom-0 untuk `function`, arrow constant (`isArrow: true`), `type`/`interface`, `const` (plain, `inferredType` bila ada annotation eksplisit ≤ 40 char); `endLine` via `findBlockEnd` (brace-walk) / `findExpressionEnd` (semicolon-walk); (2) envelope `ScanFileJsonOutput` dirangkai di handler sebelum `--print`/`--save`; `truncated` dihitung dari jumlah file pre-limit vs jumlah setelah limit; (3) `root` di envelope di-resolve ke path relatif project root via `findProjectRoot` |
| **Verifikasi** | typecheck + build hijau. `zhi scan:file --symbols --root src/functions` → 8 file, semua symbol terdeteksi. `--print` → valid `JSON.parse()`, `scanFiles` punya `isAsync: true` tanpa `isArrow` (key di-omit). `--limit 2 --symbols` → `truncated: true`, `files.length === 2`, `total === 8`. `--save` → `.output/scan-file-symbols.json`. Arrow constant `const zz = () => 0` → `functions[]` dengan `isArrow: true`; `const zzAsync = async () => 0` → `isArrow: true` + `isAsync: true`. Function declaration biasa tak pernah dapat `isArrow`. Exit 0/2/3 sesuai DoD |
| **Pelajaran** | Regex `/g` dengan `exec()` dalam loop for-of atas array `lines` menyebabkan `lastIndex` ter-advance antar iterasi — match terlewat di iterasi berikutnya. Selalu hindari flag `/g` pada regex yang di-test per-baris independen. Juga: 1-based `startLine` harus dikonversi ke 0-based index sebelum akses array `lines[]` |
| **Log Keyword** | `extractSymbols`, `findBlockEnd`, `findExpressionEnd`, `ScannedFunction.isArrow`, `ScanFileJsonOutput.truncated`, `arrowNames`, `02f2a25` |
| **Deploy** | ✅ LIVE 2026-12-21 (commit lokal; push belum) |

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
