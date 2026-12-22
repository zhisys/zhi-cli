/**
 * Constants for `zhi ai` — see docs/id/proposals/commands/ai.md.
 */

/** Default snapshot folder for `zhi ai setup` (same as ts-scan/ts-functions). */
export const AI_DEFAULT_FOLDER: string = "src";

/**
 * Default `ai` block written to `.zhi.json` by `zhi ai setup` when the
 * block is missing (docs/id/proposals/commands/ai.md §3 #13, §11).
 */
export const AI_DEFAULT_CONFIG = {
  baseUrl: "https://api.openai.com/v1",
  model: "gpt-4o-mini",
} as const;

/**
 * Environment variable name for the AI API key. Lives ONLY in `.env`
 * (gitignored, GITIGNORE_MANDATORY) and is loaded via `dotenv`.
 * Never written to `.zhi.json` or any output.
 */
export const AI_API_KEY_ENV: string = "AI_API_KEY";

/**
 * Stable identifier for the output envelope shape — recorded in
 * `.zhi/ai.json` so v2 can detect staleness when the shape changes.
 */
export const AI_ENVELOPE_VERSION: string = "1";

/**
 * `zhi ai fix-ts-functions` (docs/id/proposals/commands/ai.md §8a):
 * deterministic fix-plan generator that consumes `ts-functions` output
 * artifacts from `.output/`.
 */

/** Basis nama file output `.output/` untuk `fix-ts-functions`. */
export const AI_FIX_PLAN_BASE: string = "ai-fix-ts-functions";

/**
 * Tabel lookup slug → saran fix statis (dari tabel §5 proposal `ai.md`;
 * knowledge dari `docs/id/proposals/commands/ts/functions.md` §3 —
 * **bukan** output LLM, jadi plan 100% deterministik).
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

/** Placeholder untuk slug di luar tabel §5 (tak dikenal / baru). */
export const FIX_PLAN_UNKNOWN_RULE_ADVICE: string =
  "(rule belum punya saran fix di tabel §5 — periksa docs/id/proposals/commands/ts/functions.md §3)";
