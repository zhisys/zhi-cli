# Proposal: `--name` — Nama Entitas (flag/command) untuk Scaffold

> Status: **TERIMPLEMENTASI** (2026-12-24) — `zhi create-command --name` &
> `zhi create-flag --name`.
> Dibuat: 2026-12-24.
> Domain: `create-command` & `create-flag` (scaffold command/flag baru).
> Terkait: `docs/id/cli/proposals/commands/create-command.md`,
> `docs/id/cli/proposals/commands/create-flag.md`.

## 1. Konteks

Saat ini `create-command` dan `create-flag` menerima nama entitas sebagai
**argumen posisi pertama** (`zhi create-command <name>`,
`zhi create-flag <name>`). Bentuk ini menciptakan ambiguitas konseptual:

```
zhi create-command test --verbose
```

Apakah `test` di sini subcommand `zhi-cli` yang sedang di-scaffold,
atau argumen `--verbose` yang sedang di-scaffold? Karena tidak ada
subcommand nested, bentuk ini memaksa user untuk mengingat urutan
argumen posisi — dan `--command <name>` (di `create-flag`) sudah
memakai flag untuk menyebut command target, jadi nama entitas
sebenarnya bisa saja selalu diberikan via flag.

Flag `--name <n>` menggantikan argumen posisi: nama entitas
(flag **atau** command) diberikan eksplisit. Ini:

1. **Menghilangkan subcommand** — `zhi create-command --name test`
   bukan `zhi create-command test` — konsisten dengan keputusan
   `zhi-ai` (domain `src/ai/*`, Fix #40): 1 argumen posisi =
   action/entitas, bukan subcommand nested.
2. **Satu sumber untuk nama entitas** — baik di `create-command`
   (nama command) maupun `create-flag` (nama flag), `--name`
   selalu memberi nama entitas yang di-scaffold. Tidak perlu
   membedakan "nama command" vs "nama flag" secara terpisah.
3. **Tidak ada argumen posisi** — `zhi create-command --name test
   --verbose` tidak lagi punya ambiguitas urutan.

**Default: tidak ada default** — `--name` wajib (required). Tanpa
`--name` → exit 2 (USAGE).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--name` flag **global** atau **per-subcommand**? | **Per-subcommand** — hanya `zhi create-command` dan `zhi create-flag`. Tidak ada subcommand lain yang me-scaffold entitas. |
| 2 | Apakah `--name` menggantikan **seluruh** argumen posisi? | **Ya** — setelah implementasi, `zhi create-command <name>` (argumen posisi) **tidak lagi** diterima; hanya `zhi create-command --name <n>` yang valid. Argumen posisi yang tak dikenal → exit 2 (USAGE). |
| 3 | Apakah `--name` value-taking? | **Ya** — `--name <n>` (kebab-case, regex `^[a-z][a-z0-9-]{0,63}$`). Nilai kosong/missing → exit 2. |
| 4 | Apakah `--name` bisa digabung dengan flag lain? | **Ya** — `--name test --verbose --force` legal. `--name` adalah input utama, bukan format flag. |
| 5 | Apakah `--name` mengubah exit code? | **Tidak** — validasi `--name` (regex, required) menghasilkan exit 2 (USAGE) bila tak valid; scaffold yang sukses tetap exit 0. |
| 6 | Apakah `--name` berlaku untuk `create-flag --command`? | **Tidak** — `--command <cmd>` tetap memakai flag terpisah untuk menyebut command target di `COMMAND_FLAG_MATRIX`. `--name` hanya untuk entitas utama (nama flag di `create-flag`, nama command di `create-command`). |
| 7 | Apakah `--name` di `create-flag` menggantikan posisi flag name? | **Ya** — `zhi create-flag --name verbose` menggantikan `zhi create-flag verbose`. Argumen posisi lama tak lagi diterima. |
| 8 | Apakah `--name` di `create-command` menggantikan posisi command name? | **Ya** — `zhi create-command --name test` menggantikan `zhi create-command test`. |
| 9 | Apakah `--name` valid untuk flag yang sudah ada di `IMPLEMENTED_FLAGS`/`COMING_FLAGS`? | Sama dengan perilaku `create-flag` saat ini: nama sudah terdaftar → exit 0 "already registered, nothing to do" (idempotent). |

## 3. Perilaku Rinci

### 3.1 Parser

Tambah `name: string | undefined` ke `CreateCommandFlags` dan
`CreateFlagFlags`:

```ts
export interface CreateCommandFlags {
  name: string | undefined;   // --name (required)
  print: boolean;
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}

export interface CreateFlagFlags {
  name: string | undefined;   // --name (required)
  command: string | undefined;  // --command (opsional, create-flag saja)
  print: boolean;
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}
```

Parser (value-taking, single value, di `parseCreateCommandArgs` dan
`parseCreateFlagArgs`):

```ts
// --name <n>
case "--name": {
  const next = i + 1 < argv.length ? argv[i + 1] : undefined;
  if (next === undefined || next.startsWith("-")) {
    flags.unknown.push("--name");
    i += 1;
  } else {
    flags.name = next;
    i += 2;
  }
  break;
}
```

Validasi di handler (setelah parse):

```ts
// --name required
if (flags.name === undefined) {
  console.error(
    `[zhi create-command] Missing required flag: --name <n>\n` +
      `  Usage: zhi create-command --name <n> [--force] [--print] [--json] [--save]`,
  );
  return ExitCode.USAGE;
}
// --name must match NAME_RE
if (!NAME_RE.test(flags.name)) {
  console.error(
    `[zhi create-command] Invalid --name "${flags.name}" — ` +
      `must match ${NAME_RE.source}`,
  );
  return ExitCode.USAGE;
}
```

### 3.2 Argumen Posisi Lama

Argumen posisi yang tak dikenal (yang dulu adalah `<name>`) masuk
`unknown[]` → exit 2 dengan pesan:

```
[zhi create-command] Unknown option(s): test
  Usage: zhi create-command --name <n> [--force] [--print] [--json] [--save]
```

Ini membuat migrasi dari bentuk lama (`zhi create-command test`)
menjadi jelas: error message langsung menunjukkan bentuk baru.

### 3.3 `--command` di `create-flag` (tidak berubah)

`--command <cmd>` tetap flag terpisah untuk menyebut command target
di `COMMAND_FLAG_MATRIX`. `--name` tidak menggantikan `--command`
— keduanya bisa dipakai bersamaan:

```
zhi create-flag --name verbose --command test
```

Artinya: scaffold flag `verbose` dan daftarkan di
`COMMAND_FLAG_MATRIX` baris `test`.

## 4. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/cli/functions/commands/create-command.ts` | `parseCreateCommandArgs`: tambah case `--name` (value-taking, single value). Hapus parsing argumen posisi pertama sebagai `name`. Validasi: `--name` required + regex. Pesan usage diupdate: `zhi create-command --name <n>`. |
| `src/cli/functions/commands/create-flag.ts` | `parseCreateFlagArgs`: tambah case `--name` (value-taking, single value). Hapus parsing argumen posisi pertama sebagai `name`. Validasi: `--name` required + regex. Pesan usage diupdate: `zhi create-flag --name <n> [--command <cmd>]`. |
| `src/cli/types/commands/create-command.ts` | `CreateCommandFlags.name` tetap `string \| undefined` (sudah ada) — tidak berubah secara tipe. |
| `src/cli/types/commands/create-flag.ts` | `CreateFlagFlags.name` tetap `string \| undefined` (sudah ada) — tidak berubah secara tipe. |
| `src/cli/constants/shared/flags.ts` | Tambah `"name"` ke `IMPLEMENTED_FLAGS` (flag sudah di-parse oleh 2 subcommand). |
| `src/cli/constants/shared/commands.ts` | `COMMAND_FLAG_MATRIX`: tambah `{ flag: "name" }` ke baris `create-command` dan `create-flag`. |
| `docs/id/cli/proposals/commands/create-command.md` | Update §1 (contoh pemakaian), §2 #1 (nama command via `--name`), §3 (file yang dibuat), §5/§7 (DoD). |
| `docs/id/cli/proposals/commands/create-flag.md` | Update §1 (contoh pemakaian), §2 #1 (nama flag via `--name`), §3 (file yang dibuat), §5/§7 (DoD). |
| `docs/id/cli/proposals/flags/name.md` | Proposal ini. |

## 5. Keterbatasan v1

- Tidak ada `--name` di subcommand lain (`init`, `doctor`, dll.) —
  `--name` hanya relevan untuk scaffold (`create-command`,
  `create-flag`).
- Migrasi: bentuk lama (`zhi create-command <name>`,
  `zhi create-flag <name>`) **tidak didukung** — langsung exit 2
  (USAGE) dengan pesan yang menunjukkan bentuk baru. Tidak ada
  alias/deprecation path.
- `--name` tidak validasi terhadap `REMOVED_FLAGS` — validasi
  `REMOVED_FLAGS` tetap di handler `create-flag` (cek nama flag
  terhadap daftar terhapus), bukan di flag `--name` sendiri.

## 6. Arah v2

- `--name` di subcommand lain bila ada kebutuhan naming
  (mis. `zhi init --name <project>` — nama project untuk
  scaffolding).
- Deprecation path: `zhi create-command <name>` (argumen posisi)
  → warning stderr "use `--name <n>` instead" (2 rilis) →
  dihapus. v1 langsung hapus karena belum pernah released.

## 7. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi create-command --name test` scaffold command `test` | 3 file `src/cli/{functions,constants,types}/commands/test.ts` dibuat, exit 0 |
| 2 | `zhi create-flag --name verbose` scaffold flag `verbose` | 3 file `src/cli/{functions,constants,types}/flags/verbose.ts` dibuat, exit 0 |
| 3 | `zhi create-command test` (argumen posisi lama) → exit 2 | pesan `Unknown option(s): test`, exit 2 |
| 4 | `zhi create-command` (tanpa `--name`) → exit 2 | pesan `Missing required flag: --name <n>`, exit 2 |
| 5 | `zhi create-command --name 123` → exit 2 | pesan `Invalid --name "123"`, exit 2 |
| 6 | `zhi create-flag --name verbose --command test` | scaffold flag + update `COMMAND_FLAG_MATRIX` baris `test`, exit 0 |
| 7 | `zhi create-command --name test --verbose` (flag baru `verbose`) | scaffold command + scaffold flag `verbose` (auto), exit 0 |
| 8 | `tsc --noEmit` + `npm run build` (postbuild-check) hijau | build output |
