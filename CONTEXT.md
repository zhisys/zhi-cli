# CONTEXT.md — @zhisystem/zhi

## Status: Reorganized (2026-12-22) · Renamed bin `zhi` → `zhi-cli` (2026-12-23)

## What exists
| File / Folder | Role |
|---|---|
| `package.json` | `@zhisystem/zhi`, ESM, Node ≥ 22, `bin: zhi-cli`, `files: [dist, templates, README, LICENSE]`, scripts: `typecheck` / `build` / `test` |
| `tsconfig.json` | NodeNext/ESM, strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes + verbatimModuleSyntax, rootDir `src` → outDir `dist` |
| `.gitignore` | `node_modules/`, `dist/`, `.output/`, `.zhi/`, `*.log`, `.env` |
| `scripts/postbuild-check.mjs` | Verifies `dist/cli/index.js` exists, non-empty, has shebang; no `.cjs`/`.cts` under `dist/` |
| `AGENTS.md` | Agent conventions: Node ≥ 22, no `any`/`@ts-ignore`, copy-only templates, exit codes 0–3, `.output/` isolation, file placement rules |
| `docs/id/` | Design docs in Indonesian: `handoffs/` (sticky notes) + `proposals/` (command specs, flag proposals, `src-structure.md` module placement rule) |

## `src/` layout (per `docs/id/proposals/src-structure.md`)
```
src/cli/
  index.ts              entry point + dispatch
  commands/             one file per subcommand
    ts-functions.ts     zhi-cli ts-functions
    doctor.ts           zhi-cli doctor
    log.ts              zhi-cli log
    ts-scan.ts          zhi-cli ts-scan

src/functions/
  shared/               cross-command utilities (≥2 subcommands)
    ensure-zhi-dir.ts   findProjectRoot, ensureZhiDir
    parse-flags.ts      global flag parser
  commands/             single-command domain logic
    ts-functions.ts     auditFile() — rule engine for ts-functions
    doctor.ts           runDoctorChecks() + all individual checks
    log.ts              appendLog, readLog, clearLog, readLast, readSince
    ts-scan.ts          scanFiles, extractSymbols
  flags/                flag-owned behaviour (must match docs/id/proposals/flags/<name>.md)
    save.ts             saveJsonFile, ensureOutputDir (--save helper)
    folder.ts / limit.ts / print.ts   placeholders (no implementation yet)

src/constants/
  shared/               cross-command constants
    exit-codes.ts       ExitCode (OK/FAIL/USAGE/ENV_GUARD)
    gitignore-entries.ts
  commands/             single-command constants
    log.ts              LOG_MAX_ENTRIES, LOG_DEFAULT_LIMIT
    ts-scan.ts          DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER, SCAN_IGNORED_*
    doctor.ts           placeholder
  flags/                flag config placeholders (folder/limit/print/save)

src/types/
  shared/               cross-command types
    cli.ts              CliFlags
    gitignore.ts        GitignoreSpec
  commands/             single-command types
    ts-functions.ts     AuditStatus, AuditDetail, AuditFunctionFinding, …
    doctor.ts           DoctorStatus, DoctorCheck, DoctorFlags
    log.ts              LogEntry, LogSubFlags
    ts-scan.ts          ScanOptions, ScanResult, ScannedSymbol*, …
  flags/                flag type placeholders (folder/limit/print/save)
```

### `src/ai/` — domain `zhi-ai` (`@zhisystem/zhi-ai`, CLI terpisah)

Domain `zhi-ai` **bukan** subcommand `zhi-cli` — bentuk CLI target
`zhi-ai <init|test>` (1 argumen posisi, tanpa subcommand nested).
Layout mengikuti pola `src/cli/*` dan **mengimpor** modul `src/cli/*`,
bukan menduplikasi (properti `docs/id/ai/proposals/commands/{init,test}.md`):

```
src/ai/
  functions/commands/
    init.ts             handleAiInit, parseAiInitArgs  (zhi-ai init)
    test.ts             handleAiTest, parseAiTestArgs   (zhi-ai test)
  constants/commands/
    init.ts             AI_DEFAULT_FOLDER, AI_API_KEY_ENV, AI_ENVELOPE_VERSION, …
    test.ts             AI_LLM_ECHO_* (prompt, max_tokens, timeout), AI_TEST_CHECK_NAMES
  types/commands/
    init.ts             AiSetupStep, AiSetupResult, AiContextPayload, AiState, …
    test.ts             re-ekspor tipe test (AiTestCheck, AiTestResult, …)
```

Folder domain `ai` terdaftar di `DOMAIN_FOLDERS` (`src/cli/functions/commands/health.ts`)
agar `zhi health` `layout-no-unknown` tak menandai `src/ai/` sebagai folder tak dikenal.

## Placement rule (summary — full version: `docs/id/proposals/src-structure.md`)
- **`shared/`** — module is imported by ≥2 *different* subcommands.
- **`commands/<name>.ts`** — module belongs to exactly one subcommand;
  `<name>` must derive from the command (`doctor.ts`, `ts-scan.ts`).
- **`flags/<name>.ts`** — module implements behaviour owned by a flag;
  a file is valid **only** if `docs/id/proposals/flags/<name>.md` exists.
- `shared/` may import types/constants from `commands/`/`flags/`
  but must **never** import execution logic from `functions/commands/`.

## Dependencies
- `zod` v4 (runtime)
- `@types/node` ^22, `typescript` ^5.7 (dev)

## Next Steps
- `functions/flags/folder.ts`, `limit.ts`, `print.ts` and
  `constants/flags/*`, `types/flags/*` are still JSDoc placeholders —
  implement when the corresponding flag proposal is ready.
- Add test runner (currently `test` is a no-op placeholder).
- Add `README.md` and `LICENSE` (already listed in `files`).
