# Proposal: `zhi-cli create-domain` — Scaffold Domain Baru

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-25.
> Terkait: `docs/id/cli/proposals/flags/name.md`,
> `docs/id/cli/proposals/flags/help.md`,
> `docs/id/cli/proposals/flags/health.md`.

## 1. Ringkasan

`zhi-cli create-domain --name <name>` membuat folder domain baru
`src/<name>/` beserta kerangka wajibnya (tiga kategori `constants/`,
`functions/`, `types/`, masing-masing dengan `shared/`, `commands/`,
`flags/`), lalu menulis lima file placeholder di
`src/<name>/constants/shared/`:

- `command-flag-matrix.ts`
- `command-handler-exports.ts`
- `commands.ts`
- `flags.ts`
- `modules.ts`

Flag yang didukung:

| Flag | Tipe | Fungsi |
|---|---|---|
| `--name <name>` | value (wajib) | Nama domain; folder `src/<name>/` dibuat dari nilai ini |
| `--health` | boolean | Verifikasi read-only keberadaan 5 file `constants/shared/` di `src/<name>/` |
| `--help` / `-h` | boolean (bawaan) | Tampilkan bantuan command (`flags/help.md` v2) |

Contoh:

```bash
zhi-cli create-domain --name promo
zhi-cli create-domain --name promo --health
zhi-cli create-domain --name promo --help
```

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama domain apa yang valid? | Kebab-case, regex `^[a-z][a-z0-9-]{0,63}$` (sama dengan `create-command`/`create-flag`). Gagal → exit 2 (USAGE). |
| 2 | Apa yang dibuat? | Folder domain + 9 subfolder kategori (`{constants,functions,types}/{shared,commands,flags}/`) + 5 file placeholder di `constants/shared/` (§3.2). |
| 3 | Apakah mengubah state? | **Ya** — membuat folder dan file. Exit 1 bila `src/<name>/` sudah ada atau gagal menulis. |
| 4 | Folder domain sudah ada? | **Exit 1 (FAIL)** — tidak menimpa dan tidak menggabungkan file yang sudah ada (v1 tanpa `--force`). |
| 5 | Apa arti `--health`? | **Mode verifikasi read-only**: memeriksa keberadaan 5 file di `src/<name>/constants/shared/` setelah domain dibuat (atau kapan pun dijalankan). Tidak membuat/menimpa apa pun. Exit 0 bila folder + 5 file ada; exit 1 bila folder atau salah satu file hilang. |
| 6 | Bagaimana `--help` ditangani? | Flag global bawaan (`help.md` v2): `zhi-cli create-domain --help` / `-h` di-gate di `src/cli/index.ts` sebelum handler dipanggil. Teks help dibaca dari `COMMAND_FLAG_MATRIX`; `--help` tidak perlu masuk matriks sebagai flag command. |
| 7 | Apakah tercatat di `.zhi/log.json`? | **Ya** — auto-append log berlaku (mekanisme global). |
| 8 | Output default? | **Teks** — daftar folder/file yang dibuat, atau hasil cek `--health`. Tidak ada `--print`/`--json`/`--save` di v1. |
| 9 | Apakah domain baru ditambahkan ke `DOMAINS` (`health.ts`)? | **Tidak** — penambahan `DOMAINS` adalah keputusan arsitektur, tetap manual (§5). |

## 3. Perilaku Rinci

### 3.1 Parser

Handler memakai `resolverFlags()` (`functions/shared/resolvers.ts`).
`--name` sudah ada di `VALUE_FLAGS`; `--health` sudah ada di `IMPLEMENTED_FLAGS`.

```ts
export interface CreateDomainFlags {
  name: string | undefined; // --name (wajib, value flag)
  health: boolean;          // --health (verifikasi read-only)
  unknown: string[];
}
```

Pesan error:

```
[zhi create-domain] Missing required flag: --name <n>
  Usage: zhi-cli create-domain --name <n> [--health]

[zhi create-domain] Invalid --name "<value>" — must match ^[a-z][a-z0-9-]{0,63}$

[zhi create-domain] Unknown option(s): <token>
  Usage: zhi-cli create-domain --name <n> [--health]
```

`--help`/`-h` tidak sampai ke handler karena sudah di-gate di `src/cli/index.ts`.

### 3.2 Folder dan File yang Dibuat

Semua path relatif terhadap project root (`findProjectRoot()`).

| Path | Jenis | Isi awal |
|---|---|---|
| `src/<name>/` | folder | — |
| `src/<name>/{constants,functions,types}/{shared,commands,flags}/` | folder | — |
| `src/<name>/constants/shared/command-flag-matrix.ts` | file | JSDoc placeholder + `export {};` |
| `src/<name>/constants/shared/command-handler-exports.ts` | file | JSDoc placeholder + `export {};` |
| `src/<name>/constants/shared/commands.ts` | file | JSDoc placeholder + `export {};` |
| `src/<name>/constants/shared/flags.ts` | file | JSDoc placeholder + `export {};` |
| `src/<name>/constants/shared/modules.ts` | file | JSDoc placeholder + `export {};` |

Template placeholder (contoh `commands.ts`):

```ts
/**
 * constants/shared/commands — placeholder domain <name>
 * (docs/id/cli/proposals/commands/create-domain.md §3.2).
 */

export {};
```

Path, template, dan daftar 5 file health disimpan sebagai data di
`src/cli/constants/commands/create-domain.ts` (pola `CREATE_COMMAND_SCAFFOLD`),
bukan hardcode di handler.

