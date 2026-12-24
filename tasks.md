# zhi-cli — Hasil Audit (ponytail-audit)

Audit read-only seluruh repo, 2026-12-25. Asumsi beban: satu developer menjalankan CLI secara lokal di dalam sebuah project — konkurensi rendah, tanpa server.

## What this repo does

Workspace TypeScript ketat dengan dua entry point, `zhi-cli` dan `zhi-ai`, untuk memindai dan mengaudit file project, memeriksa konvensi, dan mencatat riwayat lokal. Ada juga alur `--fix` yang menulis ulang file source dan memakai OpenAI API untuk sebagian warning.

## Must fix

- [x] **1. `zhi-ai init` dan `zhi-ai test` gagal di setiap run** — [src/ai/index.ts](E:/zhi/zhi-cli/src/ai/index.ts:103), [src/ai/functions/commands/init.ts](E:/zhi/zhi-cli/src/ai/functions/commands/init.ts:322)
  - **What this is:** Dispatch CLI mengharapkan handler menerima satu argumen berupa array argumen mentah. Kedua handler AI justru menerima beberapa nilai skalar (`folder`, `print`, `json`, dst.).
  - **Problem:** Parser argumen yang diekspor tidak pernah dipanggil. `zhi-ai init` mengirim `[]` sebagai `folder`, lalu scan file crash dengan `TypeError: The "paths[0]" argument must be of type string`. Flag `--folder`, `--print`, `--json`, dan `--save` diabaikan semua.
  - **Fix:** Ubah kedua handler menjadi `argv: readonly string[]`, panggil `parseAiInitArgs` / `parseAiTestArgs` yang sudah ada, kembalikan `ExitCode.USAGE` untuk flag tak dikenal, lalu pakai nilai hasil parse.
  - **If we skip it:** Kedua perintah AI tidak bisa dipakai dari command line.

- [x] **2. `--version` mencetak help, dan `--version <command>` menjalankan command** — [src/cli/index.ts](E:/zhi/zhi-cli/src/cli/index.ts:38), [src/ai/index.ts](E:/zhi/zhi-cli/src/ai/index.ts:79)
  - **What this is:** Dispatcher mencari subcommand dari argumen pertama yang tidak diawali `-`. Flag yang muncul sebelum command dipisahkan lebih dulu.
  - **Problem:** `zhi-cli --version` dan `zhi-ai --version` sama-sama masuk cabang “tanpa subcommand” dan mencetak help global. Cabang `case "version"` tidak pernah tercapai untuk `--version`, dan `globalFlags.command === "version"` tidak pernah dicek.
  - **Fix:** Setelah `parseFlags(globalArgs)`, tangani `globalFlags.command === "version"` dan `"help"` sebelum `switch (subcommand)`. Lakukan hal yang sama di `zhi-ai`.
  - **If we skip it:** Pelaporan versi rusak, dan `zhi-cli --version log` akan menjalankan `log`, bukan menampilkan versi.

- [x] **3. `zhi-cli doctor --health` melaporkan 57 error/warning palsu setelah pemindahan folder** — [src/cli/functions/flags/health.ts](E:/zhi/zhi-cli/src/cli/functions/flags/health.ts:273)
  - **What this is:** Health check memverifikasi layout project dan pemetaan satu-ke-satu antara command, flag, dan file.
  - **Problem:** Pemeriksaan masih mencari `src/functions`, `src/constants`, dan `src/types`. Project sekarang memakai `src/cli/...` dan `src/ai/...`, sehingga `runHealthChecks` menghasilkan 87 check: 29 ok, 3 error (`layout-func`, `layout-const`, `layout-types` “missing entirely”), dan 54 warning file command/flag hilang. Path proposal juga salah (`docs/id/proposals/flags`, seharusnya `docs/id/cli/proposals/flags` dan `docs/id/ai/proposals/flags`), jadi `runFix` tidak membuat apa pun.
  - **Fix:** Loop `DOMAINS`, kunci context dengan `${domain}/${category}/${segment}`, lalu perbarui semua check dan `runFix` agar memakai path serta folder proposal per domain.
  - **If we skip it:** Perintah health memberi gambaran repo yang menyesatkan, dan `--fix` tidak bisa membuat placeholder flag.

