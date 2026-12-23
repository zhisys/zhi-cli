# Proposal: `zhi-cli create-command` — Scaffold Subcommand Baru

> Status: **PROPOSAL** — belum diimplementasikan.
> Dibuat: 2026-12-22.

## 1. Ringkasan

`zhi-cli create-command <nama>` membuat seluruh kerangka subcommand baru dalam satu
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
  `IMPLEMENTED_FLAGS`, persis seperti `zhi-cli create-flag <name>`
  (`docs/id/proposals/commands/create/flag.md` §5)
- **Ada di `REMOVED_FLAGS`** → exit 2 (flag terhapus, jangan pakai lagi)

> **Catatan:** `zhi-cli create-command` dan `zhi-cli create-flag` adalah proposal
> scaffold command/flag baru di luar struktur per-command yang sudah
> terdokumentasi (`docs/id/proposals/commands/doctor.md`, `docs/id/proposals/commands/health.md`,
> `docs/id/proposals/commands/init.md`, `docs/id/proposals/commands/log.md`,
> `docs/id/proposals/commands/vcs.md`). Proposal ini tidak mengubah proposal yang
> sudah ada; ia hanya menyediakan cara cepat untuk menambah command/flag
> baru setelah scaffold selesai.

Contoh:
```bash
zhi-cli create-command test --help        # --help sudah di IMPLEMENTED_FLAGS → langsung masuk matriks
zhi-cli create-command test --verbose     # --verbose belum ada → scaffold flag verbose + masuk matriks
zhi-cli create-command vcs-status         # tanpa flag
```

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command apa yang valid? | Kebab-case, huruf kecil + `-`, 1–64 char, tidak boleh mengandung angka di posisi pertama. Validasi: regex `^[a-z][a-z0-9-]{0,63}$`. |
| 2 | Bagaimana flag opsional di-handle? | (a) Flag sudah di `IMPLEMENTED_FLAGS` → langsung ditambahkan ke `COMMAND_FLAG_MATRIX` command baru. (b) Flag belum ada → scaffold: buat 3 placeholder (`functions/flags/`, `constants/flags/`, `types/flags/`), update `IMPLEMENTED_FLAGS`, lalu tambah ke `COMMAND_FLAG_MATRIX` — persis seperti `zhi-cli create-flag <name>` (§3.3 flag.md). Flag di `REMOVED_FLAGS` → exit 2 (jangan pakai lagi). |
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
| 13 | Function di folder `constants/`/`types/`? | **Tidak boleh** (aturan kategori `src-structure.md` §1). Bila terdeteksi (regex `function`/arrow constant di file placeholder `constants/`/`types/`), `create-command` & `create-flag` mencetak peringatan `warn` (bukan error, exit code tidak berubah) agar user memindahkan function ke `src/functions/` (§3.1a). |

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
 * <name> — see docs/id/proposals/commands/<name>.md.
 *
 * Reserved placeholder. Implementation currently lives in
 * src/functions/commands/<name>.ts. Split out into a dedicated
 * module when this command needs its own behaviour beyond
 * inline handling.
 */
