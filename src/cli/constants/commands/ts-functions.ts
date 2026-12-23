/**
 * Constants for `zhi-cli ts-functions --fix` (docs/id/cli/proposals/commands/ts/functions.md §4b).
 */

/**
 * Basis nama file output `.output/` untuk `ts-functions --fix`
 * (rules save.md §4a: `--file src/cli/index.ts` → `ts-functions-fix_index`).
 */
export const TS_FIX_PLAN_BASE: string = "ts-functions-fix";

/**
 * Tabel lookup slug → saran fix statis (dari tabel §5 proposal `ai.md`;
 * knowledge dari `docs/id/cli/proposals/commands/ts/functions.md` §3 —
 * **bukan** output LLM, jadi plan 100% deterministik).
 * Dipakai oleh `--fix` pipeline apply untuk mengisi `FixApplyResult.note`.
 */
export const FIX_PLAN_RULE_ADVICE: Readonly<Record<string, string>> = {
  "no-any": "Ganti `x: any` → `x: unknown` + narrowing; atau tipe konkret.",
  "no-ts-ignore": "Ganti `@ts-ignore` → `@ts-expect-error` (pastikan benar-benar expect error).",
  "import-extensions": "Tambah `.js` di import relatif (NodeNext).",
  "esm-only": "Hapus `require`/`module.exports`; pakai `import`/`export`.",
  "io-write": "Pindahkan fs write ke exception set (`log.ts`/`save.ts`/`ensure-zhi-dir.ts`).",
  "fs-read-only": "Pindahkan read-only I/O ke `shared/` yang memang boleh baca (pola `scan.ts`).",
  "hardcoded-constants": "Import dari `src/constants/`, jangan hardcode literal.",
  "file-kebab-case": "Rename file ke kebab-case.",
  "function-camelcase": "Rename function ke camelCase.",
  "function-prefix": "Tambah awalan sesuai folder (§3a): `cli*` di `src/cli/`, `<base>*` di `commands/<base>.ts`.",
  "fn-in-const-types": "Pindahkan function ke `src/functions/` (§3b): `commands/`, `flags/`, atau `shared/`.",
  "explicit-export": "Hapus default export; pakai named export.",
  jsdoc: "Tambah JSDoc `/** */` di atas function exported.",
  "jsdoc-tags": "Lengkapi `@param`/`@returns` (atau `: void`).",
  "no-mutable-state": "Ganti `let` top-level → `const` + frozen; ganti `var` → `const`/`let`.",
} as Readonly<Record<string, string>>;

/** Placeholder untuk slug di luar tabel (tak dikenal / baru). */
export const FIX_PLAN_UNKNOWN_RULE_ADVICE: string =
  "(rule belum punya saran fix di tabel §5 — periksa docs/id/cli/proposals/commands/ts/functions.md §3)";
