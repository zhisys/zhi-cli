# CONTEXT.md — @zhisystem/zhi-cli

## Status: Bootstrapped (2026-12-21)

## What exists
| File | Role |
|------|------|
| `package.json` | `@zhisystem/zhi-cli`, ESM, Node ≥ 22, `bin: zhi`, `files: [dist, templates, README, LICENSE]`, scripts: `typecheck` / `build` / `test` |
| `tsconfig.json` | NodeNext/ESM, strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes + verbatimModuleSyntax, rootDir `src` → outDir `dist` |
| `.gitignore` | `node_modules/`, `dist/`, `.output/` |
| `scripts/postbuild-check.mjs` | Verifies `dist/cli/index.js` exists, non-empty, has shebang; no `.cjs`/`.cts` under `dist/` |
| `src/constants/exit-codes.ts` | `ExitCode` const: 0 OK / 1 FAIL / 2 USAGE / 3 ENV_GUARD |
| `src/cli/index.ts` | Shebang entry; dispatches commands; strict `.js` relative imports |
| `src/functions/parse-flags.ts` | Pure `parseFlags()` — top-level flag parsing, no I/O |
| `src/types/cli.ts` | `CliFlags` interface — type-only module |
| `AGENTS.md` | Agent conventions: Node ≥ 22, no `any`/`@ts-ignore`, copy-only templates, exit codes 0–3, `.output/` isolation |

## Dependencies
- `zod` v4 (runtime)
- `@types/node` ^22, `typescript` ^5.7 (dev)

## Next Steps
- Add subcommand modules under `src/cli/` (each exports a `run` function returning `Promise<ExitCode>`).
- Add test runner (currently `test` is a no-op placeholder).
- Create `templates/` directory when first copy-only template is added.
- Add `README.md` and `LICENSE` (already listed in `files`).
