# Proposal: `zhi-cli create-flag` — Scaffold Flag Baru

> Status: **TERIMPLEMENTASI** (v1, 2026-12-22) — scaffold 3 placeholder
> + proposal doc `docs/id/proposals/flags/<name>.md` + update `IMPLEMENTED_FLAGS`.
> Dibuat: 2026-12-22.

## 1. Ringkasan

`zhi-cli create-flag <nama>` membuat seluruh kerangka flag baru dalam satu
perintah: file placeholder di tiga kategori (`functions/flags/`,
`constants/flags/`, `types/flags/`), update `IMPLEMENTED_FLAGS` di
`src/<domain>/constants/shared/flags.ts`. Matriks command↔flag
(`src/<domain>/constants/shared/command-flag-matrix.ts`) **tidak** disentuh
oleh `create-flag` (Fix #46) — baris command beserta daftar flag-nya
ditambahkan saat command di-scaffold lewat `create-command`.

**Argument wajib:** nama flag (kebab-case, tanpa `--`), mis. `verbose`,
`dry-run`.

> **Catatan:** Flag yang sudah didokumentasikan (properti, perilaku, aturan
> kombinasi) ada di `docs/id/proposals/flags/` — contoh: `--help`
> (`docs/id/proposals/flags/help.md`), `--print` (`docs/id/proposals/flags/print.md`),
> `--save` (`docs/id/proposals/flags/save.md`). `zhi-cli create-flag` tidak mengganti
> proposal yang sudah ada; ia hanya menyediakan cara cepat untuk
> me-scaffold flag baru yang belum terdaftar.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama flag apa yang valid? | Kebab-case, huruf kecil + `-`, 1–64 char. Validasi: regex `^[a-z][a-z0-9-]{0,63}$`. Tidak boleh sama dengan nama di `REMOVED_FLAGS`. |
| 2 | Apakah nama flag sudah ada? | Cek `IMPLEMENTED_FLAGS` dan `COMING_FLAGS` di `src/constants/shared/flags.ts`. **Sudah ada** → exit 0, pesan `flag "<name>" is already registered in IMPLEMENTED_FLAGS/COMING_FLAGS — nothing to do`, tanpa mengubah file apa pun (idempotent). **Belum ada** → lanjut scaffold. |
| 3 | File apa yang dibuat? | 3 file placeholder (tabel §3.1) + update `flags.ts` (tabel §3.2) + update `commands.ts` bila diminta (tabel §3.3). |
| 4 | Apakah `create-flag` mengubah state? | **Ya** — menulis file. Exit 1 bila gagal tulis. |
| 5 | Tercatat di `.zhi/log.json`? | **Ya** — auto-append log global. |
| 6 | Output default? | **Teks** — daftar file yang dibuat/diperbarui. |
| 7 | `--print`? | **Ya** — JSON: `{ flag, created: string[], updated: string[], skipped: boolean }`. |
| 8 | `--save`? | **Ya** — hasil di-save ke `.output/create-flag.json`. |
| 9 | `--force`? | **Ya** — override bila file placeholder sudah ada (tanpa → exit 1). |
| 10 | Apakah update `COMMAND_FLAG_MATRIX`? | **Tidak pernah** — baris command beserta flag yang diterimanya dimiliki `create-command`; `create-flag` hanya scaffold file + update `flags.ts` (Fix #46). |
| 11 | Apakah buat proposal doc? | **Tidak** v1 — user tulis manual di `docs/id/proposals/flags/<name>.md` bila diperlukan. |

## 3. File yang Dibuat & Diperbarui

### 3.1 Placeholder modules (baru dibuat, hanya bila flag belum terdaftar)

| File | Isian awal |
|---|---|
| `src/functions/flags/<name>.ts` | JSDoc placeholder + `export {};` |
| `src/constants/flags/<name>.ts` | JSDoc placeholder + `export {};` |
| `src/types/flags/<name>.ts` | JSDoc placeholder + `export {};` |

JSDoc template:
```
/**
 * <name> flag — see docs/id/proposals/flags/<name>.md.
 *
 * Reserved placeholder. Implementation currently lives in
 * src/functions/flags/<name>.ts. Split out into a dedicated
 * module when this flag needs its own behaviour beyond inline
 * handling.
 */
```

### 3.2 `src/constants/shared/flags.ts` (diperbarui)

```ts
export const IMPLEMENTED_FLAGS = [
  // …existing…
  "<name>",
] as const;
```

> Flag masuk `IMPLEMENTED_FLAGS` (bukan `COMING_FLAGS`) karena command
> `create-flag` dimaksudkan untuk flag yang **langsung dipakai** oleh
> command yang sudah ada atau command baru yang sedang di-scaffold.
> Bila flag masih tahap proposal (belum ada handler yang parse),
> user harus menambahkannya ke `COMING_FLAGS` manual atau via
> `zhi-cli health --fix` setelah proposal doc dibuat.

### 3.3 `src/constants/shared/commands.ts` (diperbarui, hanya dengan `--command`)

> **Tidak berlaku lagi (Fix #46)** — `create-flag` tidak mengupdate
> `command-flag-matrix.ts`; matriks diisi oleh `create-command`. Bagian ini
> dipertahankan sebagai riwayat desain v1.

Bila user menjalankan `zhi-cli create-flag <name> --command <cmd>`:

```ts
// Tambah satu entri ke baris <cmd> di COMMAND_FLAG_MATRIX:
// (di baris command yang sudah ada)
{ flag: "<name>" },
```

## 4. Dukungan Flag `--command` (opsional)

| Argumen | Perilaku |
|---|---|
| (tidak ada) | Hanya scaffold 3 file + update `IMPLEMENTED_FLAGS`. Tidak menyentuh `commands.ts`. |
| `--command <name>` | Selain scaffold, tambah `{ flag: "<name>" }` ke `COMMAND_FLAG_MATRIX` baris `<name>`. `<name>` **harus** sudah ada di `COMMAND_BASE_NAMES` → exit 2 bila tidak. |

## 5. Alur Cek (Check-First)

```
zhi-cli create-flag <name> [--command <cmd>] [--force] [--print] [--save]
   │
   ├─ validasi nama flag (regex) → exit 2 bila tak valid
   │
   ├─ cek IMPLEMENTED_FLAGS + COMING_FLAGS di flags.ts
   │   ├─ sudah ada → exit 0, "already registered, nothing to do" (idempotent)
   │   └─ belum ada → lanjut
   │
   ├─ cek nama di REMOVED_FLAGS → exit 2 bila ada (flag dihapus, jangan pakai lagi)
   │
   ├─ scaffold 3 placeholder (exit 1 bila file ada & tanpa --force)
   │
   ├─ update IMPLEMENTED_FLAGS di flags.ts
   │
   ├─ (opsional) update COMMAND_FLAG_MATRIX di commands.ts
   │
   └─ exit 0
```

## 6. Keterbatasan v1

- Tidak membuat proposal doc `docs/id/proposals/flags/<name>.md`
- Tidak mengupdate `COMMAND_FLAG_MATRIX` untuk command yang belum ada di
  `COMMAND_BASE_NAMES` (exit 2)
- Tidak mengecek apakah flag sudah di-parse oleh handler mana pun
  (asumsi: flag benar-benar baru, bukan yang sudah ada di parser tapi
  belum terdaftar di `IMPLEMENTED_FLAGS` — edge case, dideteksi oleh
  `zhi-cli health`)

## 7. Verifikasi (Definition of Done)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-cli create-flag verbose` membuat 3 placeholder + update `flags.ts` | `git diff` menunjukkan 3 file baru + `flags.ts` termodifikasi |
| 2 | `zhi-cli create-flag verbose` dijalankan dua kali → run ke-2 exit 0 "already registered" | `node dist/cli/index.js create-flag verbose; echo $?` → 0, pesan "already registered" |
| 3 | `zhi-cli create-flag verbose --command test` (test belum di `COMMAND_BASE_NAMES`) → exit 2 | `node dist/cli/index.js create-flag verbose --command test; echo $?` → 2 |
| 4 | `zhi-cli create-flag paths` → exit 2 (ada di `REMOVED_FLAGS`) | `node dist/cli/index.js create-flag paths; echo $?` → 2 |
| 5 | `zhi-cli create-flag 123` → exit 2 (nama tidak valid) | `node dist/cli/index.js create-flag 123; echo $?` → 2 |
| 6 | `zhi-cli create-flag verbose --force` override file yang sudah ada | exit 0, file di-override |
| 7 | `npm run typecheck` + `npm run build` hijau | build output |
| 8 | `zhi-cli health` exit 0 setelah scaffold (tanpa `flag-missing-*` warn untuk flag baru) | `node dist/cli/index.js health; echo $?` → 0 |

## 8. Hubungan dengan `create-command`

| Aspek | `create-command` | `create-flag` |
|---|---|---|
| Unit scaffold | Command (3 file `*/commands/` + `commands.ts`) | Flag (3 file `*/flags/` + `flags.ts`) |
| Cek eksisting | `COMMAND_BASE_NAMES` | `IMPLEMENTED_FLAGS` + `COMING_FLAGS` |
| Flag opsional di CLI | Setiap flag harus sudah di `IMPLEMENTED_FLAGS` | Flag baru dibuat via `create-flag` |
| Update `command-flag-matrix.ts` | Selalu (tambah baris command baru) | Tidak pernah (Fix #46) |
| Update `flags.ts` | Hanya bila flag baru | Selalu (tambah ke `IMPLEMENTED_FLAGS`) |
