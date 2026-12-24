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
src/<domain>/            — folder domain; saat ini hanya `cli` dan `ai`
                           (`DOMAINS = ["cli", "ai"]` di
                           `src/cli/functions/flags/health.ts`)
    index.ts             — entry point + dispatch (`src/cli/index.ts`,
                           `src/ai/index.ts`)
    constants/           — WAJIB ADA; hanya konstanta & variable
        commands/<name>.ts   — konstanta milik satu command
        flags/<name>.ts      — konstanta milik satu flag
        shared/              — konstanta yang dibagikan antar-command/flag
    functions/           — WAJIB ADA; function & arrow function
        commands/<name>.ts   — logika milik satu command
        flags/<name>.ts      — logika milik satu flag
        shared/              — function yang dibagikan antar-command/flag
    types/               — WAJIB ADA; type-only (type/interface)
        commands/<name>.ts   — tipe milik satu command
        flags/<name>.ts      — tipe milik satu flag
        shared/              — tipe yang dibagikan antar-command/flag
scripts/            — build guards (postbuild-check.mjs)
templates/          — copy-only data templates
.output/            — scratch output dir (gitignored)
dist/               — tsc output (gitignored)
```

**Folder structure rule** (berlaku untuk setiap domain di `src/<domain>/`):
- Domain yang didukung saat ini hanya **`cli`** dan **`ai`**. Menambah domain
  baru adalah keputusan arsitektur: daftarkan di `DOMAINS`
  (`src/cli/functions/flags/health.ts`) agar `zhi health` mengenalinya.
- Tiga folder kategori **wajib ada** di setiap domain:
  `constants/`, `functions/`, `types/`. Jangan menghapus atau memindahkannya.
- Di dalam setiap kategori wajib ada tiga folder:
  - `commands/` — modul milik satu command, satu file per command:
    `src/<domain>/{constants,functions,types}/commands/<name>.ts`.
  - `flags/` — modul milik satu flag, satu file per flag:
    `src/<domain>/{constants,functions,types}/flags/<name>.ts`.
  - `shared/` — modul kategori yang dibagikan antar-command/flag dalam
    domain yang sama (mis. `functions/shared/` berisi helper bersama,
    `constants/shared/` berisi konstanta bersama, `types/shared/` berisi tipe
    bersama).
- File `commands/<name>.ts` (plus proposal
  `docs/id/<domain>/proposals/commands/<name>.md`) dibuat oleh
  `zhi-cli create-command --name <name> --domain <domain>`.
- File `flags/<name>.ts` (plus proposal
  `docs/id/<domain>/proposals/flags/<name>.md`) dibuat oleh
  `zhi-cli create-flag --name <name> --domain <domain>`.
- Isi kategori mengikuti aturan type-only/konstanta:
  - `constants/` — hanya konstanta & variable; tidak boleh berisi function.
  - `functions/` — function & arrow function (eksekusi/logika).
  - `types/` — hanya `type`/`interface`; tanpa runtime value.
- `src/ai/*` mengimpor modul yang sudah tersedia di `src/cli/*`
  (`ExitCode`, `resolverFlags`, `scanFiles`, `auditFile`,
  `saveJsonFile`/`saveTextFile`, `ZhiManifest`, …) — jangan menduplikasinya.

**Domain `zhi-ai`** (`src/ai/`, `docs/id/ai/`): CLI terpisah
(`@zhisystem/zhi-ai`), bentuk `zhi-ai <init|test> [flags]` — 1 argumen
posisi, **tanpa** subcommand nested. Proposal:
`docs/id/ai/proposals/commands/{init,test}.md`.

