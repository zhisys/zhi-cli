# Proposal: `--help`

> Status: **TERIMPLEMENTASI** (2026-12-24, Fix #49) — flag module
> `src/ai/functions/flags/help.ts` (tipis, mendelegasikan ke master
> `src/cli/functions/shared/help.ts` dengan `AI_HELP_OPTIONS`), gate di
> `src/ai/index.ts`.
>
> Live: `zhi-ai` (tanpa arg) / `--help` / `-h` / `help` /
> `help <action>` / `help --<flag>` / `help <action> --<flag>` /
> `<action> --help` / `<action> -h` — hanya mencetak bantuan lalu
> **skip aksi** (`init`/`test` tidak dijalankan), exit 0. Format &
> sumber data: `AI_COMMAND_FLAG_MATRIX` (`src/ai/constants/shared/command-flag-matrix.ts`).
