# CHANGELOG_FIXES

Riwayat perbaikan zhi-cli. Terbaru di atas, terlama di bawah.

<!-- ENTRI BARU DI BAWAH BARIS INI -->

## Fix #26 — `ts-functions`: aturan `function-prefix` baru (§3a awalan nama per folder)
| 2026-12-22 | `src/functions/shared/audit-rules.ts`, `docs/id/commands/ts/functions.md` | Nama function tanpa awalan folder tak terdeteksi `ts-functions`: `main` di `src/cli/index.ts` harusnya `cliMain`; `parseCreateCommandArgs` di `create-command.ts` harusnya `createCommandParseArgs` (aturan awalan per folder belum ada di engine audit) | `extractFunctions()` hanya cek camelCase generik (rule `function-camelcase`), tak ada aturan berbasis path/folder; §3a belum terdokumentasi | (1) `audit-rules.ts`: rule baru `function-prefix` (scope function, status **warn** — konvensi penamaan, bukan hard rule AGENTS.md; exit code tak terpengaruh). Prefix dihitung dari path rel: `src/cli/**` → `cli`; `src/functions/commands/<base>.ts` → camelCase base (`create-command` → `createCommand`); `src/functions/flags/<flag>.ts` → nama flag; file lain (`shared/`, root) → tak dievaluasi. Pengecualian: `handle<Command>` sesuai `COMMAND_HANDLER_EXPORTS` (list command known: 8 base names). (2) Doc §3a: tabel folder + kriteria function + status warn + catatan implementasi. | `node dist/cli/index.js ts-functions --folder src/functions` → 121 hit `function-prefix` (warn), 15 error pre-existing, exit 1 (dari error lama, bukan aturan baru); test unit inline: `cli main` → warn, `cliMain` → ok, `parseCreateCommandArgs` → warn, `handleCreateCommand` → ok, `shared/extractFunctions` → tanpa hit, `saveJsonFile` → ok. typecheck+build hijau. | (1) Aturan berbasis path di regex engine v1: `requiredPrefix()` dari `rel` saja cukup — tak perlu AST. (2) Handler `handleXxx` harus dikecualikan eksplisit karena mengikuti pola `COMMAND_HANDLER_EXPORTS`, bukan prefix base. (3) Status `warn` (bukan `error`) agar tak memblokir CI — konvensi, bukan hard rule. | `function-prefix`, `requiredPrefix`, `KNOWN_HANDLERS`, `§3a`, `audit-rules.ts`, `cliMain`, `createCommandParseArgs`, Fix #26 | ✅ LIVE 2026-12-22 (commit `f707aef`) |

