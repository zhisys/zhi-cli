# `zhi-ai` — pemisahan domain AI dari `zhi-cli`
Status: BERJALAN · Service: docs/id/ai + src/ai/* + src/cli/* · Diperbarui: 2026-12-24

## Sedang dikerjakan
- Domain `zhi-ai` kini punya struktur source `src/ai/` mengikuti pola
  `src/cli/*` — **bukan** subcommand `zhi-cli`. Bentuk CLI target:
  `zhi-ai <init|test> [flags]` (1 argumen posisi, tanpa subcommand nested).
- Proposal lama `docs/id/cli/proposals/commands/ai.md` **dihapus** dan
  dipecah menjadi 2 file di domain baru:
  - `docs/id/ai/proposals/commands/init.md` — operasi `zhi-ai init` (setup)
  - `docs/id/ai/proposals/commands/test.md` — operasi `zhi-ai test` (validasi + LLM echo)
- Semua referensi silang di source & docs sudah diupdate
  (JSDoc → `docs/id/ai/proposals/commands/{init,test}.md`).
- Type `AiAction` (`"init" | "test"`) kini di `src/ai/types/commands/init.ts`
  (action posisi, bukan subcommand nested).

## Status terakhir (terbukti, 2026-12-24)
- **Help flag modul (Fix #49, 2026-12-24)**: `src/ai/functions/flags/help.ts`
  (`handleAiHelpCommand` / `handleAiHelpFlag`) mendelegasikan format ke
  master `src/cli/functions/shared/help.ts` (`generateCommandHelp` /
  `generateFlagHelp` + `AI_HELP_OPTIONS` di
  `src/ai/constants/flags/help.ts`). `zhi-ai <action> --help|-h` sekarang
  mencetak bantuan dan **skip aksi** (handler tidak dipanggil), exit 0.
  Sebelumnya `zhi-ai init --help` memanggil `handleAiInit` dengan argumen
  salah. Verifikasi: `--help`/`help init`/`init --help`/`test --help` ok,
  `.zhi/ai.json` + `.output/ai-context.json` tidak berubah (mtime sama),
  `bogus --help` → exit 2 USAGE.
- **Folder `src/ai/` dibuat** dengan pola `src/cli/*`:
  - `functions/commands/{init,test}.ts` — `handleAiInit`, `handleAiTest` + parser
    `parseAi*Args` (via `resolverFlags` dari `src/cli`).
  - `constants/commands/{init,test}.ts` — konstanta
    (`AI_DEFAULT_FOLDER`, `AI_API_KEY_ENV`, `AI_ENVELOPE_VERSION` di `init.ts`;
    `AI_LLM_ECHO_*`, `AI_TEST_CHECK_NAMES` di `test.ts`).
  - `types/commands/{init,test}.ts` — tipe
    (`AiSetupStep`, `AiSetupResult`, `AiContextPayload`, `AiState` di `init.ts`;
    re-ekspor tipe test di `test.ts`).
- **Modul `src/ai/*` mengimpor dari `src/cli/*`**, tidak menduplikasi:
  `ExitCode`, `resolverFlags`, `findProjectRoot`/`ensureZhiDir`,
  `saveTextFile`/`saveJsonFile`, `scanFiles`/`extractSymbols`,
  `runHealthChecks`, `auditFile`, `DEFAULT_SCAN_EXTS`, `ZhiManifest`.
- `zhi-ai` handler diuji langsung via `dist/ai/...`:
  - `handleAiTest` → 6 check `ok` (llm-echo ok, deepseek-v4-flash), `PASS: 6 passed`, exit 0.
  - `handleAiInit` → 4 step `ok`, exit 0, `.zhi/ai.json` + `.output/ai-context.json` ditulis.
- **Matrix `ai` disamakan dengan `cli`** (2026-12-24, belum commit):
  - `src/ai/constants/shared/command-flag-matrix.ts` dibuat —
    `AI_COMMAND_FLAG_MATRIX` berbentuk `Record<AiCommandBaseName,
    Omit<CommandFlagCombination, "command">>` (tipe diimport dari
    `src/cli/constants/shared/commands.ts`); `src/ai/index.ts` help
    mengikuti bentuk record; `src/ai/constants/shared/flags.ts` pakai
    tipe `ImplementedFlag`/`ValueFlag` dari `src/cli`.
  - `create-command` kini meng-update matrix via `updateMatrixRecord`
    untuk KEDUA domain (`src/{cli,ai}/constants/shared/command-flag-matrix.ts`);
    template placeholder (`commandFnPlaceholder`/`flagFnPlaceholder`/
    `placeholder`) + doc memakai `domain` (path `src/${domain}/...`,
    import `ExitCode` relatif benar untuk `ai`).
- **Task 1–3 selesai** (commit `64000b4`, 2026-12-24):
  - `src/ai/constants/shared/{commands,flags,modules}.ts` dibuat —
    `AI_COMMAND_BASE_NAMES`, `AI_COMMAND_FLAG_MATRIX`,
    `AI_COMMAND_HANDLER_EXPORTS`, `AI_MODULES`,
    `AI_IMPLEMENTED_FLAGS`/`AI_VALUE_FLAGS` (subset domain-scoped;
    tipe `FlagBaseName` diimport dari `src/cli/*`, tidak diduplikasi).
  - `create-{command,flag}` registry update kini menerima param
    `domain` (`flagsRegistryRelPath` / `commandsRegistryRelPath`) —
    seam untuk partisi registry per domain (domain.md §2 #7), belum
    terpartisi.
  - `src/ai/index.ts` di-rewrite: dispatch data-driven via
    `AI_COMMAND_FLAG_MATRIX` + `AI_MODULES` + `AI_COMMAND_HANDLER_EXPORTS`
    (mirror `src/cli/index.ts`), tanpa `case` per action; help output
    digerakkan oleh matrix. Verifikasi: `zhi-ai` / `help` / `help init` /
    `bogus` (exit 2) / `test` (6 passed) semua benar.
- **`src/cli/*ai*` DIHAPUS** (2026-12-24): `src/cli/{functions,constants,types}/commands/ai.ts`
  dihapus — domain kini sepenuhnya di `src/ai/*`. `zhi-cli ai` tak lagi bisa
  di-dispatch (`Unknown command: "ai"`).
- `ts-functions.ts`: import `AI_API_KEY_ENV` kini dari
  `../../../ai/constants/commands/init.js` (bukan dari `src/cli/constants/commands/ai.js` yang sudah dihapus).
- `commands.ts`: `"ai"` dihapus dari `COMMAND_BASE_NAMES`, `COMMAND_HANDLER_EXPORTS`,
  dan command matrix — `zhi health` tak lagi mem-warn `cmd-missing-*` untuk `ai`.
- `modules.ts`: `aiModule` dihapus.
- `health.ts`: `DOMAIN_FOLDERS = ["ai"]` → `DOMAINS = ["cli", "ai"]` (Fix #42) →
  `zhi health` `layout-no-unknown` `[ok]`.
- `AGENTS.md` + `CONTEXT.md` + `docs/id/cli/proposals/commands/health.md` diupdate.
- `docs/id/ai/proposals/commands/{init,test}.md` status di-update:
  `PROPOSAL` → `TERIMPLEMENTASI` (dengan path implementasi `src/ai/*`).
- `src/ai/index.ts` (entrypoint `zhi-ai`, Fix #42):
  - shebang `#!/usr/bin/env node`, dispatch `init`/`test` ke
    `handleAiInit`/`handleAiTest`.
  - `package.json`: `bin.zhi-ai = "./dist/ai/index.js"` ditambahkan.
  - `scripts/postbuild-check.mjs`: `ENTRIES` loop validasi shebang +
    non-empty untuk `dist/cli/index.js` **dan** `dist/ai/index.js`.
- Smoke test `node dist/ai/index.js`:
  - tanpa arg → help, exit 0
  - `test` → `PASS: 6 passed, 0 failed, 0 skipped`, exit 0
  - `init` → 4 step `ok`, exit 0
  - `bogus` → exit 2 USAGE
- Typecheck + build + postbuild-check (kedua domain): clean.

## Keputusan penting
- Domain `zhi-ai` = CLI terpisah (`@zhisystem/zhi-ai`), **bukan** subcommand `zhi-cli`.
- 1 argumen posisi (`init` | `test`), bukan flag — sesuai keputusan user 2026-12-24.
- `src/ai/*` mengimpor modul `src/cli/*` yang sudah ada, **bukan** menduplikasi
  (aturan user: "jangan tulis {functions,constants,types} yang tersedia di
  `src/cli/*` — import saja").
- `src/cli/*ai*` dihapus total (2026-12-24) — tidak ada lagi dispatch transisi
  `zhi-cli ai`; domain `zhi-ai` sepenuhnya hidup di `src/ai/*`.
- §5 tabel fix per aturan → `test.md` (knowledge untuk v2 `summarize`).
- §7 integrasi vcs + §11 config → `init.md` (bagian setup).
- `CHANGELOG_FIXES.md` tidak diupdate (riwayat historis, bukan dokumen hidup).

## Langkah berikutnya
- [ ] ~~Update `zhi-cli` dispatcher: hapus case `"ai"` dari
      `COMMAND_BASE_NAMES` + `COMMAND_HANDLER_EXPORTS` + `MODULES`~~
      **sudah dikerjakan** (2026-12-24, Fix #41).
- [ ] ~~Buat entrypoint `src/ai/index.ts` + bin `zhi-ai` di
      `package.json`~~ **sudah dikerjakan** (2026-12-24, Fix #42).
- [x] ~~Task 1–3: `src/ai/constants/shared/*` + data-driven dispatch +
      create-{command,flag} domain-aware registry seam~~
      **sudah dikerjakan** (commit `64000b4`, 2026-12-24).
- [x] ~~Partisi registry per domain: `create-{command,flag}` kini
      me-update `src/{domain}/constants/shared/{commands,flags}.ts`
      sesuai `--domain`~~ **sudah dikerjakan** (commit `207143a`,
      2026-12-24).
- [ ] (opional, bila domain baru ditambahkan) extend
  `commandsRegistryRelPath`/`flagsRegistryRelPath` +
  `commandBaseNamesArray`/`flagsArrayName` dengan case domain baru —
  saat ini hanya `cli` & `ai` dikenal; domain tak dikenal →
  registry update di-skip (scaffold placeholder tetap dibuat).
- [ ] ~~Commit perubahan inti (hapus `src/cli/*ai*`, update `ts-functions.ts`,
      `commands.ts`, `modules.ts`, `docs/ai/.../{init,test}.md`, handoff)~~
      **sudah dikerjakan** (commit `64000b4`, 2026-12-24).

## Jangan lakukan (jebakan yang sudah ditemukan)
- Jangan edit `CHANGELOG_FIXES.md` — riwayat historis, tidak ditulis ulang.
- `src/ai/types/commands/test.ts` hanya re-ekspor tipe dari `./init.js` —
  jangan definisikan ulang `AiTestCheck`/`AiTestResult` di sana (single
  source of truth = `init.ts`).
- `zhi health` `layout-no-unknown` membaca `DOMAINS` di `health.ts` —
  folder domain baru WAJIB masuk daftar itu, bukan disuppress dengan cara lain.
- `ts-functions.ts` mengimpor `AI_API_KEY_ENV` dari
  `src/ai/constants/commands/init.js` — jangan kembalikan ke
  `src/cli/constants/commands/ai.js` (sudah dihapus).
