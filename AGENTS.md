# AGENTS.md — @zhisystem/zhi-cli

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
src/cli/            — CLI entry point and subcommand dispatch
src/constants/      — shared constants (exit codes, config defaults)
                      subfolders: shared/ · commands/ (empty, 1:1 rule) · flags/ (empty, proposal rule)
src/functions/      — pure utility functions (no I/O, no state)
                      subfolders: shared/ (incl. parse-flags.ts) · commands/ (empty, 1:1 rule) · flags/ (empty, proposal rule)
src/types/          — type-only modules (interfaces & type aliases, no runtime code)
                      subfolders: shared/ · commands/ (empty, 1:1 rule) · flags/ (empty, proposal rule)
scripts/            — build guards (postbuild-check.mjs)
templates/          — copy-only data templates
.output/            — scratch output dir (gitignored)
dist/               — tsc output (gitignored)
```

**File placement rule** (see `docs/id/src-structure.md` for full mapping):
- `{functions|constants|types}/commands/` — only for files whose base name
  (without `.ts`) exactly matches a file in `cli/commands/` (1:1 mapping).
  Empty at present; all current files live in `shared/`.
- `{functions|constants|types}/shared/` — shared utilities and domain logic
  used by ≥2 subcommands.
- `{functions|constants|types}/flags/` — only for files that have a
  proposal at `docs/id/flags/<base-name>.md` (1:1 with the flag proposal).
  Empty at present; `parse-flags.ts` stays in `functions/shared/`.