- [x] **4. `zhi-cli ts-functions` mencetak hasil dua kali** — [src/cli/functions/commands/ts-functions.ts](E:/zhi/zhi-cli/src/cli/functions/commands/ts-functions.ts:765)
  - **What this is:** Handler menulis output audit sebelum pipeline `--fix` opsional, lalu menulis report lagi setelahnya.
  - **Problem:** `zhi-cli ts-functions --file src/cli/functions/commands/log.ts --json` menghasilkan dua dokumen JSON terpisah (sekitar 7,7 KB untuk satu file). Mode teks menduplikasi setiap finding dan summary. Dengan `--fix --json`, output berisi satu JSON audit lalu satu JSON fix, sehingga keseluruhannya bukan JSON valid.
  - **Fix:** Hapus blok output pertama dan cetak sekali di akhir. Pilih satu payload untuk `--fix` (`--json` cukup mengeluarkan `FixApplyReport`).
  - **If we skip it:** Script atau langkah CI yang mem-parse output akan menerima data ganda atau tidak valid.

- [x] **5. Flag global `--dry-run` dan `--force` diiklankan tapi diabaikan diam-diam** — [src/cli/functions/shared/parse-flags.ts](E:/zhi/zhi-cli/src/cli/functions/shared/parse-flags.ts:16), [src/cli/index.ts](E:/zhi/zhi-cli/src/cli/index.ts:9)
  - **What this is:** Parser top-level menerima dua switch global dan teks help entry point mendokumentasikannya. Tidak ada handler yang menerima atau memeriksanya.
  - **Problem:** `zhi-cli --dry-run init` tetap menjalankan `init` dan menulis file. `--force` hanya bekerja sebelum subcommand; kalau sesudahnya, misalnya `doctor --force`, ia menjadi opsi tak dikenal.
  - **Fix:** Hapus keduanya dari `GLOBAL_FLAGS` dan teks help sampai benar-benar diteruskan ke handler, atau teruskan nilai hasil parse ke handler dan hormati di command yang menulis.
  - **If we skip it:** Switch pengaman yang tidak melakukan apa-apa lebih buruk daripada tidak ada switch, karena user mengira tidak akan ada penulisan.

- [x] **6. Rentang baris function mulai satu baris terlalu lambat** — [src/cli/functions/shared/audit-rules.ts](E:/zhi/zhi-cli/src/cli/functions/shared/audit-rules.ts:225)
  - **What this is:** `findFunctionEnd` menelusuri baris untuk mencari kurung kurawal penutup function.
  - **Problem:** Loop-nya mulai dari `i = startLine` alih-alih `startLine - 1`. `startLine` berbasis 1, jadi baris deklarasi terlewat. Terverifikasi: dua function satu baris di baris 1–2 sama-sama berakhir di baris 3, dan function yang mulai di baris 3 berakhir di baris 4. Pemeriksaan per function jadi ikut memasukkan function berikutnya atau melewatkan baris penutup.
  - **Fix:** Ubah loop menjadi `for (let i = startLine - 1; i < lines.length; i++)` dan tambahkan assertion kecil dengan dua function satu baris yang berdampingan.
  - **If we skip it:** Finding bisa menunjuk baris yang salah atau menyalahkan function karena kode tetangganya.

- [x] **7. `--fix` bisa menimpa file source dengan output model tanpa cek dan menandai error sebagai applied** — [src/cli/functions/commands/ts-functions.ts](E:/zhi/zhi-cli/src/cli/functions/commands/ts-functions.ts:476)
  - **What this is:** `--fix` mengirim tiap file ke model OpenAI, lalu menulis teks yang dikembalikan ke file source.
  - **Problem:** Satu-satunya cek ukuran adalah “minimal 50% dari panjang asli”, jadi hasil rewrite yang salah tapi terlihat masuk akal langsung ditulis ke kode asli tanpa backup atau konfirmasi. Setelah itu, loop di [baris 546](E:/zhi/zhi-cli/src/cli/functions/commands/ts-functions.ts:546) mengubah semua edit `skipped` untuk file itu menjadi `applied`, termasuk edit berstatus `error` dengan catatan “manual review required”. Ini melanggar aturan terdokumentasi bahwa error tidak pernah di-apply otomatis.
  - **Fix:** Jangan pernah mengubah baris `error` menjadi applied; batasi pass LLM ke `warn`/`info`. Sebelum menulis, tampilkan diff dan minta konfirmasi, atau simpan backup. Validasi juga bahwa teks yang dikembalikan benar-benar TypeScript dan strukturnya kompatibel.
  - **If we skip it:** Satu respons model yang buruk bisa merusak kode yang berjalan, dan report akan mengklaim error sudah diperbaiki.

## Should fix

