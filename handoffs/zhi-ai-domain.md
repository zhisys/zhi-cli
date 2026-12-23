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
- Type `AiAction` di `src/cli/types/commands/ai.ts` (nilai `"init" | "test"`)
  = action posisi, bukan subcommand nested.

## Status terakhir (terbukti, 2026-12-24)
- **Folder `src/ai/` dibuat** dengan pola `src/cli/*`:
  - `src/ai/functions/commands/{init,test}.ts` — `handleAiInit`,
    `handleAiTest` + parser `parseAi*Args` (via `resolverFlags` dari `src/cli`).
  - `src/ai/constants/commands/{init,test}.ts` — konstanta
    (`AI_DEFAULT_FOLDER`, `AI_API_KEY_ENV`, `AI_ENVELOPE_VERSION` di `init.ts`;
    `AI_LLM_ECHO_*`, `AI_TEST_CHECK_NAMES` di `test.ts`).
  - `src/ai/types/commands/{init,test}.ts` — tipe
    (`AiSetupStep`, `AiSetupResult`, `AiContextPayload`, `AiState` di `init.ts`;
    re-ekspor tipe test di `test.ts`).
- **Modul `src/ai/*` mengimpor dari `src/cli/*`**, tidak menduplikasi:
  `ExitCode` (constants/shared), `resolverFlags` (functions/shared),
  `findProjectRoot`/`ensureZhiDir` (functions/shared/ensure-zhi-dir),
  `saveTextFile`/`saveJsonFile` (functions/flags), `scanFiles`/`extractSymbols`
  (functions/commands/ts-scan), `auditFile` (functions/shared/audit-rules),
  `runHealthChecks` (functions/commands/health), `DEFAULT_SCAN_EXTS`
  (constants/commands/ts-scan), `ZhiManifest` (types/shared/manifest).
- `zhi-ai` handler diuji langsung via `dist/ai/...`: `handleAiTest` →
  6 check `ok`, exit 0; `handleAiInit` → 4 step `ok`, exit 0.
- `zhi-cli` dispatch `ai` (transisi) TIDAK diubah — `zhi-cli ai test`
  tetap jalan (exit 0, 6 passed). `src/cli/*ai*` dipertahankan selama transisi.
- `health.ts`: folder domain `ai` terdaftar di `DOMAIN_FOLDERS` (baris 55-66)
  → `zhi health` `layout-no-unknown` kini `[ok]` (bukan `error: ai`).
- `AGENTS.md` + `CONTEXT.md` diupdate dengan section domain `zhi-ai`.
- `docs/id/cli/proposals/commands/health.md` §3.1 `layout-no-unknown` di-sync.
- Typecheck + build + postbuild-check: clean.

## Keputusan penting
- Domain `zhi-ai` = CLI terpisah (`@zhisystem/zhi-ai`), **bukan** subcommand `zhi-cli`.
- 1 argumen posisi (`init` | `test`), bukan flag — sesuai keputusan user 2026-12-24.
- `src/ai/*` mengimpor modul `src/cli/*` yang sudah ada, **bukan** menduplikasi
  (aturan user: "jangan tulis {functions,constants,types} yang tersedia di
  `src/cli/*` — import saja").
- §5 tabel fix per aturan → `test.md` (knowledge untuk v2 `summarize`).
- §7 integrasi vcs + §11 config → `init.md` (bagian setup).
- `CHANGELOG_FIXES.md` tidak diupdate (riwayat historis, bukan dokumen hidup).

## Langkah berikutnya
- [ ] Update `zhi-cli` dispatcher: hapus case `"ai"` dari `COMMAND_BASE_NAMES`
      + `COMMAND_HANDLER_EXPORTS` + `MODULES` di `src/cli/constants/shared/`
      **setelah** package `zhi-ai` berdiri (bukan sekarang — dispatch transisi
      masih dipakai di CI).
- [ ] (Opsional) Buat entrypoint `src/ai/index.ts` + bin `zhi-ai` di
      `package.json` — dispatch `init`/`test` ke `handleAiInit`/`handleAiTest`.
- [ ] Commit perubahan ini (folder `src/ai/`, `health.ts`, `AGENTS.md`,
      `CONTEXT.md`, `docs/.../health.md`).

## Jangan lakukan (jebakan yang sudah ditemukan)
- Jangan edit `CHANGELOG_FIXES.md` — riwayat historis, tidak ditulis ulang.
- Jangan hapus handler `ai.ts` dari `zhi-cli` selama `zhi-ai` belum berdiri
  sebagai package terpisah — dispatch `zhi-cli ai init/test` masih dipakai.
- `src/ai/types/commands/test.ts` hanya re-ekspor tipe dari `./init.js` —
  jangan definisikan ulang `AiTestCheck`/`AiTestResult` di sana (single
  source of truth = `init.ts`).
- `zhi health` `layout-no-unknown` membaca `DOMAIN_FOLDERS` di `health.ts` —
  folder domain baru WAJIB masuk daftar itu, bukan disuppress dengan cara lain.
