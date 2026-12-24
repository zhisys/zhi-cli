# CONTEXT.md — @zhisystem/zhi

## Status: Domain-based layout (2026-12-24) · Renamed bin `zhi` → `zhi-cli` (2026-12-23)

## What exists
| File / Folder | Role |
|---|---|
| `package.json` | `@zhisystem/zhi`, ESM, Node ≥ 22, `bin: zhi-cli`, `files: [dist, templates, README, LICENSE]`, scripts: `typecheck` / `build` / `test` |
| `tsconfig.json` | NodeNext/ESM, strict + noUncheckedIndexedAccess + exactOptionalPropertyTypes + verbatimModuleSyntax, rootDir `src` → outDir `dist` |
| `.gitignore` | `node_modules/`, `dist/`, `.output/`, `.zhi/`, `*.log`, `.env` |
| `scripts/postbuild-check.mjs` | Verifies `dist/cli/index.js` exists, non-empty, has shebang; no `.cjs`/`.cts` under `dist/` |
| `AGENTS.md` | Agent conventions: Node ≥ 22, no `any`/`@ts-ignore`, copy-only templates, exit codes 0–3, `.output/` isolation, domain folder-structure rules |
| `docs/id/` | Design docs in Indonesian: `handoffs/` (sticky notes) + `proposals/` (command specs, flag proposals) |

## `src/` layout — per domain (`src/<domain>/`)

Domain yang didukung saat ini hanya `cli` dan `ai`; daftarnya ada di `DOMAINS`
(`src/cli/functions/flags/health.ts`). Setiap domain wajib punya tiga folder
kategori: `constants/`, `functions/`, `types/`. Masing-masing berisi
`commands/`, `flags/`, dan `shared/`.

```
src/<domain>/
  index.ts                  entry point + dispatch
  constants/                WAJIB ADA — konstanta & variable saja
    commands/<name>.ts      konstanta milik satu command
    flags/<name>.ts         konstanta milik satu flag
    shared/                 konstanta yang dibagikan
  functions/                WAJIB ADA — function & arrow function
    commands/<name>.ts      logika milik satu command
    flags/<name>.ts         logika milik satu flag
    shared/                 function yang dibagikan
  types/                    WAJIB ADA — type-only (type/interface)
    commands/<name>.ts      tipe milik satu command
    flags/<name>.ts         tipe milik satu flag
    shared/                 tipe yang dibagikan
```

### `src/cli/` — domain `zhi-cli`

`src/cli/index.ts` adalah entry point + dispatch. Handler subcommand ada di
`src/cli/functions/commands/<name>.ts` (bukan di `src/cli/commands/`).

```
src/cli/
  index.ts
  constants/
    commands/   create-command.ts, create-flag.ts, doctor.ts, init.ts,
                log.ts, ts-functions.ts, ts-scan.ts
    flags/      domain.ts, file.ts, fix.ts, folder.ts, health.ts, help.ts,
                json.ts, limit.ts, name.ts, print.ts, save.ts
    shared/     command-flag-matrix.ts, command-handler-exports.ts,
                commands.ts, exit-codes.ts, flags.ts,
                gitignore-entries.ts, modules.ts
  functions/
    commands/   create-command.ts, create-flag.ts, doctor.ts, init.ts,
                log.ts, ts-functions.ts, ts-scan.ts
    flags/      domain.ts, file.ts, fix.ts, folder.ts, health.ts, help.ts,
                json.ts, limit.ts, name.ts, print.ts, save.ts
    shared/     audit-rules.ts, ensure-zhi-dir.ts, parse-flags.ts,
                resolvers.ts
  types/
    commands/   create-command.ts, create-flag.ts, doctor.ts, init.ts,
                log.ts, ts-functions.ts, ts-scan.ts
    flags/      domain.ts, file.ts, fix.ts, folder.ts, health.ts, help.ts,
                json.ts, limit.ts, name.ts, print.ts, save.ts
    shared/     cli.ts, command-flag.ts, gitignore.ts, manifest.ts
```

### `src/ai/` — domain `zhi-ai` (`@zhisystem/zhi-ai`, CLI terpisah)

Domain `zhi-ai` **bukan** subcommand `zhi-cli` — bentuk CLI target
`zhi-ai <init|test>` (1 argumen posisi, tanpa subcommand nested). Layout
mengikuti pola `src/<domain>/` dan **mengimpor** modul `src/cli/*`, bukan
menduplikasi (proposal: `docs/id/ai/proposals/commands/{init,test}.md`).

```
src/ai/
  index.ts                  entry point + dispatch `zhi-ai`
  constants/
    commands/   init.ts, test.ts
    flags/      dibuat saat `create-flag --domain ai` dijalankan
    shared/     command-flag-matrix.ts, commands.ts, flags.ts, modules.ts
  functions/
    commands/   init.ts, test.ts
    flags/      dibuat saat `create-flag --domain ai` dijalankan
    shared/     (kosong — helper bersama diimpor dari `src/cli/*`)
  types/
    commands/   init.ts, test.ts
    flags/      dibuat saat `create-flag --domain ai` dijalankan
    shared/     (kosong — tipe bersama diimpor dari `src/cli/*`)
```

## Folder-structure rules

- **`constants/`, `functions/`, `types/` wajib ada** di setiap domain
  (`src/cli/`, `src/ai/`). Jangan menghapus atau memindahkannya.
- Di dalam tiap kategori wajib tersedia `commands/`, `flags/`, dan `shared/`:
  - `commands/<name>.ts` — modul milik satu command. File plus proposal
    `docs/id/<domain>/proposals/commands/<name>.md` dibuat oleh
    `zhi-cli create-command --name <name> --domain <domain>`.
  - `flags/<name>.ts` — modul milik satu flag. File plus proposal
    `docs/id/<domain>/proposals/flags/<name>.md` dibuat oleh
    `zhi-cli create-flag --name <name> --domain <domain>`.
  - `shared/` — modul `{functions,constants,types}` yang dibagikan
    antar-command/flag dalam domain yang sama.
- Isi kategori: `constants/` hanya konstanta/variable, `functions/` hanya
  function/arrow function, `types/` hanya `type`/`interface` tanpa runtime value.
- `src/ai/*` mengimpor `ExitCode`, `resolverFlags`, `scanFiles`, `auditFile`,
  `saveJsonFile`/`saveTextFile`, `ZhiManifest`, dan modul bersama lain dari
  `src/cli/*` — jangan menduplikasinya.

## Dependencies
- `zod` v4 (runtime)
- `@types/node` ^22, `typescript` ^5.7 (dev)

## Next Steps
- `functions/flags/folder.ts`, `limit.ts`, `print.ts` and
  `constants/flags/*`, `types/flags/*` are still JSDoc placeholders —
  implement when the corresponding flag proposal is ready.
- Add test runner (currently `test` is a no-op placeholder).
- Add `README.md` and `LICENSE` (already listed in `files`).