- [x] **8. Rule JSDoc menandai function yang terdokumentasi benar dan bisa meminjam komentar function sebelumnya** — [src/cli/functions/shared/audit-rules.ts](E:/zhi/zhi-cli/src/cli/functions/shared/audit-rules.ts:599)
  - **What this is:** Blok JSDoc adalah komentar `/** ... */` di atas function. Rule ini memeriksa bahwa function yang diekspor punya blok tersebut dengan `@param` dan `@returns` yang cocok.
  - **Problem:** Baris di-trim lalu dicek dengan `startsWith("@param")`, padahal baris JSDoc asli berbentuk `* @returns`. Terverifikasi: `add(a)` yang terdokumentasi benar tetap mendapat “missing @returns”. Pencarian ke atas juga terus berjalan sampai menemukan `*/` apa pun, sehingga komentar function sebelumnya bisa ditempelkan ke function berikutnya. `returnsVoid` hanya memeriksa baris deklarasi.
  - **Fix:** Cocokkan dengan pola seperti `/^\*?\s*@(param|returns)\b/`, hentikan pencarian ke atas di baris pertama yang bukan kosong dan bukan bagian komentar, lalu periksa seluruh signature untuk `: void`.
  - **If we skip it:** Rule menghasilkan warning palsu pada kode bersih, sehingga user terbiasa mengabaikan output-nya.

- [x] **9. Update `.gitignore` menyisipkan pattern di offset yang salah** — [src/cli/functions/commands/init.ts](E:/zhi/zhi-cli/src/cli/functions/commands/init.ts:227)
  - **What this is:** `insertIndexForBlock` mencari akhir blok zhi agar pattern yang hilang bisa disisipkan sebelum baris milik user.
  - **Problem:** Kode mengatur `offset = lineStart`, lalu loop atas semua baris dari index 0 dan menambahkan panjang barisnya lagi. Header sebelum blok dan semua baris sebelumnya terhitung dua kali. Reproduksi dengan file 5 baris: function mengembalikan index 19 alih-alih akhir blok yang sebenarnya, sehingga bisa membelah baris user.
  - **Fix:** Hitung titik sisip dengan hanya menelusuri baris setelah header, simpan index awal tiap baris, atau langsung sisipkan setelah pattern terakhir yang cocok di blok.
  - **If we skip it:** Menjalankan `init` pada `.gitignore` yang sudah ada bisa merusak baris yang tidak terkait.

- [x] **10. `create-command` meninggalkan file parsial saat gagal** — [src/cli/functions/commands/create-command.ts](E:/zhi/zhi-cli/src/cli/functions/commands/create-command.ts:505)
  - **What this is:** Command menulis tiga file placeholder dalam loop dan berhenti di file pertama yang sudah ada.
  - **Problem:** File yang sudah sempat ditulis tetap tertinggal di disk walaupun command keluar dengan status gagal dan update registry dilewati. Contoh: file constants sudah ada tapi file functions belum — satu file baru dibuat dan dibiarkan yatim.
  - **Fix:** Cek keberadaan semua path target sebelum menulis apa pun. Mulai loop tulis hanya kalau semua path bebas.
  - **If we skip it:** Scaffold yang gagal mengotori source tree dan bisa membingungkan run berikutnya.

- [x] **11. `zhi-cli log` mencatat command line yang kacau** — [src/cli/index.ts](E:/zhi/zhi-cli/src/cli/index.ts:97)
  - **What this is:** Setelah command selesai, entry point mencatat command dan argumennya ke `.zhi/log.json`.
  - **Problem:** `args: [...rest, ...trailingFlags]` menaruh semua argumen non-flag lebih dulu dan semua flag di belakang. `zhi-cli ts-functions --file src/x.ts` tersimpan sebagai `["src/x.ts", "--file"]`, merusak pasangan flag/value. Panggilan yang hanya berisi flag menyimpan command kosong.
  - **Fix:** Pakai lagi `subcommandIndex` yang sudah dihitung dan simpan `rawArgs.slice(subcommandIndex + 1)` dalam urutan asli.
  - **If we skip it:** Riwayat command sulit di-replay atau diperiksa, dan nilai flag terlihat menempel ke flag yang salah.

