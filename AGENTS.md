# AGENTS.md — @zhisystem/zhi

## Runtime
- **Node >= 22** only (checked at startup; exit code 3 / ENV_GUARD if not met).
- ESM (`"type": "module"`). All imports use explicit `.js` extensions — required by `NodeNext` module resolution.
- No transpilation/bundler. Build = plain `tsc`. Output lands in `dist/`.

## TypeScript Rules
- `tsconfig.json`: `strict: true`, `verbatimModuleSyntax: true`, `noUncheckedIndexedAccess: true`, `exactOptionalPropertyTypes: true`, `noImplicitOverride: true`, `module: NodeNext`.
- **Zero `any`** — use `unknown` + narrowing or concrete types.
- **Zero `@ts-ignore`** — fix the type instead.
- No automatic `.cjs`/`.cts` conversion. All source files are `.ts` (ESM).
- No cross-drive symlinks in the project.

## Build & Post-build Guard
- `npm run build` → `tsc` then `scripts/postbuild-check.mjs`.
- `postbuild-check.mjs` enforces:
  - `dist/cli/index.js` exists, non-empty, and starts with `#!/usr/bin/env node`.
  - No `.cjs` or `.cts` files anywhere under `dist/`.
- Run `npm run typecheck` (`tsc --noEmit`) before committing.

## Templates & Output Isolation
- Templates (copy-only, no code execution) live in `templates/` at the repo root.
- `.output/` is the scratch directory for generated/preview artifacts — never imported or bundled.
- Templates outside `dist/` are copy-only: they must be plain data, never executable.

## Exit Codes
| Code | Constant   | Meaning                                         |
|------|------------|-------------------------------------------------|
| 0    | `OK`       | Command succeeded                               |
| 1    | `FAIL`     | Operation failed (bad state, unexpected error)  |
| 2    | `USAGE`    | Invalid/missing arguments                       |
| 3    | `ENV_GUARD`| Environment preconditions not met               |

## Repo Layout
```
src/cli/            — CLI entry point and subcommand dispatch (handlers live here,
                      one file per subcommand: audit-functions, doctor, log, scan-file)
src/functions/      — execution logic, subfolders:
                      shared/    cross-command utilities (ensure-zhi-dir, parse-flags)
                      commands/  single-command domain logic (doctor,
                                  doctor, log, scan-file)
                      flags/     flag implementations (save = --save helper)
src/constants/      — constants, subfolders:
                      shared/    cross-command (exit-codes, gitignore-entries)
                      commands/  single-command (log, scan-file)
                      flags/     flag config (folder, limit, print, save — placeholders)
src/types/          — type-only modules, subfolders:
                      shared/    cross-command (cli, gitignore)
                      commands/  single-command (ts-functions, doctor, log, ts-scan)
                      flags/     flag types (folder, limit, print, save — placeholders)
src/ai/             — domain `zhi-ai` (`@zhisystem/zhi-ai`, CLI terpisah —
                      BUKAN subcommand `zhi-cli`). Pola layout sama dgn
                      `src/cli/*`:
                      functions/commands/{init,test}.ts   (handleAiInit, handleAiTest)
                      constants/commands/{init,test}.ts
                      types/commands/{init,test}.ts
                      Modul `src/ai/*` MENGIMPOR dari `src/cli/*`
                      (ExitCode, resolverFlags, scanFiles, auditFile,
                      saveJsonFile/saveTextFile, ZhiManifest, …) —
                      jangan menduplikasi modul yang sudah ada di `src/cli/*`.
scripts/            — build guards (postbuild-check.mjs)
templates/          — copy-only data templates
.output/            — scratch output dir (gitignored)
dist/               — tsc output (gitignored)
```

**Domain `zhi-ai`** (`src/ai/`, `docs/id/ai/`): CLI terpisah
(`@zhisystem/zhi-ai`), bentuk `zhi-ai <init|test> [flags]` — 1 argumen
posisi, **tanpa** subcommand nested. Proposal: `docs/id/ai/proposals/commands/{init,test}.md`.
Domain terdaftar di `DOMAINS` (`src/cli/functions/commands/health.ts`: `["cli", "ai"]`)
agar `zhi health` tak menandai folder domain sebagai tak dikenal.

**File placement rule** (full mapping & rationale: `docs/id/cli/proposals/src-structure.md`):
- `shared/` — modules imported by **≥2 different subcommands**.
- `commands/` — modules that belong to **exactly one** subcommand. Base name
  must be **identical** to a file in `cli/commands/` (e.g.
  `functions/commands/doctor.ts` ↔ `cli/commands/doctor.ts`). Modules whose
  base name is NOT 1:1 with any `cli/commands/` file go in `shared/` instead
  (e.g. `functions/shared/audit-rules.ts` + `audit-targets.ts` belong to
  `zhi-cli ts-functions` but are not named `ts-functions`, so they live in
  `shared/` per Fix #13).
- `flags/` — modules that implement behaviour owned by a **flag**, one file
  per flag proposal in `docs/id/cli/proposals/flags/<base-name>.md` (e.g. `functions/flags/save.ts`
  implements `--save`, matching `docs/id/cli/proposals/flags/save.md`). A flag file is valid
  only if that proposal exists.
- One-command-only logic must NOT live in `shared/` — move it to the matching
  `commands/`/`flags/` module. `shared/` may import from `commands/`/`flags/`
  data (types/constants) but never from `functions/commands/` (domain logic).

