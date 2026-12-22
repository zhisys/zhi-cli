# Proposal: `zhi create-command` — Scaffold Subcommand Baru

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22.

## 1. Ringkasan

`zhi create-command <nama>` membuat seluruh kerangka subcommand baru dalam satu
perintah: file placeholder di tiga kategori (`functions/`, `constants/`,
`types/`), update `COMMAND_BASE_NAMES`, `COMMAND_HANDLER_EXPORTS`, dan
`COMMAND_FLAG_MATRIX` di `src/constants/shared/commands.ts`, serta update
`IMPLEMENTED_FLAGS` di `src/constants/shared/flags.ts` bila flag baru
diperlukan.

Command ini menghilangkan step manual (Fix #24) yang dulu dilakukan satu per
satu — cukup satu invocation, struktur langsung lengkap.

**Argument wajib:** nama command (kebab-case), mis. `test`, `vcs-status`.

**Flags (opsional):** setiap flag yang diberikan dicek terhadap
`src/constants/shared/flags.ts`:
- **Sudah di `IMPLEMENTED_FLAGS`** → langsung ditambahkan ke `COMMAND_FLAG_MATRIX`
- **Belum ada** → scaffold otomatis: buat 3 placeholder file flag + update
  `IMPLEMENTED_FLAGS`, persis seperti `zhi create-flag <name>`
  (`docs/id/commands/create/flag.md` §5)
- **Ada di `REMOVED_FLAGS`** → exit 2 (flag terhapus, jangan pakai lagi)

> **Catatan:** `zhi create-command` dan `zhi create-flag` adalah proposal
> scaffold command/flag baru di luar struktur per-command yang sudah
> terdokumentasi (`docs/id/commands/doctor.md`, `docs/id/commands/health.md`,
> `docs/id/commands/init.md`, `docs/id/commands/log.md`,
> `docs/id/commands/vcs.md`). Proposal ini tidak mengubah proposal yang
> sudah ada; ia hanya menyediakan cara cepat untuk menambah command/flag
> baru setelah scaffold selesai.

Contoh:
```bash
zhi create-command test --help        # --help sudah di IMPLEMENTED_FLAGS → langsung masuk matriks
zhi create-command test --verbose     # --verbose belum ada → scaffold flag verbose + masuk matriks
zhi create-command vcs-status         # tanpa flag
```

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command apa yang valid? | Kebab-case, huruf kecil + `-`, 1–64 char, tidak boleh mengandung angka di posisi pertama. Validasi: regex `^[a-z][a-z0-9-]{0,63}$`. |
| 2 | Bagaimana flag opsional di-handle? | (a) Flag sudah di `IMPLEMENTED_FLAGS` → langsung ditambahkan ke `COMMAND_FLAG_MATRIX` command baru. (b) Flag belum ada → scaffold: buat 3 placeholder (`functions/flags/`, `constants/flags/`, `types/flags/`), update `IMPLEMENTED_FLAGS`, lalu tambah ke `COMMAND_FLAG_MATRIX` — persis seperti `zhi create-flag <name>` (§3.3 flag.md). Flag di `REMOVED_FLAGS` → exit 2 (jangan pakai lagi). |
| 3 | File apa yang dibuat? | 3 file placeholder + update `commands.ts` + update `flags.ts` (bila flag baru). Detail di §3. |
| 4 | Apakah `create-command` mengubah state? | **Ya** — menulis file. Ini adalah command mutasi (bukan read-only). Exit 1 bila gagal menulis. |
| 5 | Apakah tercatat di `.zhi/log.json`? | **Ya** — auto-append log berlaku (mekanisme global). |
| 6 | Output default? | **Teks** — daftar file yang dibuat + baris update di `commands.ts`/`flags.ts`. |
| 7 | `--print`? | **Ya** — JSON: `{ created: string[], updated: string[], flags: string[] }`. |
| 8 | `--save`? | **Ya** — hasil di-save ke `.output/create-command.json`. |
| 9 | `--force`? | **Ya** — override bila file sudah ada (tanpa `--force` → exit 1 bila file target sudah ada). |
| 10 | Nama command sudah ada di `COMMAND_BASE_NAMES`? | **Exit 1** (FAIL) — command sudah terdaftar, scaffold tidak perlu. |
| 11 | Export name default? | `<command>Handle` — mis. `test` → `testHandle`, `vcs-status` → `vcsStatusHandle` (hyphen dihapus, camelCase). Handler export name di `COMMAND_HANDLER_EXPORTS`. |
| 12 | Description di `COMMAND_FLAG_MATRIX`? | `<TODO>` — placeholder; user mengisi sendiri setelah scaffold. |

## 3. File yang Dibuat & Diperbarui

### 3.1 Placeholder modules command (baru dibuat)

| File | Isian awal |
|---|---|
| `src/functions/commands/<name>.ts` | JSDoc placeholder + `export async function <name>Handle(): Promise<void>` |
| `src/constants/commands/<name>.ts` | JSDoc placeholder + `export {};` |
| `src/types/commands/<name>.ts` | JSDoc placeholder + `export {};` |

JSDoc template command:
```
/**
 * <name> — see docs/id/commands/<name>.md.
 *
 * Reserved placeholder. Implementation currently lives in
 * src/functions/commands/<name>.ts. Split out into a dedicated
 * module when this command needs its own behaviour beyond
 * inline handling.
 */
```

### 3.2 Placeholder modules flag (baru dibuat, hanya untuk flag yang belum di `IMPLEMENTED_FLAGS`)

Persis seperti `zhi create-flag <name>` — lihat `docs/id/commands/create/flag.md` §3.1:

| File | Isian awal |
|---|---|
| `src/functions/flags/<flag-name>.ts` | JSDoc placeholder + `export {};` |
| `src/constants/flags/<flag-name>.ts` | JSDoc placeholder + `export {};` |
| `src/types/flags/<flag-name>.ts` | JSDoc placeholder + `export {};` |

### 3.3 `src/constants/shared/commands.ts` (diperbarui)

Tiga perubahan per command baru:

```ts
// 1. Tambah ke COMMAND_BASE_NAMES:
export const COMMAND_BASE_NAMES = [
  // …existing…
  "<name>",
] as const;

// 2. Tambah ke COMMAND_HANDLER_EXPORTS:
export const COMMAND_HANDLER_EXPORTS: Record<CommandBaseName, string> = {
  // …existing…
  "<name>": "<name>Handle",
};

// 3. Tambah satu baris ke COMMAND_FLAG_MATRIX:
{
  command: "<name>",
  description: "<TODO>",
  flags: [
    // flags yang diberikan di CLI, atau:
    // [{ flag: "print" }, { flag: "save" }]  (default minimum)
  ],
},
```

### 3.4 `src/constants/shared/flags.ts` (diperbarui, bila ada flag baru)

Bila user memberikan flag yang **belum ada** di `IMPLEMENTED_FLAGS`:

```ts
export const IMPLEMENTED_FLAGS = [
  // …existing…
  "<new-flag>",
] as const;
```

> Flag sudah ada di `IMPLEMENTED_FLAGS` → tidak ada perubahan di `flags.ts`.
> Flag baru → update `IMPLEMENTED_FLAGS` + scaffold 3 placeholder flag (§3.2).
> Perilaku identik dengan `zhi create-flag <name>` (flag.md §5, alur check-first).

## 4. Dukungan Flag `--print` & `--save`

| Flag | Perilaku |
|---|---|
| (default) | Teks: satu baris per file dibuat/diperbarui, prefix status (`[ok]`, `[skip]`, `[error]`), mirip pola `zhi init`. |
| `--print` | JSON: `{ command, created: string[], updated: string[], flags: string[] }`. |
| `--save` | Hasil di-save ke `.output/create-command.json` (suffix `_<folder>` bila ada). |
| `--force` | Override file yang sudah ada (tanpa → exit 1). |

Exit code:
- `0` — semua file dibuat/diperbarui sukses
- `1` — file target sudah ada (tanpa `--force`), atau error tulis
- `2` — nama command tidak valid, flag tidak dikenal, atau command sudah terdaftar

## 5. Integrasi dengan `zhi health`

Setelah `create-command` dijalankan:
- `COMMAND_BASE_NAMES` bertambah → `cmd-1to1-fn/const/types` tetap `ok`
  (placeholder sudah dibuat oleh command)
- `COMMAND_FLAG_MATRIX` baris baru → check flag-combination tetap valid
- `--fix` (Fix #12) tak perlu lagi dijalankan untuk command ini

## 6. Keterbatasan v1

- Proposal doc yang dibuat hanya stub minimal (`# Proposal: …` + baris
  status) — `docs/id/commands/<name>.md` dan `docs/id/flags/<flag>.md`
  dibuat kosong agar `zhi health` (`flag-1to1-*`) tetap hijau; isi
  proposal ditulis manual oleh user. Doc yang sudah ada tidak
  di-overwrite (skip).
- Tidak mendeteksi konflik nama modul (mis. `types/commands/<name>.ts`
  sudah ada di kategori lain) — exit 1 dengan pesan eksplisit

## 7. Verifikasi (Definition of Done)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi create-command test --help` membuat 3 placeholder + update `commands.ts` + update `flags.ts` | `git diff` menunjukkan 3 file baru + 2 file termodifikasi |
| 2 | `zhi create-command test` (tanpa flag) membuat placeholder + update `commands.ts` | `git diff` menunjukkan 3 file baru + 1 file termodifikasi |
| 3 | `zhi create-command test --unknown-flag` (flag tidak di `IMPLEMENTED_FLAGS`, tidak di `REMOVED_FLAGS`) → scaffold flag unknown-flag + update `IMPLEMENTED_FLAGS` | `git diff` menunjukkan 3 file placeholder flag baru + `flags.ts` termodifikasi |
| 4 | `zhi create-command test` dijalankan dua kali tanpa `--force` → exit 1 | `node dist/cli/index.js create-command test; echo $?` → 1 (run ke-2) |
| 5 | `zhi create-command 123` → exit 2 (nama tidak valid) | `node dist/cli/index.js create-command 123; echo $?` → 2 |
| 6 | `zhi create-command doctor` → exit 1 (sudah terdaftar) | `node dist/cli/index.js create-command doctor; echo $?` → 1 |
| 7 | `npm run typecheck` + `npm run build` hijau | build output |
| 8 | `zhi health` exit 0 setelah scaffold | `node dist/cli/index.js health; echo $?` → 0 |

## 8. Pelajaran dari Fix #24 (yang diatasi proposal ini)

Fix #24 menunjukkan bahwa menambah command baru memerlukan 4+ perubahan manual
di `constants/shared/commands.ts` dan `constants/shared/flags.ts`, plus 3 file
placeholder. `create-command` mengotomatiskan seluruh langkah tersebut dalam
satu invocation.