- [x] **12. Tidak ada test sama sekali, dan `npm test` selalu lulus** — [package.json](E:/zhi/zhi-cli/package.json:32)
  - **What this is:** Script test mencetak “no tests yet” lalu keluar 0. Repo bergantung pada regex, aturan path, parser flag, dan penulisan ulang file.
  - **Problem:** Bug di `extractFunctions`, `parseFlags`, `insertIndexForBlock`, atau rule audit bisa lolos tanpa pemeriksaan. Error pada finding 6 dan 8 adalah jenis masalah yang bisa ditangkap satu assertion.
  - **Fix:** Tambahkan satu file kecil memakai `node:test` dan `node:assert` bawaan Node yang mencakup helper murni: rentang function, pencocokan JSDoc, parsing flag, dan penyisipan `.gitignore`. Tidak perlu dependency baru.
  - **If we skip it:** Setiap perubahan parser atau rewriter di masa depan hanya diverifikasi lewat run manual.

- [x] **13. `zhi-ai init` membuat `.env` tanpa memastikan Git mengabaikannya** — [src/ai/functions/commands/init.ts](E:/zhi/zhi-cli/src/ai/functions/commands/init.ts:195)
  - **What this is:** `verifyAiConfig` membuat `.env` berisi `AI_API_KEY=` kosong saat file belum ada.
  - **Problem:** Hanya `zhi-cli init` yang menambahkan `.env` ke `.gitignore`. User yang menjalankan `zhi-ai init`, mengisi key, lalu menjalankan `git add .` bisa meng-commit secret.
  - **Fix:** Pakai lagi update blok gitignore yang sudah ada di `init`, atau minimal cetak peringatan jelas saat `.env` dibuat dan belum di-ignore.
  - **If we skip it:** User bisa tanpa sengaja mem-push API key mereka.

- [x] **14. Import package menjalankan CLI** — [package.json](E:/zhi/zhi-cli/package.json:17), [src/cli/index.ts](E:/zhi/zhi-cli/src/cli/index.ts:86)
  - **What this is:** `main`, `exports`, dan `types` package semuanya menunjuk ke `dist/cli/index.js`, yang menjalankan `main()` di top level.
  - **Problem:** `import "@zhisystem/zhi"` apa pun akan mengeksekusi CLI dan bisa keluar dari proses. Field `types` menunjuk file JavaScript, bukan deklarasi `.d.ts`. `files` juga mendaftar `README.md` dan `LICENSE`, padahal keduanya tidak ada.
  - **Fix:** Lindungi entry point dengan cek `import.meta.url` agar `main()` hanya jalan saat dipanggil langsung, arahkan `types` ke file deklarasi hasil generate, lalu tambahkan file yang hilang atau hapus dari `files`.
  - **If we skip it:** Package tidak bisa dipakai sebagai library, dan package yang dipublikasikan membawa metadata yang salah.

- [x] **15. Rule audit masih mengasumsikan layout `src/functions` lama** — [src/cli/functions/shared/audit-rules.ts](E:/zhi/zhi-cli/src/cli/functions/shared/audit-rules.ts:471)
  - **What this is:** Rule penamaan mewajibkan prefix berdasarkan folder, dan pengecualian handler berupa daftar hardcode delapan nama command.
  - **Problem:** `requiredPrefix` mencocokkan `src/functions/...` dan `src/cli.ts`, jadi tidak mengatur `src/cli/functions/...` dengan benar. `KNOWN_HANDLERS` sudah basi dan menduplikasi `COMMAND_BASE_NAMES`. `ts-functions` punya path lama yang sama di `renameSuggestion`, sehingga saran rename menunjuk file yang sudah tidak ada.
  - **Fix:** Perbarui pola path ke `src/<domain>/functions/...`, ambil nama handler dari `COMMAND_BASE_NAMES`, dan perbarui `renameSuggestion` dalam perubahan yang sama.
  - **If we skip it:** Audit melaporkan masalah penamaan secara tidak konsisten dan menyarankan perpindahan file yang rusak.

## Nice to have

- [x] **16. Sebagian scanner membaca seluruh tree dua atau tiga kali** — [src/cli/functions/commands/ts-scan.ts](E:/zhi/zhi-cli/src/cli/functions/commands/ts-scan.ts:711), [src/ai/functions/commands/init.ts](E:/zhi/zhi-cli/src/ai/functions/commands/init.ts:124)
  - **What this is:** `ts-scan` memanggil `scanFiles` sekali dengan limit dan sekali lagi tanpa limit hanya untuk menghitung total. `zhi-ai test` dan `zhi-ai init` juga memanggil `scanFiles` / `auditFile` beberapa kali untuk data yang tumpang tindih.
  - **Problem:** Di repo besar, tiap panggilan membaca dan memfilter seluruh tree lagi. Ini pemborosan kerja, bukan bug kebenaran.
  - **Fix:** Buat `scanFiles` mengembalikan total count bersama list yang sudah dipotong agar `ts-scan` cukup scan sekali. Di command AI, pakai lagi hasil scan pertama alih-alih scan ulang.
  - **If we skip it:** Run lebih lambat di project besar dan lebih banyak kerja berulang dari yang perlu.

