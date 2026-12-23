# `zhi-ai` — pemisahan domain AI dari `zhi-cli`
Status: BERJALAN · Service: docs/id/ai + src/cli/*ai* · Diperbarui: 2026-12-24

## Sedang dikerjakan
- `zhi-ai` dipisahkan dari `zhi-cli ai` — bentuk CLI target:
  `zhi-ai <init|test> [flags]` (1 argumen posisi, **tanpa subcommand nested**).
- Proposal lama `docs/id/cli/proposals/commands/ai.md` **dihapus** dan
  dipecah menjadi 2 file di domain baru:
  - `docs/id/ai/proposals/commands/init.md` — operasi `zhi-ai init` (setup)
  - `docs/id/ai/proposals/commands/test.md` — operasi `zhi-ai test` (validasi + LLM echo)
- Semua referensi silang di source & docs sudah diupdate (JSDoc →
  `docs/id/ai/proposals/commands/{init,test}.md`).
- `AiSubcommand` type di `src/cli/types/commands/ai.ts` sudah di-rename
  menjadi `AiAction` (semantics: action, bukan subcommand nested).
- Handler `ai.ts` tetap di-dispatch oleh `zhi-cli ai setup` / `zhi-cli ai test`
  selama transisi — **belum** dipindahkan ke package `zhi-ai` terpisah.

## Status terakhir
- File baru dibuat: `docs/id/ai/proposals/commands/{init,test}.md`
- File lama dihapus: `docs/id/cli/proposals/commands/ai.md`
- Typecheck + build: clean
- Belum di-commit (perlu commit terpisah atau gabung dengan rename domain)

## Keputusan penting
- Domain `zhi-ai` = CLI terpisah (`@zhisystem/zhi-ai`), **bukan** subcommand `zhi-cli`.
- 1 argumen posisi (`init` | `test`), bukan flag — sesuai keputusan user 2026-12-24.
- §5 tabel fix per aturan → `test.md` (knowledge untuk v2 `summarize`).
- §7 integrasi vcs + §11 config → `init.md` (bagian setup).
- `CHANGELOG_FIXES.md` tidak diupdate (riwayat historis, bukan dokumen hidup).
- Source code (`src/cli/*ai*`) tetap di `zhi-cli` selama transisi;
  konstanta `ai.ts` JSDoc sudah mencatat rencana pemindahan ke `src-zhi-ai/`.

## Langkah berikutnya
- [ ] Buat package `@zhisystem/zhi-ai` terpisah (repo baru atau subfolder
      `zhi-ai/` di monorepo) — move handler, types, constants ke sana.
- [ ] Update `zhi-cli` dispatcher: hapus case `"ai"` dari `cli/index.ts`
      setelah `zhi-ai` berdiri.
- [ ] Update `AGENTS.md` — tambah section domain `zhi-ai`.
- [ ] Update `CONTEXT.md` — tambah `docs/id/ai/` ke tabel layout.
- [ ] Commit (opsi A: commit terpisah khusus docs; opsi B: gabung dengan
      perubahan source saat package `zhi-ai` dibuat).

## Jangan lakukan (jebakan yang sudah ditemukan)
- Jangan edit `CHANGELOG_FIXES.md` — riwayat historis, tidak ditulis ulang.
- Jangan ubah `AiAction` → nama lain tanpa update semua use-site di
  `src/cli/functions/commands/ai.ts` (grep `AiAction` sebelum rename).
- `docs/id/ai/proposals/commands/` masih berisi proposal — **belum ada
  implementasi**. Jangan implementasi `zhi-ai init`/`test` sebelum
  package terpisah ada.
- Jangan hapus handler `ai.ts` dari `zhi-cli` selama `zhi-ai` belum
  berdiri — dispatch `zhi-cli ai setup/test` masih dipakai di CI/transisi.
