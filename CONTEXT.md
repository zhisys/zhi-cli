# CONTEXT.md — @zhisystem/zhi-cli

## Status: Reorganized (2026-12-22)

## What exists
| File / Folder | Role |
|---|---|
| `package.json` | `@zhisystem/zhi-cli`, ESM, Node ≥ 22, `bin: zhi`, `files: [dist, templates, README, LICENSE]`, scripts: `typecheck` / `build` / `test` |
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
    audit-functions.ts  zhi audit:functions
    doctor.ts           zhi doctor
    log.ts              zhi log
    scan-file.ts        zhi scan:file

src/functions/
  shared/               cross-command utilities (≥2 subcommands)
    ensure-zhi-dir.ts   findProjectRoot, ensureZhiDir
    parse-flags.ts      global flag parser
  commands/             single-command domain logic
    audit-rules.ts      auditFile() — rule engine for audit:functions
    audit-targets.ts    resolveAuditTargets() — input validation
    doctor.ts           runDoctorChecks() + all individual checks
    log.ts              appendLog, readLog, clearLog, readLast, readSince
    scan-file.ts        scanFiles, extractSymbols
  flags/                flag-owned behaviour (must match docs/id/proposals/flags/<name>.md)
    save.ts             saveJsonFile, ensureOutputDir (--save helper)
    folder.ts / limit.ts / print.ts   placeholders (no implementation yet)

src/constants/
  shared/               cross-command constants
    exit-codes.ts       ExitCode (OK/FAIL/USAGE/ENV_GUARD)
    gitignore-entries.ts
  commands/             single-command constants
    log.ts              LOG_MAX_ENTRIES, LOG_DEFAULT_LIMIT
    scan-file.ts        DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER, SCAN_IGNORED_*
    doctor.ts           placeholder
  flags/                flag config placeholders (folder/limit/print/save)

src/types/
  shared/               cross-command types
    cli.ts              CliFlags
    gitignore.ts        GitignoreSpec
  commands/             single-command types
    audit-functions.ts  AuditStatus, AuditDetail, AuditFunctionFinding, …
    doctor.ts           DoctorStatus, DoctorCheck, DoctorFlags
    log.ts              LogEntry, LogSubFlags
    scan-file.ts        ScanOptions, ScanResult, ScannedSymbol*, …
  flags/                flag type placeholders (folder/limit/print/save)
```

## Placement rule (summary — full version: `docs/id/proposals/src-structure.md`)
- **`shared/`** — module is imported by ≥2 *different* subcommands.
- **`commands/<name>.ts`** — module belongs to exactly one subcommand;
  `<name>` must derive from the command (`doctor.ts`, `scan-file.ts`,
  `audit-rules.ts`/`audit-targets.ts` for `audit:functions`).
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