- [x] **17. `--folder ""` diam-diam kembali ke `src`** — [src/cli/functions/shared/resolvers.ts](E:/zhi/zhi-cli/src/cli/functions/shared/resolvers.ts)
  - **What this is:** Resolver flag bersama menganggap string kosong sebagai “tidak diberikan” dan memakai nilai default.
  - **Problem:** User atau script yang mengirim `--folder ""` mengharapkan error, dan komentar `ts-scan` menyebut kosong adalah usage error. Kenyataannya ia memindai `src`, yang bisa menyentuh jauh lebih banyak file dari yang dimaksud.
  - **Fix:** Tolak nilai kosong eksplisit dengan `ExitCode.USAGE` di resolver, atau perbarui komentar dan dokumentasi bahwa kosong berarti default.
  - **If we skip it:** Typo di script diam-diam memperlebar cakupan scan.

- [x] **18. Ekspor mati, helper duplikat, dan satu dependency tak terpakai** — [package.json](E:/zhi/zhi-cli/package.json:42), [src/cli/functions/shared/audit-rules.ts](E:/zhi/zhi-cli/src/cli/functions/shared/audit-rules.ts:471)
  - **What this is:** `zod` dideklarasikan tapi tidak pernah di-import. `parseScanFileArgs`, `parseAuditFunctionsArgs`, dan `parseInitArgs` diekspor tapi tidak dipanggil di mana pun. `init.ts` mendefinisikan ulang salinan lokal `ALL_GITIGNORE_PATTERNS`. `resolveAiHandler` mengulang sebagian besar `resolveHandler`.
  - **Problem:** Pembaca harus memutuskan apakah kode tak terpakai itu untuk masa depan, dan daftar duplikat bisa saling menyimpang. Ada juga komentar basi `src/cli/commands/*` di dokumentasi.
  - **Fix:** Hapus `zod` dari dependencies, hapus parser tak terpakai, import konstanta gitignore bersama, dan buat `zhi-ai` memakai resolver yang sama.
  - **If we skip it:** Codebase tetap lebih besar dan salinan berulang bisa menyimpang seiring waktu.

- [x] **19. Dua symbol extractor berbeda pendapat soal arrow dan default export** — [src/cli/functions/commands/ts-scan.ts](E:/zhi/zhi-cli/src/cli/functions/commands/ts-scan.ts:278)
  - **What this is:** `ts-scan` dan `ts-functions` masing-masing memakai regex sendiri untuk menemukan kode mirip function.
  - **Problem:** `ts-scan` melewatkan arrow satu parameter seperti `const f = x => ...` dan `export default function`, sementara `audit-rules` mencocokkan bentuk arrow. `ts-scan` jadi melaporkan lebih sedikit symbol daripada yang dipahami audit.
  - **Fix:** Ekstrak satu pencari symbol bersama dan pakai di kedua tempat, atau selaraskan pola arrow dan default-export.
  - **If we skip it:** Inventaris scan dan report audit bisa mencantumkan function yang berbeda untuk file yang sama.

## Verdict

Fix 1–4 dulu, karena dua command rusak, `doctor --health` memberi alarm palsu, dan output `ts-functions` tidak valid untuk script. Setelah itu perbaiki keamanan `--fix` serta bug rentang baris/JSDoc sebelum mengandalkan audit untuk edit.

**Lean:** -1 dependency (`zod`); sekitar -70 baris dari parser tak terpakai dan helper duplikat.

## Not checked

Tidak menjalankan command yang menulis (`init`, `create-command`, `create-flag`, `--fix`), jadi finding 7, 9, 10, dan 13 berdasarkan pembacaan kode plus reproduksi kecil JavaScript untuk perhitungan penyisipan. Tidak membaca seluruh set proposal `docs/id/**`, tidak menguji `npm pack`/publish, dan tidak memeriksa riwayat git. Tidak ada test suite untuk dijalankan. Typecheck lulus, dan diagnostik dijalankan terhadap `dist/`.

Sesi ponytail: Semua edit source dan command tulis dilewati; risiko utamanya adalah finding 1–7 ditinjau dari kode dan sebagian direproduksi, sedangkan perilaku jalur tulis belum dieksekusi end to end.
