```

### 3.1a Peringatan: function di folder `{constants,types}` → pindahkan ke `functions/`

`src/constants/` dan `src/types/` **bukan** tempat function. Sesuai aturan
kategori di `docs/id/proposals/src-structure.md` §1:

| Folder | Boleh berisi | **Tidak boleh** |
|---|---|---|
| `src/constants/**` | konstanta & variable (`const`, `as const` object) | `function` / arrow function |
| `src/types/**` | `type` & `interface` (type-only, tanpa runtime code) | `function` / arrow function / `const` runtime |
| `src/functions/**` | `function` & arrow function (eksekusi/logika) | — |

**Jika ditemukan `function` (declaration atau arrow function) di file
`src/constants/commands/<name>.ts`, `src/constants/flags/<flag>.ts`,
`src/types/commands/<name>.ts`, atau `src/types/flags/<flag>.ts`:**

> ⚠️ **PERINGATAN** — function di folder `{constants,types}` harus
> **dipindahkan ke `src/functions/`**:
> - function milik command `<name>` → `src/functions/commands/<name>.ts`
> - function milik flag `<flag>` → `src/functions/flags/<flag>.ts`
> - function yang dipakai ≥2 command/flag → `src/functions/shared/<base>.ts`
>
> `constants/` hanya untuk konstanta & variable; `types/` hanya untuk
> `type` & `interface` (type-only, tanpa runtime code). Lihat
> `docs/id/proposals/src-structure.md` §1 butir 1 & 5.

Peringatan ini relevan untuk hasil scaffold `create-command` maupun file
yang sudah ada sebelumnya — placeholder `constants/`/`types/` dibuat dengan
`export {};` (tanpa function), tapi user bisa saja menambah function di
sana saat mengisi implementasi.

Cara mendeteksinya (v1, regex):

```bash
grep -nE '^(export\s+)?(async\s+)?function\s+|^(export\s+)?const\s+\w+\s*=\s*(async\s+)?\(' \
  src/constants/commands/<name>.ts src/types/commands/<name>.ts \
  src/constants/flags/<flag>.ts  src/types/flags/<flag>.ts
```

Bila ada match → tampilkan peringatan di output `create-command` (dan
`create-flag`), mis.:

```
  [warn]  src/types/commands/test.ts · doThing
          function di folder types/ — pindahkan ke src/functions/commands/test.ts
```

Exit code **tidak** berubah karena peringatan ini (tetap `0` bila scaffold
sukses; `warn` bukan `error` — aturan kategori di `src-structure.md` adalah
konvensi, bukan hard rule). Peringatan ini juga bisa muncul di `zhi-cli health`
sebagai check `fn-in-const-types` (kategori salah) bila ditambahkan di sana.

### 3.2 Placeholder modules flag (baru dibuat, hanya untuk flag yang belum di `IMPLEMENTED_FLAGS`)

Persis seperti `zhi-cli create-flag <name>` — lihat `docs/id/proposals/commands/create/flag.md` §3.1:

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
> Perilaku identik dengan `zhi-cli create-flag <name>` (flag.md §5, alur check-first).

## 4. Dukungan Flag `--print` & `--save`

| Flag | Perilaku |
|---|---|
| (default) | Teks: satu baris per file dibuat/diperbarui, prefix status (`[ok]`, `[skip]`, `[error]`), mirip pola `zhi-cli init`. Peringatan `[warn]` ditambahkan bila function terdeteksi di file `constants/`/`types/` placeholder (§3.1a, keputusan #13) — peringatan saja, exit code tetap 0. |
| `--print` | JSON: `{ command, created: string[], updated: string[], flags: string[] }`. |
| `--save` | Hasil di-save ke `.output/create-command.json` (suffix `_<folder>` bila ada). |
| `--force` | Override file yang sudah ada (tanpa → exit 1). |

Exit code:
- `0` — semua file dibuat/diperbarui sukses
- `1` — file target sudah ada (tanpa `--force`), atau error tulis
- `2` — nama command tidak valid, flag tidak dikenal, atau command sudah terdaftar

## 5. Integrasi dengan `zhi-cli health`

Setelah `create-command` dijalankan:
- `COMMAND_BASE_NAMES` bertambah → `cmd-1to1-fn/const/types` tetap `ok`
  (placeholder sudah dibuat oleh command)
- `COMMAND_FLAG_MATRIX` baris baru → check flag-combination tetap valid
- `--fix` (Fix #12) tak perlu lagi dijalankan untuk command ini

## 6. Keterbatasan v1

- Proposal doc yang dibuat hanya stub minimal (`# Proposal: …` + baris
  status) — `docs/id/proposals/commands/<name>.md` dan `docs/id/proposals/flags/<flag>.md`
  dibuat kosong agar `zhi-cli health` (`flag-1to1-*`) tetap hijau; isi
  proposal ditulis manual oleh user. Doc yang sudah ada tidak
  di-overwrite (skip).
- Tidak mendeteksi konflik nama modul (mis. `types/commands/<name>.ts`
  sudah ada di kategori lain) — exit 1 dengan pesan eksplisit

## 7. Verifikasi (Definition of Done)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi-cli create-command test --help` membuat 3 placeholder + update `commands.ts` + update `flags.ts` | `git diff` menunjukkan 3 file baru + 2 file termodifikasi |
| 2 | `zhi-cli create-command test` (tanpa flag) membuat placeholder + update `commands.ts` | `git diff` menunjukkan 3 file baru + 1 file termodifikasi |
| 3 | `zhi-cli create-command test --unknown-flag` (flag tidak di `IMPLEMENTED_FLAGS`, tidak di `REMOVED_FLAGS`) → scaffold flag unknown-flag + update `IMPLEMENTED_FLAGS` | `git diff` menunjukkan 3 file placeholder flag baru + `flags.ts` termodifikasi |
| 4 | `zhi-cli create-command test` dijalankan dua kali tanpa `--force` → exit 1 | `node dist/cli/index.js create-command test; echo $?` → 1 (run ke-2) |
| 5 | `zhi-cli create-command 123` → exit 2 (nama tidak valid) | `node dist/cli/index.js create-command 123; echo $?` → 2 |
| 6 | `zhi-cli create-command doctor` → exit 1 (sudah terdaftar) | `node dist/cli/index.js create-command doctor; echo $?` → 1 |
| 7 | `npm run typecheck` + `npm run build` hijau | build output |
| 8 | `zhi-cli health` exit 0 setelah scaffold | `node dist/cli/index.js health; echo $?` → 0 |

## 8. Pelajaran dari Fix #24 (yang diatasi proposal ini)

Fix #24 menunjukkan bahwa menambah command baru memerlukan 4+ perubahan manual
di `constants/shared/commands.ts` dan `constants/shared/flags.ts`, plus 3 file
placeholder. `create-command` mengotomatiskan seluruh langkah tersebut dalam
satu invocation.
