# Proposal: `zhi-cli create-command` — Scaffold Subcommand Baru

> Status: **TERIMPLEMENTASI** (2026-12-25) —
> `zhi-cli create-command --name <n> --domain <cli|ai>`.
> Dibuat: 2026-12-22. Diperbarui: 2026-12-25 (diselaraskan dengan implementasi
> aktual pasca `--name`, `--domain`, Fix #39, Fix #45, Fix #46).
>
> Proposal awal (2026-12-22) masih menggambarkan argumen posisi `<name>`,
> auto-scaffold flag, `--force`, dan `REMOVED_FLAGS`. Semua itu sudah
> digantikan oleh keputusan arsitektur berikutnya; dokumen ini sekarang
> mengikuti perilaku kode yang berjalan.

## 1. Ringkasan

```bash
zhi-cli create-command --name <n> --domain <cli|ai> [--print] [--json] [--save]
```

`create-command` membuat kerangka command baru di domain target dalam satu
invocation:

- 3 modul placeholder: `functions/`, `constants/`, `types/commands/<name>.ts`
- stub proposal `docs/id/<domain>/proposals/commands/<name>.md`
- update registry domain:
  - `src/<domain>/constants/shared/commands.ts`
  - `src/<domain>/constants/shared/command-handler-exports.ts`
  - `src/<domain>/constants/shared/command-flag-matrix.ts`

Flag `--name` dan `--domain` **wajib** dan berupa value flag. `--help` / `-h`
ditangani sebagai flag global (`flags/help.md` v2), bukan flag command.

Contoh:

```bash
zhi-cli create-command --name test --domain cli
zhi-cli create-command --name chat --domain ai
zhi-cli create-command --name vcs-status --domain cli --json
```

Flag baru **tidak** di-scaffold oleh command ini. Gunakan
`zhi-cli create-flag --name <flag> --domain <domain>` (Fix #39, #46).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Nama command apa yang valid? | Regex `^[a-z][a-z0-9-]{0,63}$` — kebab-case, 1–64 karakter, diawali huruf. Tidak valid → exit 2 (USAGE). |
| 2 | Apakah command menerima flag arbitrer? | **Tidak.** Hanya flag yang dikenal `resolverFlags`; flag/token tak dikenal → exit 2 (USAGE). Auto-scaffold flag dihapus di Fix #39. |
| 3 | File apa yang dibuat? | 3 placeholder command + stub proposal doc; lihat §3. |
| 4 | Apakah mengubah state? | **Ya** — menulis file dan registry. Gagal tulis → exit 1. |
| 5 | Tercatat di `.zhi/log.json`? | **Ya** — auto-append log global `src/cli/index.ts`. |
| 6 | Output default? | Teks — baris `[created]`, `[skip]`, `[updated]`, ringkasan, dan pesan selesai. |
| 7 | `--print`? | Teks P1 fokus LLM (`formatCreateCommandText`). |
| 8 | `--json`? | JSON compact `{ "command": "<name>", "created": [...], "updated": [...] }`. Bila digabung `--print --json`, JSON menang (Fix #35). |
| 9 | `--save`? | Simpan ke `.output/create-command.txt` (default/`--print`) atau `.output/create-command.json` (`--json`). |
| 10 | `--force`? | **Tidak ada** (dihapus di `2cbfb68`). File target yang sudah ada → exit 1; proposal doc yang sudah ada di-skip. |
| 11 | Command sudah terdaftar? | **Exit 1 (FAIL)** — tidak ada scaffold. Cek registry di disk + konstanta compile-time `COMMAND_BASE_NAMES` untuk domain `cli`. |
| 12 | Export name default? | `<name>` camelCase + `Handle`: `test` → `testHandle`, `vcs-status` → `vcsStatusHandle`, `foo-` → `fooHandle`. |
| 13 | Isi baris `COMMAND_FLAG_MATRIX`? | `description: "<TODO>"`, flag default `print`, `json`, `save` (semua `<TODO>`). User mengisi flag sebenarnya setelah scaffold. |
| 14 | Domain wajib? | **Ya** — `--domain <cli\|ai>` divalidasi terhadap `DOMAINS` (`src/cli/functions/flags/health.ts`). Missing/invalid → exit 2. |
| 15 | Function di `constants/`/`types/`? | Tidak dicek inline. Audit `zhi-cli ts-functions` punya rule `fn-in-const-types` untuk itu. |
| 16 | Apakah command baru langsung bisa dijalankan? | Belum — `src/<domain>/constants/shared/modules.ts` adalah tabel import statis dan tidak diupdate otomatis. Tambahkan import + entri `MODULES` manual lalu rebuild. |

## 3. File yang Dibuat & Diperbarui

### 3.1 Placeholder command

Path relatif terhadap project root (`findProjectRoot()`):

| File | Isian awal |
|---|---|
| `src/<domain>/functions/commands/<name>.ts` | JSDoc + import `ExitCode` + `export async function <exportName>(argv: readonly string[]): Promise<ExitCode> { return ExitCode.OK; }` |
| `src/<domain>/constants/commands/<name>.ts` | JSDoc placeholder + `export {};` |
| `src/<domain>/types/commands/<name>.ts` | JSDoc placeholder + `export {};` |

Path dan template disimpan sebagai data di
`CREATE_COMMAND_SCAFFOLD` (`src/cli/constants/commands/create-command.ts`),
dengan token `__NAME__`, `__DOMAIN__`, `__EXPORT_NAME__`,
`__EXIT_CODE_PATH__`, dan `__BIN__`. Import `ExitCode` menyesuaikan domain:

- `cli` → `../../constants/shared/exit-codes.js`
- `ai` → `../../../cli/constants/shared/exit-codes.js`

### 3.2 Stub proposal doc

`docs/id/<domain>/proposals/commands/<name>.md` dibuat bila belum ada:

```markdown
# Proposal: `zhi-cli <name>`

> Status: **PROPOSAL** — belum diimplementasikan.
```

Untuk domain `ai`, judul memakai `zhi-ai`. Doc yang sudah ada **tidak**
di-overwrite (status `[skip]`), berbeda dari file kode yang sudah ada
(exit 1).

### 3.3 Registry domain (diperbarui)

Semua target mengikuti domain yang dipilih:

| File | Perubahan |
|---|---|
| `src/<domain>/constants/shared/commands.ts` | Tambah `"<name>"` ke `COMMAND_BASE_NAMES` (`cli`) atau `AI_COMMAND_BASE_NAMES` (`ai`). |
| `src/<domain>/constants/shared/command-handler-exports.ts` | Tambah `"<name>": "<exportName>",` ke `COMMAND_HANDLER_EXPORTS` / `AI_COMMAND_HANDLER_EXPORTS`. |
| `src/<domain>/constants/shared/command-flag-matrix.ts` | Tambah baris `"<name>": { description: "<TODO>", flags: { print, json, save } }`. |

Registry `flags.ts` **tidak** disentuh. Untuk command di domain `ai`, registry
tetap berada di `src/ai/constants/shared/*` (sudah terpisah sejak Fix #45).

Pre-check: ketiga file placeholder diperiksa sebelum ada penulisan. Bila salah
satu sudah ada, command keluar 1 tanpa meninggalkan scaffold parsial.

## 4. Flag & Output

| Flag | Perilaku |
|---|---|
| (default) | Teks: daftar `[created]` / `[skip]` / `[updated]`, ringkasan hitungan, pesan selesai. |
| `--print` | Teks P1 yang sama, ditulis ke stdout. |
| `--json` | JSON compact `{ command, created, updated }` ke stdout. |
| `--print --json` | JSON menang. |
| `--save` | Simpan output ke `.output/create-command.txt` atau `.output/create-command.json` bila `--json`. |
| `--help`, `-h` | Ditangani `src/cli/index.ts` sebelum handler; mencetak help dari `COMMAND_FLAG_MATRIX`, exit 0. |

Exit code:

- `0` — scaffold sukses (termasuk bila proposal doc sudah ada dan di-skip)
- `1` — command sudah terdaftar, file target sudah ada, gagal tulis, atau no project root
- `2` — `--name`/`--domain` missing atau invalid, argumen posisi, atau opsi tak dikenal

## 5. Integrasi dengan `doctor --health`

Setelah `create-command` sukses:

- `cmd-1to1-fn/const/types` dan `cmd-missing-*` tetap hijau karena ketiga
  placeholder command sudah dibuat.
- Baris baru di `COMMAND_FLAG_MATRIX` memakai bentuk yang valid.
- `modules.ts` belum memuat command baru; dispatch baru bekerja setelah
  import + entri `MODULES` ditambahkan manual dan build ulang.

## 6. Keterbatasan v1

- Tidak ada `--force`; file target yang sudah ada → exit 1.
- Tidak scaffold flag; gunakan `create-flag`.
- Tidak update `src/<domain>/constants/shared/modules.ts`.
- Tidak mendaftarkan domain baru; `DOMAINS` adalah keputusan arsitektur manual
  (lihat proposal `create-domain.md`).
- Tidak memeriksa function di `constants/`/`types/` secara inline; gunakan
  `ts-functions` (`fn-in-const-types`).
- Stub proposal doc hanya minimal; isi ditulis manual.
- Nama domain harus sudah ada di `DOMAINS`; command ini tidak membuat folder domain.

## 7. Verifikasi (Definition of Done)

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `create-command --name test --domain cli` membuat 3 placeholder + stub doc + update 3 registry | exit 0; `git status` menunjukkan 4 file baru + 3 file registry termodifikasi |
| 2 | Run kedua untuk command yang sama → exit 1 | `node dist/cli/index.js create-command --name test --domain cli` → 1 |
| 3 | `create-command --name doctor --domain cli` → exit 1 | command sudah terdaftar |
| 4 | `create-command --name 123 --domain cli` → exit 2 | pesan `Invalid --name` |
| 5 | `create-command` tanpa `--name` / `--domain` → exit 2 | pesan `Missing required flag` |
| 6 | `create-command --name probe --domain core` → exit 2 | pesan `Invalid --domain` |
| 7 | `create-command test --domain cli` / `--verbose` → exit 2 | pesan `Unknown option(s)` |
| 8 | `create-command --name test --domain ai` membuat file di `src/ai/*` dan registry `ai` | 3 placeholder + doc + update registry `ai` |
| 9 | `create-command --help` menampilkan help dari matriks, exit 0 | tidak men-scaffold apa pun |
| 10 | `npm run typecheck`, `npm run build`, `npm test`, `doctor --health` hijau | build/test/health output |

## 8. Riwayat Implementasi

- `6f4597c` — implementasi awal (posisi `<name>`, auto-scaffold flag, `--force`, `REMOVED_FLAGS`).
- `02d9f7e` — `--name` wajib menggantikan argumen posisi.
- `0c24bc3` / `5f4a5cf` — `--domain` wajib; scaffold per domain.
- `aa45d64` (Fix #39) — migrasi ke `resolverFlags`; `extraFlags` dan auto-scaffold flag dihapus.
- `2cbfb68` — `COMMAND_FLAG_MATRIX` dipisah ke modul sendiri; `--force` dan `REMOVED_FLAGS` dihapus.
- `c5d5370` — pre-check semua target sebelum menulis.
- `9a9f625` (Fix #46) — `create-flag` tidak lagi menyentuh matriks; baris command dimiliki `create-command`.
- `c0d5d3f` — path/template dipindah ke `CREATE_COMMAND_SCAFFOLD`.
