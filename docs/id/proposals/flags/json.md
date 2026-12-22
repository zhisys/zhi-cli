# Proposal: `--json` — Compact JSON Output Flag

> Status: **TERIMPLEMENTASI** (Fix #34, 2026-12-23) — alias dari `--print` v2.
> Diupdate: 2026-12-23 (Fix #35 — v3: `--json` **bukan** alias lagi —
> `--print` = teks P1 untuk LLM; `--json` = satu-satunya sumber JSON compact,
> dan menentukan ekstensi `.json` pada `--save`).
> Dibuat: 2026-12-23.

## 1. Konteks

**v2 (Fix #34):** `--print` menghasilkan compact single-line JSON dan `--json`
adalah aliasnya. **v3 (Fix #35):** kontrak dipisah — `--print` menghasilkan
**teks P1 (fokus LLM)**; `--json` menghasilkan **JSON compact** dan menjadi
satu-satunya flag yang meminta JSON. Bila keduanya diberikan
(`--print --json`), JSON menang (flag format eksplisit). `--save` mengikuti
format: `--json` → `.json`, `--print`/default → `.txt`.

## 2. Keputusan Desain

| # | Pertanyaan | Keputusan |
|---|---|---|
| 1 | Apa beda `--json` dengan `--print`? | **v2 (Fix #34):** tidak ada — alias. **v3 (Fix #35):** `--print` = teks P1 (LLM), `--json` = JSON compact. Bila keduanya diberikan, `--json` menang. |
| 2 | Format output? | **Compact single-line JSON** (`JSON.stringify(data)`). `--save` dengan `--json` → `.output/<name>.json` (kompak). `--print --save` → `.txt` (teks P1). |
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
