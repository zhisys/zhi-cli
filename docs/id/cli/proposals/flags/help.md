# Proposal: `--help` / `-h` — Tampilkan Bantuan

> Status: **TERIMPLEMENTASI v2** (2026-12-24, Fix #48–#49) — master
> generator `src/cli/functions/shared/help.ts`, flag module
> `src/cli/functions/flags/help.ts` (dipakai `src/ai/functions/flags/help.ts`
> dengan `AI_HELP_OPTIONS`), dan gate di `src/cli/index.ts` /
> `src/ai/index.ts`.
>
> Live: `zhi-cli` / `--help` / `-h` / `help` / `help <command>` /
> `help --<flag>` / `help <command> --<flag>` / `--help <command>` /
> `<command> --help` / `<command> -h` — semuanya hanya mencetak bantuan
> lalu **skip aksi** command (exit 0, handler tidak dijalankan).
> Sama untuk `zhi-ai` (`init --help`, `help test`, `help --folder`, …).
>
> Dibuat: 2026-12-22. Diperbarui: 2026-12-24.

## 1. Konteks

`zhi` memiliki perilaku help bawaan di `src/cli/index.ts`:

- `zhi` (tanpa argumen) → cetak daftar semua command + deskripsi, exit `OK`.
- `zhi help` → sama dengan `zhi` (tanpa argumen).
- `zhi --help` / `zhi -h` → sama dengan `zhi help` (global help).
- `zhi help <command>` → cetak help spesifik `<command>` dari
  `COMMAND_FLAG_MATRIX`, exit `OK`.

**Yang belum ada:** `zhi <command> --help` atau `zhi <command> -h`
— tidak ada handler subcommand yang parse flag ini; saat ini masuk
`unknown` → exit `USAGE` (2). Proposal ini mendokumentasikan kontrak
v1 dan menetapkan arah v2.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apakah `--help` flag **global** atau **per-subcommand**? | **Global** (v1) — terdaftar di `GLOBAL_FLAGS` (`parse-flags.ts`); valid di posisi global (sebelum subcommand). Tidak di-pertanggungjawabkan oleh parser subcommand — `zhi ts-scan --help` → "Unknown option" error. |
| 2 | Apakah `--help` mengubah **exit code**? | **Tidak** untuk help yang dicetak — exit `OK` (0). Help tidak dicetak bila flag tak dikenal → `USAGE` (2). |
| 3 | Help dicetak ke mana? | **Stdout** — stderr tidak berubah. |
| 4 | Apa alias pendek? | `-h` — perilaku identik dengan `--help`. |
| 5 | Apakah `zhi help <command>` memvalidasi nama command? | **Tidak** — `zhi help foo` → `No help found for command "foo".` exit `OK` (bukan `USAGE`). Help adalah alat bantu, bukan validator. |
| 6 | Apakah `zhi help <command>` menampilkan flag tak diimplementasi? | **Ya** — `COMMAND_FLAG_MATRIX` menampilkan entry `flag: null` sebagai bullet `– <note>`; entry `comingFlag` juga ditampilkan dengan anotasi `[coming: …]`. |

## 3. Kenapa Global-Only di v1

`--help` di v1 hanya ditangani di lapis global (`src/cli/index.ts`)
dengan alasan:

1. **Satu sumber kebenaran** — `COMMAND_FLAG_MATRIX` di
   `src/constants/shared/commands.ts` sudah berisi deskripsi + flags
   per command; `zhi help <command>` langsung membacanya tanpa perlu
   memanggil handler.
2. **Tidak ada duplikasi parser** — bila tiap handler parse `--help`
   sendiri, perilaku help bisa drift antar command; v1 memilih satu
   titik entry (`printHelp(command?)`).
3. **Konsisten dengan dispatch strategy** — `src/cli/index.ts`
   mendefinisikan: semua flag sebelum subcommand divalidasi via
   `parseFlags()`; handler menerima argumen setelah subcommand
   tanpa validasi global.

## 4. Perilaku Rinci

### Help Global (v1 — Live)

| Perintah | Hasil | Exit |
|---|---|---|
| `zhi` (tanpa argumen) | Daftar semua command + deskripsi singkat | `OK` |
| `zhi help` | Sama dengan `zhi` | `OK` |
| `zhi --help` | Sama dengan `zhi help` | `OK` |
| `zhi -h` | Sama dengan `zhi help` | `OK` |
| `zhi help <command>` | Help spesifik `<command>` dari `COMMAND_FLAG_MATRIX` | `OK` |
| `zhi help <command-tak-dikenal>` | `No help found for command "<name>".` | `OK` |

### Help per-Subcommand (v2 — Belum)

| Perintah | Hasil saat ini (v1) | Hasil v2 |
|---|---|---|
| `zhi ts-scan --help` | `Unknown option(s): --help` → `USAGE` (2) | Cetak help ts-scan, exit `OK` |
| `zhi ts-scan -h` | `Unknown option(s): -h` → `USAGE` (2) | Cetak help ts-scan, exit `OK` |
| `zhi doctor --help` | `Unknown option(s): --help` → `USAGE` (2) | Cetak help doctor, exit `OK` |
| `zhi ts-functions --folder src --help` | `Unknown option(s): --help` → `USAGE` (2) | Cetak help ts-functions, exit `OK` |

## 5. Dampak Implementasi v2

Untuk mengimplementasikan help per-subcommand:

| File | Aksi |
|---|---|
| Tiap handler `src/functions/commands/*` | Tambah `case "--help"` / `case "-h"` di parser lokal; panggil `printHelp(commandName)` dari `src/cli/index.ts` (ekspor fungsi), kembalikan `ExitCode.OK`. |
| `src/cli/index.ts` | Ekspor `printHelp` (atau wrapper) agar handler bisa memanggilnya; tetap handle `zhi --help` / `zhi help` di lapis global. |
| `src/constants/shared/commands.ts` | Tidak berubah — `COMMAND_FLAG_MATRIX` sudah cukup. |

Alternatif desain v2: tiap handler memuat help string sendiri
(duplikasi), atau `printHelp` di-ekspor dari modul terpisah
(`src/functions/shared/help.ts`) — pilih yang lebih sedikit duplikasi.

## 6. Keterbatasan v1

- `zhi <command> --help` → "Unknown option" error (bukan help).
- Tidak ada flag `--help <flag>` untuk menjelaskan satu flag spesifik.
- Help tidak bisa di-nonaktifkan.

## 7. Arah v2

- `zhi <command> --help` / `zhi <command> -h` → help per-command
  (diimplementasikan di parser lokal tiap handler).
- `zhi help --folder` → jelaskan satu flag spesifik
  (baca dari `docs/id/proposals/flags/<flag>.md`).
- `zhi help --json` → output help dalam format JSON (untuk agen).

> **Catatan:** Command baru yang di-scaffold via `zhi create-command`
> (`docs/id/proposals/commands/create/command.md`) mengikuti kontrak help dokumen
> ini: bila command baru mendukung `--help`/`-h` (flag terdaftar di
> `COMMAND_FLAG_MATRIX`), perilaku help-nya mengikuti v1 (global-only)
> atau v2 (per-subcommand, tergantung state implementasi saat itu).

## 8. Definition of Done

**v1 (sudah terpenuhi):**
- `zhi` → daftar command, exit `OK`.
- `zhi help` → sama.
- `zhi --help` / `zhi -h` → sama.
- `zhi help ts-scan` → help ts-scan dari `COMMAND_FLAG_MATRIX`, exit `OK`.
- `zhi help foo` → `No help found for command "foo".`, exit `OK`.
- `tsc --noEmit` + `npm run build` hijau.

**v2 (belum):**
- `zhi ts-scan --help` → help ts-scan, exit `OK`.
- `zhi ts-scan -h` → sama.
- `zhi ts-functions --folder src --help` → help ts-functions, exit `OK`.
