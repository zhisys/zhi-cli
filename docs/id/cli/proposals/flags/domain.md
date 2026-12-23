# Proposal: `--domain` — Pemilih Domain Scaffold (pemisah folder `cli`, `ai` di `src/`)

> Status: **TERIMPLEMENTASI** (2026-12-24) — `zhi create-command --domain` &
> `zhi create-flag --domain`.
> Dibuat: 2026-12-24.
> Domain: `create-command` & `create-flag` (scaffold command/flag/flag baru).
> Terkait: `docs/id/cli/proposals/flags/name.md`,
> `docs/id/ai/proposals/commands/{init,test}.md`, Fix #40–#42
> (pemisahan domain `zhi-ai` ke `src/ai/*`), `DOMAINS` di
> `src/cli/functions/commands/health.ts`.

## 1. Konteks

Domain `zhi-ai` (Fix #40–#42) memperkenalkan pola folder `src/{domain}/*`
di samping `src/cli/*`:

```
src/
├── cli/
│   ├── constants/{shared,commands,flags}/
│   ├── functions/{shared,commands,flags}/
│   └── types/{shared,commands,flags}/
└── ai/
    ├── constants/commands/{init,test}.ts
    ├── functions/commands/{init,test}.ts
    └── types/commands/{init,test}.ts
```

Namun `zhi create-command` dan `zhi create-flag` (Fix #12, #26, #33, #38)
masih me-scaffold **ke `src/cli/*` secara hard-coded** — contoh:
`src/cli/functions/flags/<name>.ts` di `create-flag.ts` baris 325–328.
Begitu user ingin scaffold command/flag untuk domain `zhi-ai`, ia harus
menulis file secara manual: tak ada cara CLI untuk mengarahkan scaffold ke
domain yang benar.

Flag `--domain <d>` mengisi celah ini: pemilih domain scaffold. Nilai
`cli` (default) = perilaku saat ini; nilai `ai` = scaffold ke
`src/ai/*` + `docs/id/ai/proposals/*`. Daftar domain valid bersumber dari
konstanta `DOMAINS = ["cli", "ai"]` di `health.ts` (Fix #42) — satu sumber
kebenaran, tidak diduplikasi.

**Default: `cli`** — `zhi create-command --name test` tanpa `--domain`
tetap menarget `src/cli/*` (kompatibel dengan seluruh riwayat
implementasi; tidak ada migrasi).

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--domain` flag **global** atau **per-subcommand**? | **Per-subcommand** — hanya `zhi create-command` & `zhi create-flag` saat ini. Subcommand lain (scan, audit, dsb.) tak butuh pemilih domain. |
| 2 | Apakah `--domain` **value-taking**? | **Ya** — `--domain <d>`; nilai valid = keanggotaan `DOMAINS` (untuk saat ini: `cli`, `ai`). Nilai kosong/missing → default `cli`. Nilai di luar daftar → exit 2 (USAGE). |
| 3 | Default bila `--domain` tidak diberikan? | `cli` — perilaku scaffold saat ini tak berubah. |
| 4 | Apakah `--domain` menggantikan argumen posisi / flag lain? | **Tidak** — orthogonal dengan `--name`, `--command` (flag `create-flag`), `--force`, `--print`, `--json`, `--save`. |
| 5 | Path yang ditarget untuk domain `ai`? | `docs/id/ai/proposals/{flags,commands}/<name>.md` dan `src/ai/{constants,functions,types}/{commands,flags}/<name>.ts` — mirroring pola `src/cli/*` (AGENTS.md: domain `zhi-ai` mengikuti bentuk layout yang sama). |
| 6 | Path yang ditarget untuk domain `cli` (default)? | Tidak berubah dari implementasi saat ini: `docs/id/cli/proposals/{flags,commands}/<name>.md` dan `src/cli/{constants,functions,types}/{commands,flags}/<name>.ts`. |
| 7 | Apakah registry update (`updateFlagsTs` / `updateCommandsTs`) ikut berubah untuk domain `ai`? | **Tidak** — registry `IMPLEMENTED_FLAGS`/`COMMAND_BASE_NAMES` dsb. tetap di `src/cli/constants/shared/*` (single source of truth lintas domain; `src/ai/*` mengimpor dari `src/cli/*`, tidak menduplikasi — aturan `zhi-ai`, Fix #40–#42). Hanya **lokasi file scaffold** yang berubah, bukan registry. |
| 8 | Apakah validasi nilai `--domain` memakai regex atau membership? | **Membership terhadap `DOMAINS`** — `DOMAINS` adalah daftar domain terdaftar (health `layout-no-unknown` memakai daftar itu). Regex tak perlu: nilai bebas string, valid = ada di `DOMAINS`, selain itu → exit 2 (USAGE). |
| 9 | Apakah `--domain` berlaku untuk `create-flag --command <cmd>`? | **Ya, orthogonal** — `zhi create-flag --name verbose --command test --domain ai` artinya: scaffold flag `verbose` ke `src/ai/*` **dan** daftarkan di `COMMAND_FLAG_MATRIX` baris `test` (domain tak mengubah target baris command). |
| 10 | Apakah `--domain` mengubah exit code? | **Tidak** — validasi membership menghasilkan exit 2 (USAGE) bila nilai di luar `DOMAINS`; scaffold sukses tetap exit 0. |

## 3. Perilaku Rinci

### 3.1 Parser & Validasi

Tambah `domain: string | undefined` ke `CreateCommandFlags`
dan `CreateFlagFlags`:

```ts
export interface CreateCommandFlags {
  name: string | undefined;
  domain: string | undefined;   // --domain (opsional; default "cli")
  print: boolean;
  json: boolean;
  save: boolean;
  force: boolean;
  unknown: string[];
}
```

Tambah `"domain"` ke `VALUE_FLAGS` di
`src/cli/constants/shared/flags.ts` (flag sudah masuk
`IMPLEMENTED_FLAGS` sejak Fix #38 — hanya perlu masuk daftar value flags
supaya `resolverFlags` me-parse nilainya).

Handler memvalidasi nilai terhadap `DOMAINS`:

```ts
const domain = flags.domain ?? "cli";
if (!(DOMAINS as readonly string[]).includes(domain)) {
  console.error(
    `[zhi create-flag] Invalid --domain "${domain}" — ` +
      `must be one of: ${DOMAINS.join(", ")}`,
  );
  return ExitCode.USAGE;
}
```

### 3.2 Path Target per Domain

Substitusi `cli` → `{domain}` pada path relatif di `create-flag.ts`
(sama untuk `create-command.ts`):

| Domain | Proposal doc | Functions placeholder | Constants placeholder | Types placeholder |
|--------|--------------|----------------------|----------------------|-------------------|
| `cli`  | `docs/id/cli/proposals/flags/<n>.md` | `src/cli/functions/flags/<n>.ts` | `src/cli/constants/flags/<n>.ts` | `src/cli/types/flags/<n>.ts` |
| `ai`   | `docs/id/ai/proposals/flags/<n>.md`  | `src/ai/functions/flags/<n>.ts`  | `src/ai/constants/flags/<n>.ts`  | `src/ai/types/flags/<n>.ts`  |

`create-command` identik dengan `flags/` → `commands/`:

| Domain | Proposal doc | Functions | Constants | Types |
|--------|--------------|-----------|-----------|-------|
| `cli`  | `docs/id/cli/proposals/commands/<n>.md` | `src/cli/functions/commands/<n>.ts` | `src/cli/constants/commands/<n>.ts` | `src/cli/types/commands/<n>.ts` |
| `ai`   | `docs/id/ai/proposals/commands/<n>.md`  | `src/ai/functions/commands/<n>.ts`  | `src/ai/constants/commands/<n>.ts`  | `src/ai/types/commands/<n>.ts`  |

Registry (`updateFlagsTs` / `updateCommandsTs`) **tetap** menarget
`src/cli/constants/shared/{flags,commands}.ts` untuk **semua** domain
(keputusan #7) — tidak ada partisi registry per domain.

### 3.3 Contoh Pemakaian

```
# default (cli) — tak ada --domain
zhi create-flag --name verbose
# → docs/id/cli/proposals/flags/verbose.md, src/cli/*/flags/verbose.ts

# domain eksplisit cli — ekuivalen
zhi create-flag --name verbose --domain cli

# domain ai
zhi create-flag --name verbose --domain ai
# → docs/id/ai/proposals/flags/verbose.md, src/ai/*/flags/verbose.ts

# command untuk domain ai
zhi create-command --name init --domain ai
# → docs/id/ai/proposals/commands/init.md, src/ai/*/commands/init.ts

# nilai tak valid
zhi create-flag --name verbose --domain core
# → exit 2 (USAGE): "Invalid --domain \"core\" — must be one of: cli, ai"
```

## 4. Dampak terhadap Kode yang Sudah Ada

| File | Aksi |
|---|---|
| `src/cli/constants/shared/flags.ts` | Tambah `"domain"` ke `VALUE_FLAGS` (sudah di `IMPLEMENTED_FLAGS`). |
| `src/cli/types/commands/create-command.ts` | Tambah `domain: string \| undefined` ke `CreateCommandFlags`. |
| `src/cli/types/commands/create-flag.ts` | Tambah `domain: string \| undefined` ke `CreateFlagFlags`. |
| `src/cli/functions/commands/create-command.ts` | `parseCreateCommandArgs`: ambil `values.domain`. Validasi membership `DOMAINS`. Substitusi `cli` → `{domain}` pada `files[]` (4 path) — registry update **tidak** berubah. |
| `src/cli/functions/commands/create-flag.ts` | Sama untuk `parseCreateFlagArgs` + 4 path scaffold. |
| `docs/id/cli/proposals/commands/create/command.md` | Update §3 (path scaffold per domain) + contoh pemakaian §1. |
| `docs/id/cli/proposals/commands/create/flag.md` | Update §3 (path scaffold per domain) + contoh pemakaian §1. |
| Proposal ini | `docs/id/cli/proposals/flags/domain.md`. |

`DOMAINS` diimpor dari `src/cli/functions/commands/health.ts`
(`import { DOMAINS } from "./health.js"`). Bila `health.ts` beresiko jadi
siklus dependensi (health mengaudit semua modul), alternatif: pindahkan
`DOMAINS` ke `src/cli/constants/shared/` (mis. `constants/shared/domains.ts`)
dan re-ekspor dari `health.ts` untuk menjaga `layout-no-unknown` tetap hijau.
Pilih yang bersih saat implementasi.

## 5. Keterbatasan v1

- Hanya 2 domain terdaftar (`cli`, `ai`) — domain baru = tambah ke
  `DOMAINS` (health.ts / constants), tidak perlu ubah scaffold
  (path substitusi bersifat generik: `src/{domain}/*`).
- Registry update tak partisi per domain (keputusan #7) — bila domain `ai`
  kelak punya registry sendiri (`src/ai/constants/shared/flags.ts`),
  periksa ulang.
- Tidak ada `--domain` di subcommand lain (`init`, `doctor`, scan, dsb.)
  — hanya `create-command` & `create-flag`.

## 6. Arah v2

- `--domain` di subcommand lain bila ada kebutuhan (mis.
  `zhi create-file --domain ai` bila ada subcommand baru).
- Partisi registry per domain (bila domain `ai` butuh
  `IMPLEMENTED_FLAGS` sendiri).
- Validasi domain = folder fisik ada (cek `fs.existsSync(src/{domain}/)`)
  sebelum scaffold.

## 7. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi create-flag --name verbose` (tanpa `--domain`) scaffold ke `src/cli/*` | 4 file `src/cli/{functions,constants,types}/flags/verbose.ts` + `docs/id/cli/proposals/flags/verbose.md`, exit 0 — **tidak berubah** dari implementasi saat ini |
| 2 | `zhi create-flag --name verbose --domain ai` scaffold ke `src/ai/*` | 4 file di `src/ai/*` + `docs/id/ai/proposals/flags/verbose.md`, exit 0 |
| 3 | `zhi create-command --name init --domain ai` scaffold ke `src/ai/*` | 3 file `src/ai/{functions,constants,types}/commands/init.ts` + doc, exit 0 |
| 4 | `zhi create-flag --name x --domain core` → exit 2 (USAGE) | pesan `Invalid --domain "core" — must be one of: cli, ai`, exit 2 |
| 5 | Registry tak berubah untuk domain `ai` | `IMPLEMENTED_FLAGS`/`COMMAND_BASE_NAMES` tetap di `src/cli/constants/shared/*`, entry tercatat meski domain `ai` |
| 6 | `tsc --noEmit` + `npm run build` (postbuild-check) hijau | build output |