Order operasi: validasi argumen → cek `src/<name>/` belum ada → buat folder
→ tulis 5 file. Semua target diperiksa lebih dulu agar kegagalan tidak
meninggalkan scaffold setengah jadi.

### 3.3 `--health`

`--health` hanya membaca filesystem. Bila `src/<name>/` tidak ada → satu
baris `[error]`, exit 1. Bila ada, tiap file dicek:

| File | Status `ok` | Status `error` |
|---|---|---|
| `src/<name>/constants/shared/command-flag-matrix.ts` | ada | tidak ada |
| `src/<name>/constants/shared/command-handler-exports.ts` | ada | tidak ada |
| `src/<name>/constants/shared/commands.ts` | ada | tidak ada |
| `src/<name>/constants/shared/flags.ts` | ada | tidak ada |
| `src/<name>/constants/shared/modules.ts` | ada | tidak ada |

Contoh output sukses:

```
  [ok]    src/promo/constants/shared/command-flag-matrix.ts
  [ok]    src/promo/constants/shared/command-handler-exports.ts
  [ok]    src/promo/constants/shared/commands.ts
  [ok]    src/promo/constants/shared/flags.ts
  [ok]    src/promo/constants/shared/modules.ts
----------------------------------------
  5/5 required files present
zhi-cli create-domain "promo": healthy.
```

Contoh output gagal:

```
  [ok]    src/promo/constants/shared/command-flag-matrix.ts
  [ok]    src/promo/constants/shared/command-handler-exports.ts
  [ok]    src/promo/constants/shared/commands.ts
  [ok]    src/promo/constants/shared/flags.ts
  [error] src/promo/constants/shared/modules.ts — missing
----------------------------------------
  4/5 required files present
zhi-cli create-domain "promo": 1 required file missing.
```

Cek bersifat aditif: semua file tetap diperiksa walau satu sudah gagal.

## 4. Exit Code

| Kode | Kondisi |
|---|---|
| `0` | Folder/file berhasil dibuat, atau `--health` menemukan 5/5 file |
| `1` | `src/<name>/` sudah ada (tanpa `--health`), gagal menulis, atau `--health` menemukan folder/file hilang |
| `2` | `--name` tidak ada/tidak valid, atau ada opsi tak dikenal |

## 5. Dampak terhadap Kode

| File | Aksi |
|---|---|
| `src/cli/functions/commands/create-domain.ts` | Baru — `createDomainHandle` + `parseCreateDomainArgs`. |
| `src/cli/constants/commands/create-domain.ts` | Baru — `CREATE_DOMAIN_SCAFFOLD`, `CREATE_DOMAIN_HEALTH_FILES`, token `__NAME__`. |
| `src/cli/types/commands/create-domain.ts` | Baru — `CreateDomainFlags`. |
| `src/cli/constants/shared/commands.ts` | Tambah `"create-domain"` ke `COMMAND_BASE_NAMES`. |
| `src/cli/constants/shared/command-handler-exports.ts` | Tambah `"create-domain": "createDomainHandle"`. |
| `src/cli/constants/shared/command-flag-matrix.ts` | Ganti baris placeholder `"create-domain"` (saat ini `<TODO>` dengan `print`/`json`/`save`) menjadi flags `name` dan `health` saja (`help` global builtin, tidak masuk matriks). |
| `src/cli/constants/shared/modules.ts` | Tambah import modul + entri `"create-domain"`. |

## 6. Keterbatasan v1

- `DOMAINS` di `src/cli/functions/flags/health.ts` tidak ikut diupdate —
  `zhi doctor --health` akan menandai folder domain baru sebagai
  `layout-no-unknown` error sampai `DOMAINS` ditambah manual (keputusan
  arsitektur).
- `--help` / `-h` adalah flag global bawaan (`src/cli/index.ts`), bukan
  flag command di `COMMAND_FLAG_MATRIX`; tidak perlu ditambahkan ke
  parser handler.
- Tidak membuat `src/<name>/index.ts`, modul command/flag, atau proposal
  `docs/id/<name>/`.
- Tidak ada `--force`, `--print`, `--json`, `--save`, atau penghapusan domain.
- `--health` hanya memeriksa keberadaan file, bukan isi/validitas modul.

## 7. Verifikasi (Definition of Done)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `create-domain --name promo` membuat folder + 5 file | `git status` menunjukkan `src/promo/` + 9 subfolder + 5 file `constants/shared/*.ts`; exit 0 |
| 2 | `create-domain --name promo` kedua kali → exit 1 | `node dist/cli/index.js create-domain --name promo; echo $?` → 1 |
| 3 | `create-domain --name promo --health` setelah membuat → 5/5 ok | `node dist/cli/index.js create-domain --name promo --health; echo $?` → 0 |
| 4 | `--health` setelah satu file dihapus → exit 1 | hapus `modules.ts`, jalankan `--health` → `4/5`, exit 1 |
| 5 | `create-domain --name promo --health` saat folder belum ada → exit 1 | jalankan sebelum create → folder tidak ada, exit 1 |
| 6 | `create-domain --name 123` → exit 2 | `node dist/cli/index.js create-domain --name 123; echo $?` → 2 |
| 7 | `create-domain` tanpa `--name` → exit 2 | `node dist/cli/index.js create-domain; echo $?` → 2 |
| 8 | `create-domain --help` menampilkan help dari matriks, exit 0 | `node dist/cli/index.js create-domain --help; echo $?` → 0 |
| 9 | `tsc --noEmit` + `npm run build` hijau | build output |