## Fix #25 — `create-flag`: scaffold flag baru (3 placeholder + proposal doc `docs/id/flags/<name>.md` + update `IMPLEMENTED_FLAGS`/matriks)

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/functions/commands/create-flag.ts` (baru), `src/types/commands/create-flag.ts` (baru), `src/constants/commands/create-flag.ts` (placeholder), `src/cli/index.ts`, `src/constants/shared/commands.ts`, `docs/id/commands/create/flag.md` | `zhi create-flag` belum ada — proposal `docs/id/commands/create/flag.md` status PROPOSAL; scaffold flag baru masih manual (3 file `*/flags/<name>.ts` + update `IMPLEMENTED_FLAGS` + matriks, Fix #24 menunjukkan 4+ langkah manual per flag) | `create-command` sudah diimplementasi (Fix #24 era) tapi pasangannya `create-flag` belum; user minta implementasi + pembuatan markdown di `docs/id/flags/` setelah scaffold | (1) `functions/commands/create-flag.ts`: parser (`--command <cmd>` opsional, `--force`, `--print`, `--save`), validasi nama regex `^[a-z][a-z0-9-]{0,63}$`, cek `REMOVED_FLAGS` → exit 2, cek `COMMAND_BASE_NAMES` target `--command` → exit 2. (2) Scaffold 3 placeholder + **stub proposal doc `docs/id/flags/<name>.md`** (kebijatan sama dengan `commandDocPlaceholder` di `create-command.ts` — doc tak di-overwrite; tanpa doc, `zhi health` `flag-1to1-*` merah). (3) `updateFlagsTs`: sisip ke `IMPLEMENTED_FLAGS` sebelum `] as const;`, deteksi duplikat per-baris (`"name",`) — regex `"name"\b` tak pernah match karena `\b` setelah kutip penutup tak ada boundary (root duplikasi `"verbose"` 3× di sesi awal). (4) Idempotensi: `isFlagRegisteredOnDisk()` baca `flags.ts` dari disk (registry compile-time tak mencerminkan edit run sebelumnya tanpa rebuild) → run ke-2 exit 0 "already registered"; `--force` melewati cek ini (DoD #6: override). (5) `updateCommandsTs`: sisip `{ flag: "<name>" }` di baris matriks command, scope duplikat-check + insert ke blok `flags: [` baris itu saja (bukan scan ke akhir file → entry tak sengaja masuk baris lain). (6) Registrasi: `cli/index.ts` (namespace import + `MODULES`), `commands.ts` (`COMMAND_BASE_NAMES`, `COMMAND_HANDLER_EXPORTS`, baris matriks `create-flag` dengan `force`/`print`/`save`) | Semua 8 DoD §7 lulus: (1) `create-flag verbose` → 4 created (3 ts + `docs/id/flags/verbose.md`) + `flags.ts` updated; (2) run ke-2 → exit 0 "already registered"; (3) `--command test` → exit 2; (4) `paths` → exit 2 (REMOVED_FLAGS); (5) `123` → exit 2; (6) `--force` → exit 0, 4 file di-override; (7) typecheck+build hijau; (8) `zhi health` exit 0, 0 error, tak ada `flag-missing-*` untuk flag baru (warn `force`/`since` pre-existing). `--command doctor` happy path: `dry-run` masuk baris matriks `doctor` di dalam blok `flags: [` yang benar; `--print`/`--save` keluaran JSON `.output/create-flag.json` sesuai §2 #7/#8 | (1) Idempotency check harus baca registry dari disk, bukan import compile-time — dua run tanpa rebuild di antaranya tak terdeteksi lewat `IMPLEMENTED_FLAGS` statis. (2) Regex word-boundary setelah string literal kutip (`"name"\b`) tak pernah match — pakai perbandingan per-baris (`line.trim() === '"name",'`). (3) Insert ke matriks harus scope ke blok `flags: [` baris target; cek duplikat yang scan ke akhir file membuat flag terlewat duplikasi antar baris | `create-flag`, `handleCreateFlag`, `isFlagRegisteredOnDisk`, `updateFlagsTs`, `updateCommandsTs`, `docs/id/flags/<name>.md`, Fix #25 | ✅ LIVE 2026-12-22 (commit `256a56c`) |

## Fix #24 — `cli/index.ts`: dispatch string-based (hapus `HANDLERS` + 6 named import); `fix` → `IMPLEMENTED_FLAGS`; `help.ts` placeholder di 3 kategori

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/cli/index.ts`, `src/constants/shared/commands.ts`, `src/constants/shared/flags.ts`, `src/constants/shared/handlers.ts` (hapus), `src/functions/flags/help.ts` (baru), `src/constants/flags/help.ts` (baru), `src/types/flags/help.ts` (baru) | (1) `constants/shared/handlers.ts` import 6 handler dari `functions/commands/*` → `dep-const-no-fn` error (rule §4: `constants/*` tak boleh import `functions/*`). (2) `docs/id/flags/help.md` ada tapi tak ada modul `*/flags/help.ts` → `flag-orphan-proposal` warn. (3) `zhi health` masih menampilkan `--fix` sebagai `comingFlag` padahal `health.ts` sudah parse `case "--fix"` sejak Fix #15. | `handlers.ts` dibuat sebelum rule §4 di-enforce; `help.ts` tidak dibuat saat `help.md` proposal dibuat (sudah di-*scaffold* Fix #12 tapi terlewat karena tak ada `COMING_FLAGS` entry); `fix` tak pernah di-*promote* ke `IMPLEMENTED_FLAGS` setelah implementasi `runFix` | (1) Hapus `handlers.ts`. `cli/index.ts`: 6 named handler import diganti namespace import table (`* as doctorModule` …); `MODULES: Record<CommandBaseName, unknown>`; `resolveHandler(command)` baca export name dari `COMMAND_HANDLER_EXPORTS` (string, di `constants/shared/commands.ts`) lalu lookup di module object. (2) Buat `help.ts` placeholder di `functions/`, `constants/`, `types/` `flags/` (pattern sama dengan `fix.ts`). (3) `constants/shared/flags.ts`: `"fix"` masuk `IMPLEMENTED_FLAGS`; `COMING_FLAGS` dikosongkan. (4) `constants/shared/commands.ts`: tambah `COMMAND_HANDLER_EXPORTS`; hapus field `run` dari semua 6 baris `COMMAND_FLAG_MATRIX`; `flag: "fix"` di health tak lagi punya `note`/`comingFlag`. | `npm run build` + `postbuild-check` hijau. `zhi health` exit 0, `dep-const-no-fn` 0 violations, `flag-orphan-proposal` ok. `zhi health --fix` exit 0. `zhi help health` menampilkan `--fix` sebagai flag biasa (tanpa note). `zhi ts-scan`, `zhi doctor`, `zhi log`, `zhi init` semua exit 0 (dispatch via `resolveHandler` benar). `zhi ts-scan --folder src` exit 0. | (1) Rule §4 (`constants/*` tidak import `functions/*`) harus di-enforce sejak awal wiring dispatch — `handlers.ts` di `constants/` adalah pola yang melanggar; string-based lookup memindahkan wiring ke `cli/` yang memang boleh import `functions/*`. (2) Setelah flag diimplementasi di parser (`case "--fix"`), `IMPLEMENTED_FLAGS` + `COMMAND_FLAG_MATRIX` harus di-*promote* di fix yang sama — jangan biarkan stale `comingFlag`/`note` tetap ada. (3) Placeholder `help.ts` di 3 kategori harus dibuat di fix yang sama dengan proposal `help.md`, bukan ditunggu `--fix`. | `COMMAND_HANDLER_EXPORTS`, `resolveHandler`, `MODULES`, `HANDLERS` hapus, `handlers.ts` hapus, `fix` → `IMPLEMENTED_FLAGS`, `COMING_FLAGS` kosong, `help.ts` placeholder, `flag-orphan-proposal`, `dep-const-no-fn`, `cli/index.ts dispatch`, Fix #24 | ✅ LIVE 2026-12-22 |

## Fix #23 — `ts-scan`: flag `--root` & `--paths` dihapus (non-standard); `ts-functions`: `--folder` kini wajib (exit 2 bila tak ada); `audit-targets.ts` dihapus

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/functions/commands/ts-scan.ts`, `src/types/commands/ts-scan.ts`, `src/constants/shared/flags.ts`, `src/constants/shared/commands.ts`, `src/functions/commands/health.ts`, `src/functions/commands/ts-functions.ts`, `docs/id/commands/ts/functions.md`, `docs/id/commands/ts/scan.md`, `docs/id/flags/{folder,limit,save,print}.md` | `ts-scan` masih menerima flag `--root` (jalur flat legacy) dan `--paths` (opt-out path-list mode); keduanya non-standard dan tidak ada di `IMPLEMENTED_FLAGS` | `--root` adalah jalur lama untuk scan di luar project root sebelum `--folder` ada; `--paths` adalah opt-out ke bentuk ringkas yang kini tak dipakai karena detail-symbol jadi default output. `ts-functions` tanpa `--folder` membaca `.output/ts-scan-paths.json` — jalur yang kini tak bisa di-generate lagi (karena `--paths` dihapus). `audit-targets.ts` (`resolveAuditTargets`) hanya melayani jalur lama itu. | (1) `ts-scan` parser: `--root` dan `--paths` dihapus dari switch — kini masuk `unknown` → exit 2 USAGE. (2) `ScanOptions`: field `root` dihapus. (3) `scanSaveName`: parameter `mode` dihapus; `ts-scan-paths*` tak lagi di-generate. (4) `ts-functions`: tanpa `--folder` → exit 2 USAGE (pesan `--folder is required`). (5) `audit-targets.ts` dihapus (sudah tak ada di repo). (6) `REMOVED_FLAGS = ["paths", "root"]` ditambahkan ke `constants/shared/flags.ts`; `IMPLEMENTED_FLAGS` tanpa keduanya. (7) `health.ts`: `REMOVED_FLAGS` diimport dan dimasukkan ke `knownFlags` (suppressed dari `flag-excess`) tapi tidak masuk `declaredFlags` (tidak trigger `flag-missing-*`). (8) Semua doc di-sync. | `node dist/cli/index.js ts-scan --root src` → exit 2; `node dist/cli/index.js ts-scan --paths` → exit 2; `node dist/cli/index.js ts-scan --folder src/functions` → exit 0; `node dist/cli/index.js ts-functions` (tanpa `--folder`) → exit 2; `node dist/cli/index.js ts-functions --folder src/functions` → exit 0/1; `npm run typecheck` + `npm run build` hijau | Flag non-standard yang sudah digantikan flag standar harus dihapus dari parser (bukan di-deprecate) supaya tak ada ambiguitas jalur. `REMOVED_FLAGS` di `flags.ts` + `knownFlags` di `health.ts` = audit trail tanpa false-positive `flag-excess`/`flag-missing`. | `--root`, `--paths`, `REMOVED_FLAGS`, `ts-scan-paths.json`, `audit-targets.ts`, `ts-functions --folder required`, Fix #23 | ✅ LIVE 2026-12-22 |

## Fix #22 — `docs/id/commands/ts/functions.md` dihapus referensi `--root`/`--paths` (jalur lama `ts-scan` kini hanya `--folder`)

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `docs/id/commands/ts/functions.md` | `functions.md` masih menyebut flag `--root` dan `--paths` `ts-scan` di 10+ lokasi — jalur lama input `ts-functions` kini hanya memakai `--folder src/functions --paths --save`; `--root` sudah bukan jalur standar | Fix #21 memperketat `--root` jadi flat-only (subtree → `--folder`) tapi `functions.md` tak di-sync; referensi `--root` masih dianggap valid jalur lama | Semua referensi `--root` di `functions.md` diganti `--folder`: §2 #9, §4 Prasyarat (3 lokasi: sumber JSON, konsekuensi desain, pesan error), §4a "Masalah yang Diatasi", tabel "Perbedaan dengan Jalur .output", §4 aturan #4, §6 (2 item), §8 DoD (2 item). `--paths` tetap disebut sebagai opt-out flag `ts-scan` (bukan dihapus) | `grep -n -- "--root\|--paths" docs/id/commands/ts/functions.md` → 0 match `--root` (hanya `--paths` sisa di konteks `ts-scan`); `npm run typecheck` + `npm run build` hijau | dokumen command harus di-sync setiap kali flag jalur di command lain berubah — tidak cukup hanya meng-update command yang berubah | `--root` dihapus dari `functions.md`, `ts-scan --folder src/functions --paths --save`, `ts-scan-paths.json` | ✅ LIVE 2026-12-22 |

## Fix #21 — Nama file `--save` `ts-scan`/`ts-functions` memakai nama command (bukan nama modul lama); jalur input `ts-functions` kini `ts-scan-paths.json`; validasi flat path `--root`

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/functions/commands/ts-scan.ts` (`scanSaveName`, parser `--root`), `src/functions/commands/ts-functions.ts` (`auditSaveName`, 3 pesan help), `src/functions/shared/audit-targets.ts` (`SCAN_INPUT_NAME`), `docs/id/commands/ts/{scan,functions}.md`, `docs/id/flags/{save,folder,limit}.md` | (1) User: hasil `--save` ts-scan harus `.output/ts-scan*.json` bukan `.output/scan-file*.json` (sisa penamaan lama `scan-file.ts` dari sebelum rename command Fix #18); (2) `auditSaveName` ts-functions masih memakai basis `audit-functions` (nama modul lama, Fix #17/18), harus `ts-functions`; (3) **bug lama yang ketemu di tengah**: jalur input `ts-functions` (tanpa `--folder`) mencari `scan-file.json` (basis tanpa suffix) padahal `ts-scan --root <dir> --save` (default, tanpa `--paths`) menulis `ScanFileJsonOutput` ke file itu — bentuk data tak cocok (`string[]` flat vs envelope object), `resolveAuditTargets()` selalu gagal `"<not an array>"`; (4) `--root` tak pernah memvalidasi nilai — `--root src/functions` (nested subtree) dulu lolos & hasilkan path bersubsidi yang justru merusak input flat yang diharapkan `ts-functions` | Penamaan file `--save` tak pernah ikut rename command Fix #17/#18 (hanya nama CLI-nya yang diganti, bukan konvensi nama file); `SCAN_INPUT_NAME` di `audit-targets.ts` ditulis sekali saat `--root`+`--save` masih menghasilkan `string[]` flat (sebelum Fix #16 membuat detail-symbol jadi default) lalu tak pernah di-sync | `scanSaveName` ts-scan: basis `scan-file`/`scan-file-paths` → `ts-scan`/`ts-scan-paths`; caller-nya kini meneruskan `flags.root` (signature jadi `(mode, folder, root)`), tak mengubah logika nama (suffix hanya dari `--folder`). `auditSaveName` ts-functions: `audit-functions` → `ts-functions`. `SCAN_INPUT_NAME` audit-targets: `scan-file.json` → `ts-scan-paths.json` (bukan `ts-scan.json` — file input jalur lama memang harus hasil mode `--paths`, bentuknya `string[]` flat, cocok dengan validasi `resolveAuditTargets`). Parser `--root` ts-scan: nilai berisi `/` atau `\` → `unknown` (USAGE 2), hanya nama directory satu tingkat diizinkan (subtree → `--folder`); pesan help ts-functions di-update agar mengarahkan ke `zhi ts-scan --root <flat> --paths --save` yang benar. Semua referensi `scan-file*.json`/`audit-functions*.json` di docs (`save.md` §2/§4/§4a, `functions.md` §2/§4/§5, `scan.md` §2/§4/§5/§8, `folder.md`, `limit.md`) di-sync | `zhi ts-scan --save` → `ts-scan.json`; `--folder src/functions --save` → `ts-scan_src_functions.json`; `--paths --save` → `ts-scan-paths.json`; `--paths --folder src/functions --save` → `ts-scan-paths_src_functions.json` (semua terverifikasi nyata); `zhi ts-scan --root src/functions --paths` → exit 2 (nested ditolak), `--root src --paths` → exit 0 (flat valid); `zhi ts-functions --save` → `ts-functions.json`, `--folder src/functions --save` → `ts-functions_src_functions.json` (terverifikasi nyata); `npm run typecheck` + `npm run build` hijau; `grep '"ts-scan.json"\|scan-file\|audit-functions\.' src/ docs/` → sisa hanya di konteks eksplisit "basis nama lama" / catatan historis rename (sengaja dibiarkan) | rename command / konvensi nama file `--save` harus di-check bersama, bukan terpisah; validasi `--root` yang longgar (tanpa check nilai) bisa diam-diam menghasilkan input rusak untuk command lain yang bergantung padanya — selalu test jalur antar-command (`ts-scan → ts-functions`) utuh, bukan tiap command sendiri-sendiri | `scanSaveName`, `auditSaveName`, `ts-scan-paths.json`, `ts-functions.json`, `--root` flat, `SCAN_INPUT_NAME`, `resolveAuditTargets` | PENDING verifikasi |

## Fix #20 — Set extension `ts-scan` diperketat `mjs` → `mts` (kode + semua dokumen + string help)

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/constants/commands/ts-scan.ts`, `src/constants/shared/commands.ts`, `src/functions/commands/{ts-scan,ts-functions}.ts`, `src/functions/shared/audit-targets.ts`, `src/types/commands/ts-scan.ts`, `docs/id/commands/ts/{scan,functions}.md`, `docs/id/flags/{folder,limit}.md` | User melapor (check ulang 2026-12-22): file `.mjs` masih ikut terdeteksi `zhi ts-scan` padahal seharusnya set extension = `{ts,tsx,mts}` saja. Kode `DEFAULT_SCAN_EXTS` masih `["ts","tsx","mjs"]` (sisa Fix #16 yang menetapkan set awal `{ts,tsx,mjs}`); 10+ string di `src/` & docs masih menyebut `mjs` | Fix #16 menetapkan `{ts,tsx,mjs}` sebagai set hardcode; user kemudian memutuskan set seharusnya `{ts,tsx,mts}` — perubahan keputusan ini belum pernah dieksekusi di kode/dokumen | `DEFAULT_SCAN_EXTS = ["ts","tsx","mts"]` (constants/commands/ts-scan.ts:16). Semua JSDoc/string help/komentar/deskrpisi flag yang menyebut `{ts,tsx,mjs}` atau `["ts","tsx","mjs"]` di-update ke versi `mts` (6 file `src/`: 2 string di `commands.ts` (desc + note), 2 komentar di `ts-scan.ts`, 1 string help di `ts-functions.ts`, 1 JSDoc di `audit-targets.ts`, 1 JSDoc di `types/commands/ts-scan.ts`; 4 file docs via `sed`: `scan.md` §2/§3/§4/§4.2/§8, `functions.md` baris 12, `folder.md` §5.4, `limit.md` §2/§5.4). Contoh output `scan.md` §3 di-refresh: `scripts/postbuild-check.mjs` tak lagi muncul di output nyata (total 47 → 46), contoh `--print` JSON di-update, catatan eksplisit "mjs tak lagi dipindai" ditambahkan di §2/§8 | `node dist/cli/index.js ts-scan` → `ext: ["ts","tsx","mts"]`, total 46, 0 file `.mjs` di output (sebelumnya 1: `scripts/postbuild-check.mjs`, total 47); `zhi ts-scan --folder src/functions --print` → `total: 15` tak berubah (folder `src/` memang tak punya file `.mjs`); `zhi ts-scan --save` tetap menghasilkan `scan-file*.json` (bukan `ts-scan_*.json` — poin 3 user, tak berubah sejak awal, kini terverifikasi lagi); `npm run typecheck` + `npm run build` hijau; `grep -rn '"ts", "tsx", "mjs"\|{ts,tsx,mjs}' docs/ src/` → 0 match (sisa `mjs` di docs hanya dalam konteks penjelasan "mjs tak lagi dipindai") | keputusan user soal set extension bisa berubah setelah kode+docs sudah "konsisten" — jangan menganggap satu keputusan Fix #N final selamanya; selalu konfirmasi kembali set yang diharapkan user bila ada laporan file tak-tersangka ikut ter-deteksi | `DEFAULT_SCAN_EXTS`, `{ts,tsx,mts}`, `mjs` → `mts`, `total: 46`, `scan-file*.json`, `ts-scan_*.json` | PENDING verifikasi |

## Fix #19 — Docs `ts-scan` & flag sweep: default scan base = CWD (bukan `src`), ext `["ts","tsx","mjs"]` konsisten, path `types/core/*`→`types/commands/*`, referensi `src/cli/commands/*`→`src/functions/commands/*`, contoh output di-sync ke hasil nyata `zhi ts-scan`

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `docs/id/commands/ts/scan.md`, `docs/id/flags/folder.md`, `docs/id/flags/limit.md`, `docs/id/flags/print.md`, `docs/id/flags/save.md`, `docs/id/flags/fix.md`, `docs/id/commands/{doctor,init,log,health}.md`, `docs/id/commands/ts/functions.md`, `docs/id/src-structure.md` | (1) `scan.md` §2 #4 "Root scan" ambigu — bisa dibaca default scan base = `src`; kode (`handleScanFile` ts-scan.ts:641) memakai `flags.folder ?? flags.root ?? process.cwd()` — tanpa flag, scan = CWD; `DEFAULT_SCAN_FOLDER = "src"` hanya saat `--folder` tanpa nilai; (2) `scan.md` §4.2 JSDoc `ScanFileJsonOutput.ext` masih "default `["ts","tsx"]`" (stale sejak Fix #16); `folder.md` §5.4 contoh `--print` juga masih `["ts","tsx"]`; (3) banyak dokumen masih referensi `src/types/core/{scan,cli,doctor}.ts` & `src/functions/core/{parse-flags,ensure-zhi-dir,output-dir}.ts` — path asli sejak restrukturisasi: `src/types/commands/*`, `src/types/shared/*`, `src/functions/shared/*`, `src/functions/flags/*`; (4) banyak tabel "Dampak terhadap Kode" masih tulis `src/cli/commands/{log,doctor,ts-scan,ts-functions,init,health,scan-file,audit-functions}.ts` — sejak Fix #19 (sebelumnya sesi ini) handler pindah ke `src/functions/commands/*`; `src/cli/` kini hanya `index.ts`; (5) `src-structure.md` baris 139 & 225 masih tulis nama command `audit-functions`/`scan-file` (lama, tak sesuai Fix #17/#18); (6) contoh output `zhi ts-scan` di `scan.md` §3 & `folder.md` §5.4 menyebut file/symbol yang tak sesuai hasil nyata (mis. `src/functions/core/audit-rules.ts` padahal `audit-rules.ts` ada di `src/functions/shared/`; `total: 8` padahal `total: 15`) | Fix #16 update kode ext ke `{ts,tsx,mjs}` tapi JSDoc/envelope tidak di-sync; Fix #17/#18 rename command tapi doc "Dampak terhadap Kode" di berbagai flag/ command tak di-follow; contoh output ditulis sekali saat implementasi awal lalu tak di-refresh saat struktur `src/` berubah | §2 #4 disalin: "tanpa flag → CWD; `--folder` → subtree project root; `--root` → jalur flat; `--folder`+`--root` eksklusif". JSDoc `ext` + semua contoh `--print` → `["ts","tsx","mjs"]`. Path `src/types/core/*` → `src/types/commands/*`/`src/types/shared/*` (6 lokasi di 5 file). `src/cli/commands/*.ts` → `src/functions/commands/*.ts` di tabel dampak kode (12 lokasi di 8 file). `src-structure.md` nama command → `ts-functions`/`ts-scan` + catatan "sejak Fix #19". Contoh output `scan.md` §3 & `folder.md` §5.4 di-rewrite dari output nyata `zhi ts-scan`/`--folder src/functions` (`node dist/cli/index.js ts-scan ...`), termasuk `total: 15` & path `src/functions/shared/*` yang benar | `grep -rn 'src/cli/commands/(log\|doctor\|ts-scan\|ts-functions\|init\|health)\.ts\|src/types/core/\|AuditFinding\[\]' docs/` → 0 match; `grep -rn '"ts", "tsx"' docs/` → 0 match; `npm run typecheck` + `npm run build` hijau; `zhi ts-scan` (default, tanpa flag) → scan dari CWD, `ext: ["ts","tsx","mjs"]`, `total: 47` — cocok contoh `scan.md` §3; `zhi ts-scan --folder src/functions --print` → `root: "src/functions"`, `total: 15`, path `src/functions/shared/*` — cocok contoh `scan.md` §4.2 & `folder.md` §5.4; `zhi ts-scan --ext ts` → exit 2 (USAGE); `zhi ts-scan --root src/functions --paths` → exit 0, path flat | rename command / ubah konstanta / restrukturisasi `src/` → SEMUA doc "Dampak terhadap Kode" & contoh output harus di-refresh, bukan hanya doc command-nya; contoh output yang tak di-verify terhadap `node dist/cli/index.js` cepat jadi stale (5 contoh di 2 file terlewat di sesi ini) | `DEFAULT_SCAN_EXTS`, `ext: ["ts","tsx","mjs"]`, `scan.md §2 #4`, `types/commands/ts-scan.ts`, `functions/commands/`, `src-structure.md`, `total: 15`, `src/functions/shared/` | PENDING verifikasi |

## Fix #18 — CLI subcommand renamed to match module base names (`ts-scan`, `ts-functions`)

**Perubahan (2026-12-22):**
- `zhi scan:file` → `zhi ts-scan` (handler `src/cli/commands/ts-scan.ts`)
- `zhi audit:functions` → `zhi ts-functions` (handler `src/cli/commands/ts-functions.ts`)
- `cli/index.ts`: `switch` case & `displayKey` disesuaikan; lama `scan:file`/`audit:functions` → "Unknown command" (USAGE 2)
- Pesan stderr/usage di `ts-functions.ts` & `ts-scan.ts` pakai label baru
- `COMMAND_FLAG_MATRIX` keys sudah `ts-functions`/`ts-scan` (Fix #17)
- Docs `docs/id/commands/ts/*.md`, `src-structure.md`, `AGENTS.md` — semua referensi `scan:file`/`audit:functions` → `ts-scan`/`ts-functions`
- Nama file `.output/*.json` (`scan-file*.json`, `audit-functions*.json`) TIDAK berubah
- `zhi help` kini menampilkan `ts-scan` & `ts-functions` sebagai label command

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `src/cli/index.ts`, `src/cli/commands/ts-{scan,functions}.ts`, 5 files docs | CLI subcommand masih pakai nama lama (`scan:file`, `audit:functions`) padahal module base name sudah `ts-scan`/`ts-functions` (Fix #17) — tidak konsisten antara nama CLI dan nama modul | naming divergen sejak Fix #17 rename modul | rename subcommand CLI ikut module base name; label lama jadi unknown command | `typecheck`+`build` hijau; `zhi ts-scan --paths` → exit 0; `zhi ts-functions --folder src/functions` → exit 1 (2 error health.ts, pre-existing); `zhi scan:file` → "Unknown command" (USAGE) | rename modul harus selalu diikuti rename CLI + docs dalam fix yang sama, bukan dibiarkan divergen | `ts-scan`, `ts-functions`, `scan:file`, `audit:functions` | PENDING verifikasi |

## Fix #16 — Migrasi docs ke `ts/` + hapus flag `--ext` (`scan:file` kini hardcode `{ts,tsx,mjs}`)

**Migrasi dokumen (2026-12-22):**
- `docs/id/commands/scan/file.md` → `docs/id/commands/ts/scan.md`
- `docs/id/commands/audit/functions.md` → `docs/id/commands/ts/functions.md`
- Folder `scan/` & `audit/` dihapus (kosong setelah migrasi).
- Semua cross-reference diperbaiki: `docs/id/flags/{folder,limit,print,save}.md`,
  `docs/id/commands/health.md`, JSDoc di 8 file `src/` (scan-file,
  audit-functions, constants, types, functions — 2 lokasi per file).

**Perubahan perilaku `zhi scan:file`:**
- Flag `--ext` **dihapus**. Argument `--ext <x>` kini → exit 2 (USAGE,
  unknown flag) — handler memakai jalur `unknown[]` yang sama seperti
  `--symbols` (hapus 2026-12-22).
- `DEFAULT_SCAN_EXTS` berubah `["ts","tsx"]` → `["ts","tsx","mjs"]`
  (`src/constants/commands/scan-file.ts`) — set tidak dapat di-override
  dari CLI; `mjs` kini ikut dipindai otomatis.
- Usage string di `scan-file.ts` tak lagi menyebut `--ext`.
- `ScanFileJsonOutput.ext` kini selalu `["ts","tsx","mjs"]` (envelope).

| Tanggal | File | Masalah | Akar | Fix | Verifikasi | Pelajaran | Log Keyword | Deploy |
|---|---|---|---|---|---|---|---|---|
| 2026-12-22 | `docs/id/commands/{scan,audit}/` → `ts/`, `src/constants/commands/scan-file.ts`, `src/cli/commands/scan-file.ts`, `src/types/commands/scan-file.ts`, 8 JSDoc refs | docs `scan`/`audit` bertingkat padahal command tunggal; `--ext` bikin cakupan scan tak deterministik lintas project | — | migrasi folder + hapus `--ext` + hardcode `{ts,tsx,mjs}` | `typecheck` hijau; `scan:file --ext mjs` → EXIT=2; `scan:file --print` → `ext: ["ts","tsx","mjs"]`, total 52 file (mjs terhitung 1); `--ext --folder` → EXIT=2 | flag yang sudah dihapus tetap harus consume nilai-nya agar parser tak salah-menafsir argumen berikutnya | `scan:file`, `--ext`, `mjs`, `ts/scan.md` | PENDING verifikasi |

## Fix #15 — `zhi health --fix`: tambah fase quarantine (rename file liar ke prefix `_`) + check `flag-excess`/`cmd-excess` sadar-quarantine

`--fix` kini berjalan dalam 2 fase. **Fase 1** rename file liar
(tak terdaftar di `COMMAND_BASE_NAMES` / `shared/flags.ts` / tak punya
proposal) ke bentuk `_` prefix — mis. `src/types/flags/test.ts`
→ `_test.ts` — agar mudah dilihat di file browser. **Fase 2**
sebagaimana sebelumnya: buat placeholder untuk modul yang hilang.
Check `flag-1to1-*`, `flag-excess`, `cmd-1to1-*`, `cmd-excess`
kini memperlakukan file ber-`_` prefix sebagai `warn` (quarantined),
bukan `error` — file sudah terquarantine, tinggal review manual.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/functions/commands/health.ts` (`quarantineRogueFiles()`, `partitionQuarantined()`, update `runFix` fase 1+2, update `checkFlag1to1` & `checkCommand1to1` untuk sadar-quarantine), `docs/id/flags/fix.md` (§5 fase 1/2, §7 keterbatasan, §8 DoD), `docs/id/commands/health.md` (§3.2/§3.3, §4 tabel `--fix`) |
| **Masalah** | File liar di `*/flags/` atau `*/commands/` terdeteksi sebagai `error` generik (`flag-excess` / `cmd-excess`), tapi tidak ada cara otomatis untuk "menyisihkannya" agar user bisa lihat mana file yang bermasalah; `zhi health --fix` hanya membuat placeholder, tidak menangani file yang seharusnya tidak ada |
| **Akar** | Desain v1 `--fix` hanya mencakup "create" (buat modul yang hilang), tidak mencakup "quarantine" (sisihkan file yang tak seharusnya ada) |
| **Fix** | `quarantineRogueFiles(root, category, subfolder, knownNames)`: untuk tiap file `.ts` di `src/<category>/<subfolder>/` yang base-nya tak ada di `knownNames` dan belum ber-`_` → `fs.renameSync` ke `_<base>.ts`. `partitionQuarantined(names)` helper: pisahkan nama ber-`_` (quarantined) dari nama aktif; check-check `*excess*` & `*1to1*` hanya evaluasi nama aktif (quarantined → `warn`). `runFix` kini 2 fase: quarantine dulu, baru create placeholder |
| **Verifikasi** | `tsc --noEmit` + `npm run build` hijau. Skenario `echo 'export type Test=number;' > src/types/flags/test.ts` lalu `zhi health --fix`: output `[ok] fix renamed src/types/flags/test.ts → _test.ts (quarantined — not in shared/flags.ts + proposals)`; file jadi `_test.ts`. `zhi health` pasca-fix: `[warn] flag-1to1-types quarantined: _test`, `[warn] flag-excess quarantined: _test`, `[warn] hyg-kebab types/flags/_test.ts`, exit 0 (warn tak memengaruhi exit). Re-run `--fix` idempoten (file ber-`_` tak di-rename ulang), exit 0. State repo normal (tanpa file liar): 0 quarantined, semua check seperti sebelumnya |
| **Pelajaran** | (1) Rename dengan prefix `_` lebih aman daripada delete: file tidak hilang, masih bisa di-review & di-*git diff*. (2) `*/` di dalam JSDoc (mis. `` `*/commands/` ``) memutus block comment — hindari wildcard `*` di antara `*/` di komentar TypeScript; ulangi bug yang sama 2 kali di sesi ini. (3) File terquarantine memicu `hyg-kebab` warn (bukan kebab-case) — by design, sinyal bahwa belum di-resolve; jangan dianggap bug |
| **Log Keyword** | `quarantineRogueFiles`, `partitionQuarantined`, `flag-excess`, `cmd-excess`, `zhi health --fix`, `rename`, `_` prefix, `docs/id/flags/fix.md §5/§7` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

## Fix #14 — `zhi health`: tambah cek `cmd-excess`, `cmd-missing-*`, `flag-excess`, `flag-missing-*`

`zhi health` v1 (Fix #11) hanya mengecek arah satu: file di `*/commands/`/`*/flags/`
harus ada deklarasi (rule 1:1). Tidak ada check untuk arah berlawanan
(direksi "tidak seharusnya ada" & "harus ada per kategori"). Fix #14
menambah 8 check baru.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/functions/commands/health.ts` (`checkCommand1to1` + `checkFlag1to1` diperluas: `cmd-excess`, `cmd-missing-fn/const/types`, `flag-excess`, `flag-missing-fn/const/types`), `docs/id/commands/health.md` (§3.2 & §3.3 tabel check diperluas) |
| **Masalah** | (1) `src/types/flags/test.ts` liar (tidak terdaftar di `shared/flags.ts`, tidak punya proposal) → hanya `flag-1to1-types` error generik, tidak menyebut path file; (2) `src/types/flags/fix.ts` dihapus sementara → tidak ada check yang menangkapnya karena `flag-orphan-proposal` hanya cek "≥1 modul di mana pun"; (3) modul command/flag yang hilang di salah satu kategori tidak terdeteksi |
| **Akar** | Check v1 dirancang untuk state awal saat semua modul sudah ada; arah "harus ada per kategori" dan "tidak boleh ada file liar" belum diimplementasikan |
| **Fix** | `cmd-excess`: file di `functions/commands/` yang bukan anggota `COMMAND_BASE_NAMES` → `error`. `cmd-missing-{fn,const,types}`: base name di `COMMAND_BASE_NAMES` tanpa modul di kategori tertentu → `warn`. `flag-excess`: file di `*/flags/` yang tidak terdaftar di `IMPLEMENTED_FLAGS` ∪ `COMING_FLAGS` dan tidak punya proposal → `error` (menangkap `test.ts`). `flag-missing-{fn,const,types}`: flag terdaftar di `shared/flags.ts` tanpa modul di kategori tertentu → `warn` (menangkap `fix.ts` terhapus dari `types/`) |
| **Verifikasi** | `tsc --noEmit` + `npm run build` hijau. Skenario `test.ts` liar → `[error] flag-excess: not declared and no proposal: test`, exit 1. Skenario `fix.ts` dihapus dari `types/` → `[warn] flag-missing-types: types/flags/fix.ts missing`, exit 0 (warn tidak memengaruhi exit code). State repo normal: 53 total check (37 ok / 15 warn / 0 error / 1 skip) — 15 warn dari `flag-missing-*` karena `ext`, `force`, `paths`, `root`, `since` terdaftar di `IMPLEMENTED_FLAGS` tapi modul belum ada di ketiga kategori |
| **Pelajaran** | (1) Check "≥1 modul di mana pun" (`flag-orphan-proposal`) tidak cukup — perlu cek per kategori untuk menangkap modul yang hilang di salah satu kategori; (2) `flag-excess` mendeteksi file liar lebih spesifik daripada `flag-1to1-*` generik — pesan menyebut nama file secara eksplisit; (3) `IMPLEMENTED_FLAGS` yang belum di-*gap-fill* oleh `--fix` (karena tidak punya proposal) akan selalu memunculkan `warn` `flag-missing-*` — ini sinyal bahwa modul perlu dibuat manual atau proposal perlu dibuat |
| **Log Keyword** | `cmd-excess`, `cmd-missing-fn`, `flag-excess`, `flag-missing-types`, `zhi health`, `COMMAND_BASE_NAMES`, `IMPLEMENTED_FLAGS`, `COMING_FLAGS`, `docs/id/commands/health.md §3.2/§3.3` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

## Fix #13 — Pindahkan `audit-rules.ts` & `audit-targets.ts` dari `functions/commands/` ke `functions/shared/`; kosongkan allow-list

`audit-rules` & `audit-targets` tidak memenuhi rule 1:1 `commands/`
(base name ≠ nama file di `cli/commands/`). Sebelumnya dikecualikan
via `COMMAND_DOMAIN_ALLOWLIST`; kini dipindah ke `shared/` sesuai
`src-structure.md` §5.2 — allow-list dikosongkan, bukan dihapus.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `git mv src/functions/commands/audit-rules.ts → src/functions/shared/audit-rules.ts`, `git mv src/functions/commands/audit-targets.ts → src/functions/shared/audit-targets.ts` (import `../shared/` → `./` di `audit-targets.ts`), `src/cli/commands/audit-functions.ts` (import path update), `src/functions/commands/health.ts` (`COMMAND_DOMAIN_ALLOWLIST = []`, JSDoc update), `docs/id/commands/health.md` (§2 #8/#9, §3.2 note allow-list), `docs/id/src-structure.md` (§2 tree, §3 mapping, §6 langkah 7), `AGENTS.md` (file placement rule: modul bukan 1:1 → `shared/`) |
| **Masalah** | `zhi health` `cmd-orphan` `warn` untuk `audit-functions` persisten karena logika domain-nya ada di `audit-rules`/`audit-targets` (allow-list) tanpa placeholder `functions/commands/audit-functions.ts`; juga melanggar `src-structure.md` §5.2 secara teknis (modul di `commands/` harus 1:1 nama dengan `cli/commands/`) |
| **Akar** | Keputusan awal (commit `106ec5f`) memindahkan kedua file ke `commands/` dengan allow-list sebagai pengecualian; `--fix` (Fix #12) sudah membuat placeholder `functions/commands/audit-functions.ts` sehingga `cmd-orphan` warn hilang, tapi pelanggaran §5.2 tetap ada di belakang layar |
| **Fix** | `git mv` kedua file ke `functions/shared/`; update import di `audit-targets.ts` (`../shared/ensure-zhi-dir.js` → `./ensure-zhi-dir.js`) dan di `cli/commands/audit-functions.ts`; `COMMAND_DOMAIN_ALLOWLIST = []`; update semua referensi docs |
| **Verifikasi** | `tsc --noEmit` + `npm run build` (postbuild-check) hijau. `zhi health` → 32 ok / 0 warn / 0 error / 1 skip, exit 0 (sebelumnya 33 ok / 1 warn karena `cmd-orphan` `audit-functions` — kini placeholder sudah ada + allow-list kosong = `cmd-1to1-fn` `ok` tanpa exception) |
| **Pelajaran** | Allow-list adalah pengecualian arsitektur yang harus di-*close* begitu modulnya bisa dipindah ke tempat yang sah — jangan biarkan hidup terus; `zhi health` `cmd-orphan` warn adalah sinyal bahwa allow-list belum sepenuhnya di-*resolve* |
| **Log Keyword** | `COMMAND_DOMAIN_ALLOWLIST`, `audit-rules`, `audit-targets`, `functions/shared`, `git mv`, `cmd-orphan`, `Fix #13`, `src-structure.md §5.2` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

## Fix #12 — `zhi health --fix`: auto-create placeholder modules per `docs/id/flags/fix.md`

Implementasi proposal `docs/id/flags/fix.md` (commit `3edab0e`): flag `--fix`
di `zhi health` membuat file placeholder di `src/{functions,constants,
types}/{commands,flags}/*.ts` berdasarkan `COMMAND_BASE_NAMES`
(`constants/shared/commands.ts`) dan `COMING_FLAGS` + `IMPLEMENTED_FLAGS`
yang punya proposal (`constants/shared/flags.ts`). File yang sudah ada
tidak pernah ditulis ulang — kondisi skip = keberadaan file, bukan inspeksi
isi.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/types/commands/health.ts` (`fix: boolean` di `HealthFlags`), `src/cli/commands/health.ts` (`parseHealthArgs` kenal `--fix`; hasil `runFix()` di-campur ke `HealthCheck[]`; usage string `[--print] [--save] [--fix]`), `src/functions/commands/health.ts` (baru — `runFix(cwd)`, `commandPlaceholder()`, `flagPlaceholder()`, `writePlaceholder()`), file placeholder baru: `src/functions/commands/audit-functions.ts`, `src/constants/commands/{audit-functions,doctor,health,init}.ts`, `src/{functions,constants,types}/flags/fix.ts`, `docs/id/flags/fix.md` (sinkronisasi §2/§4/§5/§7/§8 dengan perilaku akhir), `docs/id/commands/health.md` (§2 #7, §4 matriks flag, §5, §7, §8) |
| **Masalah** | Gap struktur: `COMMAND_BASE_NAMES` memuat `init`/`audit-functions`/`health` tapi modulnya belum ada di `constants/commands/`; `fix` ada di `COMING_FLAGS` tapi tidak ada `*/flags/fix.ts`. Setiap gap menambah `warn`/`error` di `zhi health` tanpa cara otomatis untuk menutupnya |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | `runFix(cwd)` (modul domain, `functions/commands/health.ts`): untuk tiap base name `COMMAND_BASE_NAMES` × 3 kategori dan tiap `COMING_FLAGS` + `IMPLEMENTED_FLAGS`-yang-punya-proposal × 3 kategori, tulis placeholder JSDoc (§3 fix.md) hanya bila file belum ada; `fs.existsSync` = skip. Filter proposal: flag tanpa `docs/id/flags/<name>.md` (mis. `ext`, `force`, `paths`, `root`, `since`) tidak dibuatkan modul — membuat placeholder baru justru menambah pelanggaran `flag-1to1-*`. Exit code tidak dipengaruhi `--fix` (keputusan #5 fix.md) |
| **Verifikasi** | `tsc --noEmit` + `npm run build` (postbuild-check) hijau. `zhi health --fix` run 1: 37 ok / 2 warn (`cmd-orphan` audit-functions + `flag-orphan-proposal` fix — keduanya hilang setelah fix) / 0 error / 27 skip, exit 0; 8 file dibuat (`functions/commands/audit-functions.ts`, `constants/commands/{audit-functions,doctor,health,init}.ts`, 3× `*/flags/fix.ts`), 27 file di-`[skip]`. Re-run: 32 ok / 0 warn / 0 error / 34 skip, exit 0 (idempoten). `zhi health` plain pasca-fix: exit 0. `zhi health --fix --save` → `.output/health.json` 66 entri (33 `fix`), pesan saved di stderr, exit 0 |
| **Pelajaran** | (1) Bug kritis versi awal: heuristik "logika nyata" berbasis regex named-export (`export function|const|class`) melewatkan `export type`/`export interface` → `types/commands/*.ts` & `constants/*.ts` DI-OVERWRITE dengan placeholder. Di-revert `git checkout --`. Solusi akhir: skip = keberadaan file saja (lebih aman, tanpa risiko overwrite). (2) Membuat placeholder untuk flag tanpa proposal melanggar `flag-1to1-*` — filter proposal wajib. (3) Komentar JSDoc `*/flags/...` di `runFix` memutus block comment (`*/` di tengah) → syntax error cascade; hindari `*/` literal di dalam komentar |
| **Log Keyword** | `runFix`, `commandPlaceholder`, `flagPlaceholder`, `writePlaceholder`, `hasRealContent`, `zhi health --fix`, `docs/id/flags/fix.md`, `COMING_FLAGS`, `IMPLEMENTED_FLAGS`, `flag-1to1-*`, `skip = existence` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

## Fix #11 — `zhi health` subcommand: verifikasi kepatuhan struktur `src/` terhadap `src-structure.md`

Implementasi dari `docs/id/commands/health.md` (proposal commit `2f07e16`). Subcommand baru yang menjalankan 33 cek (31 cek id, 30 aktif + `dep-cli-any` skip permanen) dalam 6 kelompok: struktur folder, rule 1:1 commands/flags (dengan allow-list `audit-rules`/`audit-targets`), dependensi import (regex v1), kepatuhan `tsconfig.json`/`package.json`, dan hygiene nama file. Pure read (node:fs), tanpa AST.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/types/commands/health.ts` (baru — `HealthStatus`, `HealthCheck`, `HealthFlags`), `src/functions/commands/health.ts` (baru — `buildHealthContext`, `runHealthChecks`, 33 cek per `health.md` §3), `src/cli/commands/health.ts` (baru — handler + `parseHealthArgs`, `--print`/`--save`; I/O save via `saveJsonFile` sesuai aturan §4 `src-structure.md`), `src/cli/index.ts` (case `health` + help), `docs/id/flags/print.md` + `save.md` (baris `zhi health` di tabel §4) |
| **Masalah** | Tidak ada cara otomatis memverifikasi `src/` masih mematuhi `docs/id/src-structure.md` (rule 1:1, graf dependensi, flag proposals, `tsconfig`); drift antar commit hanya ketahuan manual
| **Akar** | — (fitur baru, bukan bug)
| **Fix** | `runHealthChecks(root)` membangun context sekali (readdir rekursif `src/`, regex import per file dengan resolusi path NodeNext `.js→.ts`, parse `tsconfig.json` strip-komentar, `docs/id/flags/`), lalu 6 grup cek aditif & tahan-gagal. Handler `cli/` yang memanggil `saveJsonFile` (modul domain tak menyentuh fs save — aturan `functions/commands/` → `functions/flags/` = ✗). Exit 0 bila 0 `error`, 1 bila ada; flag tak dikenal → 2 (USAGE)
| **Verifikasi** | `tsc --noEmit` + `npm run build` (postbuild-check) hijau. Repo asli: 31 ok + 1 warn (`cmd-orphan`: audit-functions) + 0 error + 1 skip, exit 0. Sandbox rusak (`functions/shared/pp.ts` import `functions/commands/doctor.ts`): `dep-shared-no-cmd` = 1 error, exit 1, cek lain tetap jalan. `zhi health --print` → JSON 33 entri 100% `JSON.parse()`-able. `zhi health --save` → `.output/health.json` (33 entri, pesan stderr). `zhi health --bogus` → exit 2 + 'Unknown option(s)'
| **Pelajaran** | (1) Regex import v1 hanya menangkap statement import di-baris-awal yang diawali `import` — tidak menangkap `export * from`/dynamic import (sudah didokumentasikan di `health.md` §6 keterbatasan v2). (2) `cmd-orphan` menghasilkan `warn` untuk `audit-functions` karena logika domain-nya `audit-rules`/`audit-targets` (allow-list) — bukan `audit-functions.ts` itu sendiri; handler boleh self-contained tanpa placeholder. (3) `dep-types-no-rt` mengeluarkan 3 baris (per subfolder `types/`) bukan 1, agar total tetap 33 sesuai DoD
| **Log Keyword** | `runHealthChecks`, `buildHealthContext`, `COMMAND_DOMAIN_ALLOWLIST`, `dep-shared-no-cmd`, `cmd-orphan`, `docs/id/commands/health.md`, `HealthCheck`, `.output/health.json`
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum)

## Fix #10 — `zhi init` subcommand: scaffold `.zhi.json`, `.zhi/`, `.gitignore`, `CHANGELOG_FIXES.md`

Implementasi dari `docs/id/commands/init.md` (proposal commit `73ae10d`).
Subcommand baru yang menyiapkan state per-project secara idempoten:
manifest `.zhi.json` (tipe `ZhiManifest`, committed bukan gitignored),
folder `.zhi/` runtime state, blok zhi di `.gitignore`
(insert-if-missing, tidak menyentuh baris user di luar blok), dan
scaffold `CHANGELOG_FIXES.md` + anchor hanya bila belum ada.

| | |
|---|---|
| **Tanggal** | 2026-12-22 |
| **File** | `src/types/shared/manifest.ts` (baru — tipe `ZhiManifest`, `ZhiProjectKind`, `ZhiSyncConfig`, `ZhiManagedFile`, `ZhiTemplateRef`), `src/types/commands/init.ts` (baru — `InitStep`, `InitStatus`, `InitFlags`), `src/functions/commands/init.ts` (baru — `runInit()`, `makeDefaultManifest(kind)`, 4 langkah: `initManifest`, `initZhiDir`, `initGitignore`, `initChangelog`), `src/cli/commands/init.ts` (baru — handler + `parseInitArgs`, hanya `--print` dikenal), `src/cli/index.ts` (case `init` + help), `src/constants/shared/gitignore-entries.ts` (`.zhi.json` ditambahkan ke `GITIGNORE_MANDATORY` — wajib *ada* di `.gitignore`, bukan untuk meng-ignore manifest; manifest-nya sendiri di-commit), `.gitignore` (hapus `.zhi.json` dari daftar ignore sesuai keputusan #11, susun ulang jadi blok zhi), `docs/id/flags/print.md` (baris `zhi init` di tabel §4) |
| **Masalah** | Tidak ada cara untuk menyiapkan project agar aturan zhi (`.zhi/`, manifest, disiplin changelog) langsung jalan; `CHANGELOG_FIXES.md` harus dibuat manual; `.gitignore` bisa kekurangan baris wajib |
| **Akar** | — (fitur baru, bukan bug) |
| **Fix** | `runInit(root)` menjalankan 4 langkah aditif & tahan-gagal (satu `error` tidak menghentikan lainnya). Manifest v1 deterministik: `JSON.stringify({schemaVersion:1, kind:"cli", sync:{enabled:false, ignore:[]}, managedFiles:{}})` — tanpa timestamp, sehingga re-run byte-identik. `.gitignore` yang sudah ada: pattern hilang disisipkan tepat di dalam blok zhi via `insertIndexForBlock` (scan baris: lanjut selama baris = header/pattern zhi/kosong; henti di baris user pertama) — baris user di luar blok tidak pernah dipindah/dihapus. `--save`/flag lain tak dikenal → USAGE 2. Exit 0 bila semua `ok`/`created`, 1 bila ada `error` (termasuk root tak terdeteksi → 4× `error`) |
| **Verifikasi** | `tsc --noEmit` + `npm run build` (postbuild-check) hijau. Fresh project (tanpa `.zhi.json`/`.gitignore`/`CHANGELOG_FIXES.md`): 3 `created` + 1 `ok`, exit 0; `.zhi.json` berisi persis §3.1, `CHANGELOG_FIXES.md` berisi anchor. Re-run: 4× `ok`, `diff` antar run = kosong (bukti idempoten). `.gitignore` user tanpa blok zhi (`node_modules/`, `# user note`, `*.tmp`) → blok disisipkan di atas, baris user utuh, 7 pattern ditambahkan. `.gitignore` dengan blok zhi yang sudah ada tanpa `.zhi.json` → hanya baris `.zhi.json` yang masuk, insert di akhir blok (bukan di tengah). `zhi init --print` → JSON `InitStep[]` 100% parseable. `zhi init --save` → exit 2 + pesan "Unknown option(s)". `zhi --print init` → exit 2 (flag tak dikenal global, konsisten pola doctor) |
| **Pelajaran** | (1) Bug pertama di `indexAfterBlock` v0: helper mengitung `patternCount` dari *missing* (bukan dari blok yang ada) sehingga insert jatuh ke posisi salah (`.zhi.json` masuk di baris 2, di atas pattern lama). Solusi: pindai baris per-baris, berhenti di baris user pertama — robust terhadap apa pun isi blok. (2) `gitignore-entries.ts` menambah `.zhi.json` ke daftar MANDATORY karena keputusan #11: barisnya harus ada di `.gitignore` (agar konsisten antar project), tapi `.zhi.json` sebagai *file* tidak di-ignore — ia di-commit. (3) Manifest v1 sengaja tanpa `name`/`template`/`lastSyncedAt`/isi `managedFiles` (bukan field `undefined`, memang tidak ada) agar deterministik; field-field itu terisi oleh `zhi sync` v2 |
| **Log Keyword** | `runInit`, `makeDefaultManifest`, `insertIndexForBlock`, `initManifest`, `initZhiDir`, `initGitignore`, `initChangelog`, `docs/id/commands/init.md`, `ZhiManifest`, `InitStep`, `.zhi.json` |
| **Deploy** | ✅ LIVE 2026-12-22 (commit lokal; push belum) |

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
