# Proposal: `--json` — Compact JSON Output Flag

> Status: **TERIMPLEMENTASI** (Fix #34, 2026-12-23) — alias dari `--print` v2.
> Dibuat: 2026-12-23.

## 1. Konteks

`--print` v2 (Fix #34) sudah menghasilkan **compact single-line JSON** ke stdout.
`--json` adalah **alias eksplisit** dari `--print`: keduanya menghasilkan data
JSON yang sama (compact, `JSON.stringify(data)` tanpa indent) berdasarkan data
yang sama — data yang `--print` hasilkan.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apa beda `--json` dengan `--print`? | **Tidak ada** — `--json` adalah alias `--print` (v2, compact single-line). Keduanya bisa dipakai bergantian; `if (print || json)` di handler. |
| 2 | Format output? | **Compact single-line JSON** (`JSON.stringify(data)`) — persis sama dengan `--print` v2. |
| 3 | Flag global atau per-subcommand? | **Per-subcommand**, sama dengan `--print`/`--save` (bukan flag global). |
| 4 | Command mana yang punya `--json`? | Semua command yang punya `--print`: `log`, `ts-functions`, `ts-scan`, `doctor`, `health`, `init`, `ai`, `create-command`, `create-flag`. |
| 5 | Apakah `--json` mengubah exit code? | **Tidak** — sama dengan `--print` (exit code mencerminkan hasil command, bukan mode output). |
| 6 | Bisa digabung dengan `--print`/`--save`? | **Ya** — `--json` mengontrol stdout, `--save` mengontrol file (`.txt`); `--json --save` = compact JSON ke stdout + `.txt` compact ke `.output/`. |

## 3. Implementasi

- `src/constants/shared/flags.ts` — `"json"` masuk `IMPLEMENTED_FLAGS`.
- `src/functions/flags/json.ts`, `src/types/flags/json.ts`, `src/constants/flags/json.ts` — placeholder modul sesuai `src-structure.md` §2.
- Semua 9 command: parser menerima `--json`; handler `if (flags.print || flags.json)` → `console.log(JSON.stringify(data))`.

## 4. Definition of Done

| # | Kriteria | Verifikasi |
|---|---|---|
| 1 | `zhi ts-scan --json` → compact single-line JSON | ✅ verified (Fix #34) |
| 2 | `zhi doctor --json --save` → `.output/doctor.txt` compact | ✅ verified (Fix #34) |
| 3 | `zhi health --json`, `zhi log --json`, `zhi init --json` → compact | ✅ verified (Fix #34) |
| 4 | `zhi ts-functions --json --folder src/functions` → compact + `.output/ts-functions_src_functions.txt` | ✅ verified (Fix #34) |
