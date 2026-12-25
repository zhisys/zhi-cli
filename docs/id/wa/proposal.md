# Proposal: domain `wa` — `zhi-wa` (WhatsApp via Baileys)

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-25.
> Referensi library: [Baileys](https://baileys.wiki/) ·
> [indeks llms.txt](https://baileys.wiki/llms.txt).
> Terkait: `docs/id/wa/proposals/commands/init.md`,
> pola domain `zhi-ai` (`docs/id/ai/proposals/commands/init.md`).

## 1. Konteks & Masalah

Repo ini belum punya domain untuk integrasi WhatsApp. `baileys` — library
TypeScript WhatsApp Web API (tidak resmi, bukan afiliasi WhatsApp) —
menyediakan `makeWASocket`, auth state, event `messages.upsert`, dan
`sendMessage`. Domain `wa` membungkus setup & operasi WA sebagai CLI
terpisah `zhi-wa`, mengikuti pola `zhi-ai` (bukan subcommand `zhi-cli wa`).

Scaffold `src/wa/` sudah dibuat oleh `zhi-cli create-domain` (masih
placeholder) dan `DOMAINS` di `src/cli/constants/shared/domains.ts` sudah
memuat `"wa"`.

## 2. Ringkasan

- Binary: `zhi-wa` → `./dist/wa/index.js` (`package.json` `bin`).
- Bentuk: `zhi-wa <init> [flags]` — 1 argumen posisi, tanpa subcommand nested.
- Library: `baileys` (v7.x, ESM-only; import `baileys` — alias
  `@whiskeysockets/baileys` tidak dipakai).
- v1 hanya `init` (deterministik, offline, tanpa koneksi WhatsApp).
  Pairing & pengiriman pesan ada di v2.

## 3. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Domain ini apa? | CLI terpisah `zhi-wa` (`@zhisystem/zhi-wa`), mirror `zhi-ai`; bukan `zhi-cli wa`. |
| 2 | Package? | `baileys` (npm), docs https://baileys.wiki/ + llms.txt. Tidak menginstal peer dependency opsional (`jimp`/`sharp`/`better-sqlite3`/`link-preview-js`). |
| 3 | Node version? | Repo sudah mensyaratkan Node >= 22; Baileys butuh >= 20. Tidak ada guard baru. |
| 4 | Auth/session disimpan di mana? | `.zhi/wa/` (di bawah `.zhi/` yang wajib gitignored). SQLite: `.zhi/wa/session.db` (`useSqliteAuthState`, default; `node:sqlite` bawaan Node 22.13+); multi-file: `.zhi/wa/auth/` (`useMultiFileAuthState`, khusus dev). |
| 5 | Config mana yang committed? | `.zhi.json` blok `wa` (non-rahasia): `{ stateDir, store }`. Kredensial/auth state TIDAK pernah masuk `.zhi.json`. |
| 6 | Apakah `init` connect ke WhatsApp? | **Tidak** — deterministik & offline: cek dependency, tulis blok config, siapkan folder state, tulis `.zhi/wa.json`. Pairing (QR/pairing code) adalah command terpisah di v2. |
| 7 | Dependensi dipasang otomatis? | **Tidak** — bila `baileys` belum terpasang, step `verify-baileys` gagal dengan instruksi `npm install baileys` (exit 1). |
| 8 | Flag? | `--print`, `--json`, `--save` (semua sudah ada di `IMPLEMENTED_FLAGS`; tanpa flag baru di v1). |
| 9 | Entry point & help? | `src/wa/index.ts` mirror `src/ai/index.ts`; help dari `WA_COMMAND_FLAG_MATRIX` via master `src/cli/functions/shared/help.ts`. |
| 10 | Impor lintas domain? | `src/wa/*` mengimpor `ExitCode`, `resolverFlags`, `findProjectRoot`/`ensureZhiDir`, `saveTextFile`/`saveJsonFile`, `initGitignore`, help master dari `src/cli/*` — tidak diduplikasi. |
| 11 | Log? | Ya — `src/wa/index.ts` memanggil `appendLog` best-effort seperti `src/cli/index.ts` (gagal log tidak mengubah exit code). |
| 12 | Build guard? | Tambah `dist/wa/index.js` ke `ENTRIES` di `scripts/postbuild-check.mjs`. |
| 13 | Batasan etika? | Baileys tidak resmi & tidak berafiliasi WhatsApp; tidak untuk bulk/spam. Satu socket aktif per nomor (`autoConnect: false`). |

## 4. Struktur & Dampak

| Path | Aksi |
|---|---|
| `src/wa/index.ts` | Baru — entry point `zhi-wa` (shebang, dispatch data-driven, help gate, `appendLog`). |
| `src/wa/constants/shared/{commands,flags,command-flag-matrix,command-handler-exports,modules}.ts` | Isi placeholder saat ini (`export {}`) → diisi untuk `init`. |
| `src/wa/constants/commands/init.ts`, `src/wa/types/commands/init.ts`, `src/wa/functions/commands/init.ts` | Isi konstanta `WA_*`, tipe `WaSetupResult`/`WaState`, handler `initHandle`. |
| `src/wa/{constants,functions,types}/flags/help.ts` | Baru — mirror `src/ai/*/flags/help.ts` (`WA_HELP_OPTIONS`). |
| `src/cli/types/shared/manifest.ts` | Tambah `WaConfig` + field opsional `wa?: WaConfig` di `ZhiManifest` (pola `AiConfig`). |
| `package.json` | Tambah `"zhi-wa": "./dist/wa/index.js"` ke `bin`. |
| `scripts/postbuild-check.mjs` | Tambah `dist/wa/index.js` ke `ENTRIES`. |

## 5. Arah Command

| Command | Status | Tujuan |
|---|---|---|
| `zhi-wa init` | v1 (`proposals/commands/init.md`) | Siapkan config/state/folder WA |
| `zhi-wa pair` | v2 | Pairing QR (`qrcode-terminal`) atau pairing code (8 karakter) |
| `zhi-wa send` | v2 | `sock.sendMessage` (teks/media) |
| `zhi-wa listen` | v2 | Event `messages.upsert` → handler |
| `zhi-wa status` | v2 | Status koneksi/auth (`sock.status`, `.zhi/wa.json`) |

## 6. Referensi

- https://baileys.wiki/ — dokumentasi utama
- https://baileys.wiki/llms.txt — indeks halaman untuk agen/LLM
- https://baileys.wiki/quickstart.md — `makeWASocket` + auth + reconnect
- https://baileys.wiki/authentication/{qr-code,pairing-code,session-management}.md
- https://baileys.wiki/concepts/connection.md — status koneksi & `DisconnectReason`
- https://baileys.wiki/installation.md — requirements & optional peer deps
- https://baileys.wiki/production.md — checklist produksi (SQLite, satu socket/nomor)
