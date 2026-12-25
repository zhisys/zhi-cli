/**
 * Rule engine for `zhi ts-functions` — see
 * docs/id/cli/proposals/commands/ts-functions.md §3 (Daftar Aturan).
 *
 * Granularity is **per-function, not per-file** (§1 "Granularitas").
 * Each function declaration found in a file is the unit of audit:
 *
 * - Scope **(a) per-function** rules (tipe, I/O, penamaan, dokumentasi,
 *   state) receive the name + the line-slice of that function
 *   (declaration line → closing block).
 * - Scope **(b) per-file** rules (konvensi modul, konstanta) receive the
 *   whole file; their hits are attached to the **first** function of the
 *   file (stable order = source order) so they are not duplicated across
 *   the file's other functions.
 *
 * A file that contains **no** function declaration yields no findings
 * at all (§1): it is dropped from the report, not flagged.
 *
 * v1 is regex-based (no AST, zero new dependencies) — see §6.
 */

import type {
  AuditDetail,
  AuditFileReport,
  AuditStatus,
} from "../../types/commands/ts-functions.js";
import { COMMAND_HANDLER_EXPORTS } from "../../constants/shared/command-handler-exports.js";
import { AI_COMMAND_HANDLER_EXPORTS } from "../../../ai/constants/shared/command-handler-exports.js";

// ---------------------------------------------------------------------------
// Plumb
// ---------------------------------------------------------------------------

export interface RuleHit {
  /** Rule slug — stable order, for CI diffing. */
  rule: string;
  /** File-absolute 1-based line, or 0 when not line-specific. */
  line: number;
  /** Human-readable message (not a raw code snippet). */
  message: string;
  status: Exclude<AuditStatus, "info" | "ok">;
}

/**
 * The slice of one function: its name and the line range it occupies
 * (1-based, both endpoints inclusive), plus whether it is `export`ed.
 */
export interface FunctionScope {
  name: string;
  startLine: number;
  endLine: number;
  exported: boolean;
  isAsync: boolean;
  isArrow: boolean;
}

export type RuleScope = "function" | "file";

export interface Rule {
  slug: string;
  /** Which level the rule is evaluated at (§5: per-function vs per-file). */
  scope: RuleScope;
  /**
   * Returns the hits this rule triggered.
   * - `scope === "function"`: `slice` is the function's lines (1-based).
   * - `scope === "file"`:     `slice` is the whole file's lines.
   * `line` in returned hits is relative to `slice` (file rules must
   * return file-absolute lines; function rules return slice-relative
   * lines and the engine converts them).
   */
  check(
    rel: string,
    name: string,
    scope: FunctionScope | undefined,
    slice: string[],
  ): RuleHit[];
}

const STATUS_RANK: Record<AuditStatus, number> = {
  ok: 0,
  info: 0,
  warn: 1,
  error: 2,
};

/**
 * I/O write exceptions (§2 decision #10): modules that legitimately
 * perform fs writes are exempted from the `io-write` rule.
 * `functions/commands/log.ts` (renamed from shared/log.ts) handles
 * `.zhi/log.json` writes; `functions/flags/save.ts` (renamed from
 * shared/output-dir.ts) handles `.output/` writes;
 * `functions/shared/ensure-zhi-dir.ts` creates `.zhi/` on demand.
 */
const IO_WRITE_EXCEPTIONS = new Set([
  "chat.ts",
  "log.ts",
  "save.ts",
  "ensure-zhi-dir.ts",
]);

/** Read-only I/O warnings apply to the same exception set. */
const IO_READ_EXCEPTIONS = new Set(["log.ts", "save.ts"]);

const EXIT_CODE_CONSTANTS = new Set(["OK", "FAIL", "USAGE", "ENV_GUARD"]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Find lines matching `re` inside `lines`; returns slice-relative
 * (1-based) line numbers with trimmed message text.
 */
function findLines(
  lines: string[],
  re: RegExp,
): Array<{ line: number; message: string }> {
  const hits: Array<{ line: number; message: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (re.test(text)) {
      hits.push({ line: i + 1, message: text.trim().slice(0, 80) });
    }
  }
  return hits;
}

/** Strip // line comments and /* block comments *\/ for code-only checks. */
function stripComments(content: string): string {
  return content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .map((l) => {
      // Only strip line comments not inside quotes (rough quote-awareness).
      let inSingle = false;
      let inDouble = false;
      let inTemplate = false;
      for (let i = 0; i < l.length; i++) {
        const c = l[i];
        if (c === '"' && !inSingle && !inTemplate) inDouble = !inDouble;
        else if (c === "'" && !inDouble && !inTemplate) inSingle = !inSingle;
        else if (c === "`" && !inSingle && !inDouble) inTemplate = !inTemplate;
        else if (c === "/" && l[i + 1] === "/" && !inSingle && !inDouble && !inTemplate) {
          return l.slice(0, i);
        }
      }
      return l;
    })
    .join("\n");
}

/**
 * Returns true when `needle` in `line` sits inside a string literal
 * (single, double or backtick quotes). Heuristic: count unescaped
 * opening quotes before the match; an odd count means we're inside.
 */
function isInsideStringLiteral(line: string, needle: string): boolean {
  const idx = line.indexOf(needle);
  if (idx === -1) return false;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < idx; i++) {
    const c = line[i];
    if (c === '"' && !inSingle && !inTemplate) inDouble = !inDouble;
    else if (c === "'" && !inDouble && !inTemplate) inSingle = !inSingle;
    else if (c === "`" && !inSingle && !inDouble) inTemplate = !inTemplate;
  }
  return inSingle || inDouble || inTemplate;
}

/**
 * Extract every **function declaration** in a file with its line range.
 *
 * v1 is regex-based (§6 limitation): this catches `function name(`,
 * including `export`/`async` modifiers. Function expressions and arrow
 * functions at module level are NOT captured — a file containing only
 * those is treated as "no function" and dropped from the report (§1).
 *
 * The end line is found by walking from the declaration line and
 * counting unbalanced braces until the function's own closing `}`.
 */
export function extractFunctions(content: string): FunctionScope[] {
  const lines = content.split("\n");
  // Top-level only: the declaration must start at column 0 of its line
  // (optionally prefixed by `export`/`async`). This rejects both nested
  // function expressions and the word "function" appearing inside string
  // literals (which are always indented, e.g. inside a regex or doc).
  //
  // Two shapes are captured (docs/id/cli/proposals/commands/ts-functions.md §4 `--print`):
  //   - function declaration: `[export] [async] function name(`
  //   - arrow constant:       `[export] [async] const name = (…) =>` /
  //                           `[export] const name = async (…) =>`
  //   - single-param arrow:   `[export] [async] const name = x =>`
  //
  // Multi-line: `.` never crosses a newline, so `[^)\n]` and `[^=\n]`
  // keep matches on a single line. A newline inside the matched text
  // makes `startLine` off by one — but those lines cannot be the
  // top-level declaration lines the rule targets, so it is safe.
  const re = /^(?:export\s+(?:default\s+)?)?(?:(async)\s+)?(?:function\s+([A-Za-z_$][\w$]*)\s*\(|const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:(async)\s+)?\([^)\n]*\)\s*=>|const\s+([A-Za-z_$][\w$]*)\s*(?::[^=\n]+)?=\s*(?:(async)\s+)?[A-Za-z_$][\w$]*\s*=>)/gm;
  const out: FunctionScope[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) {
    const decl = m[0];
    const name = (m[2] ?? m[3] ?? m[5]) as string;
    if (name === undefined) continue;
    const exported = decl.startsWith("export");
    const isAsync = (m[1] ?? m[4] ?? m[6]) !== undefined;
    const isArrow = m[3] !== undefined || m[5] !== undefined;
    const startLine = content.slice(0, m.index).split("\n").length; // 1-based
    out.push({
      name,
      startLine,
      endLine: findFunctionEnd(lines, startLine),
      exported,
      isAsync,
      isArrow,
    });
  }
  return out;
}

/**
 * Walks from `startLine` (1-based) counting braces; returns the line of
 * the closing `}` that ends this function's own block. Best-effort:
 * string-literal braces are not fully tracked (v1, §6).
 */
function findFunctionEnd(lines: string[], startLine: number): number {
  let depth = 0;
  let started = false;
  for (let i = startLine - 1; i < lines.length; i++) {
    const text = (lines[i] ?? "").replace(/\/\/.*$/, "");
    for (const c of text) {
      if (c === "{") {
        depth += 1;
        started = true;
      } else if (c === "}") {
        depth -= 1;
        if (started && depth === 0) return i + 1;
      }
    }
    // Expression-body arrow (`const f = x => x + 1;`): no block, ends at `;`.
    if (!started && depth === 0 && text.includes(";")) return i + 1;
  }
  return lines.length; // fall back to EOF when unbalanced
}

// ---------------------------------------------------------------------------
// Rules (§3 table order; each tagged with its scope)
// ---------------------------------------------------------------------------

/** Konvensi modul (per-file): relative imports must carry an extension. */
const importExtensions: Rule = {
  slug: "import-extensions",
  scope: "file",
  check(_rel, _name, _scope, slice) {
    const code = stripComments(slice.join("\n")).split("\n");
    const hits: RuleHit[] = [];
    for (const h of findLines(code, /['"]\.\.?\/[^'"]+['"]/)) {
      const lineText = code[h.line - 1] ?? "";
      const m = lineText.match(/['"](\.[^'"]+)['"]/);
      const spec = m?.[1] ?? "";
      if (spec !== "" && !/\.\w+$/.test(spec)) {
        hits.push({
          rule: "import-extensions",
          line: h.line,
          message: `relative import "${spec}" lacks a file extension`,
          status: "error",
        });
      }
    }
    return hits;
  },
};

/** Konvensi modul (per-file): no `require(` / `module.exports` (ESM-only). */
const esmOnly: Rule = {
  slug: "esm-only",
  scope: "file",
  check(_rel, _name, _scope, slice) {
    const code = stripComments(slice.join("\n")).split("\n");
    const hits = [
      ...findLines(code, /\brequire\s*\(/),
      ...findLines(code, /\bmodule\.exports\b/),
    ].map((h): RuleHit => ({
      rule: "esm-only",
      line: h.line,
      message: `CommonJS construct detected: ${h.message}`,
      status: "error",
    }));
    return hits;
  },
};

/** Tipe (per-function): zero `any` (error); `as unknown as T` warn. */
const noAny: Rule = {
  slug: "no-any",
  scope: "function",
  check(_rel, _name, _scope, slice) {
    const code = stripComments(slice.join("\n")).split("\n");
    const errHits = findLines(code, /:\s*any\b|as\s+any\b/).map(
      (h): RuleHit => ({ rule: "no-any", line: h.line, message: `explicit \`any\`: ${h.message}`, status: "error" }),
    );
    if (errHits.length > 0) return errHits;
    return findLines(code, /as\s+unknown\s+as\s+[A-Za-z_$]/).map(
      (h): RuleHit => ({ rule: "no-any", line: h.line, message: `double cast \`as unknown as …\`: ${h.message}`, status: "warn" }),
    );
  },
};

/**
 * Tipe (per-function): `@ts-ignore` is an error; `@ts-expect-error` is
 * skipped intentionally (§3 "Tipe" + §6): it is the sanctioned form.
 */
const noTsIgnore: Rule = {
  slug: "no-ts-ignore",
  scope: "function",
  check(_rel, _name, _scope, slice) {
    // Only real suppression directives count; a mention inside a string
    // literal (e.g. a regex or test fixture in a rule/audit module)
    // does not. `@ts-expect-error` is skipped on purpose (§3 "Tipe").
    const hits: RuleHit[] = [];
    for (let i = 0; i < slice.length; i++) {
      const t = slice[i] ?? "";
      if (isInsideStringLiteral(t, "@ts-ignore")) continue;
      if (t.includes("@ts-ignore")) {
        hits.push({
          rule: "no-ts-ignore",
          line: i + 1,
          message: "@ts-ignore directive found (use @ts-expect-error instead)",
          status: "error",
        });
      }
    }
    return hits;
  },
};

/** I/O (per-function): write calls only in the exception set (§2 #10). */
const ioWrite: Rule = {
  slug: "io-write",
  scope: "function",
  check(_rel, name, _scope, slice) {
    if (IO_WRITE_EXCEPTIONS.has(name)) return [];
    const code = stripComments(slice.join("\n")).split("\n");
    const pats = [/\bfs\.writeFileSync\b/, /\bfs\.appendFileSync\b/, /\bfs\.mkdirSync\b/, /\bprocess\.exit\s*\(/];
    const hits: RuleHit[] = [];
    for (const p of pats) {
      for (const h of findLines(code, p)) {
        hits.push({
          rule: "io-write",
          line: h.line,
          message: `fs write call in src/functions (not in exception set): ${h.message}`,
          status: "error",
        });
      }
    }
    return hits;
  },
};

/** I/O (per-function): read-only fs calls outside the exception set. */
const fsReadOnly: Rule = {
  slug: "fs-read-only",
  scope: "function",
  check(_rel, name, _scope, slice) {
    if (IO_READ_EXCEPTIONS.has(name)) return [];
    const code = stripComments(slice.join("\n")).split("\n");
    const pats = [/\bfs\.readFileSync\b/, /\bfs\.statSync\b/, /\bfs\.readdirSync\b/, /\bfs\.existsSync\b/];
    const hits: RuleHit[] = [];
    for (const p of pats) {
      for (const h of findLines(code, p)) {
        hits.push({
          rule: "fs-read-only",
          line: h.line,
          message: `read-only fs call in src/functions: ${h.message}`,
          status: "warn",
        });
      }
    }
    return hits;
  },
};

/**
 * Konstanta (per-file): hardcoded exit-code literals outside
 * `exit-codes.ts` → warn. Definition lines are exempt.
 */
const hardcodedConstants: Rule = {
  slug: "hardcoded-constants",
  scope: "file",
  check(_rel, name, _scope, slice) {
    if (name === "exit-codes.ts") return [];
    const code = stripComments(slice.join("\n")).split("\n");
    const hits: RuleHit[] = [];
    for (let i = 0; i < code.length; i++) {
      const lineText = code[i] ?? "";
      if (/\b(?:const|let|var)\s/.test(lineText) || lineText.includes("new Set") || lineText.includes("as const")) {
        continue;
      }
      for (const constant of EXIT_CODE_CONSTANTS) {
        const direct = new RegExp(`"${constant}"`);
        if (direct.test(lineText)) {
          hits.push({
            rule: "hardcoded-constants",
            line: i + 1,
            message: `hardcoded "${constant}" literal (use src/constants/exit-codes instead)`,
            status: "warn",
          });
        }
      }
    }
    return hits;
  },
};

/** Penamaan (per-file): file name must be kebab-case. */
const fileKebabCase: Rule = {
  slug: "file-kebab-case",
  scope: "file",
  check(rel, name) {
    const base = name.replace(/\.ts$/, "");
    if (!/[_A-Z]/.test(base)) return [];
    return [
      {
        rule: "file-kebab-case",
        line: 0,
        message: `file "${rel}" is not kebab-case`,
        status: "error",
      },
    ];
  },
};

/** Penamaan (per-function): this function must be camelCase. */
const functionCamelCase: Rule = {
  slug: "function-camelcase",
  scope: "function",
  check(_rel, _name, scope) {
    if (scope === undefined) return [];
    if (/^[a-z_$][\w$]*$/.test(scope.name)) return [];
    return [
      {
        rule: "function-camelcase",
        line: 1, // slice-relative: declaration is always line 1 of the slice
        message: `function "${scope.name}" is not camelCase`,
        status: "error",
      },
    ];
  },
};

/**
 * Penamaan (per-function): folder-based function name prefix (§3a).
 *
 * Functions in `src/<domain>/**` must start with the domain prefix
 * (`cli` / `ai`); functions in `src/<domain>/functions/commands/<base>.ts`
 * with the camelCase base name; functions in
 * `src/<domain>/functions/flags/<flag>.ts` with the flag name.
 * Exception: the dispatch handler `handle<Command>` registered in
 * `COMMAND_HANDLER_EXPORTS` / `AI_COMMAND_HANDLER_EXPORTS`.
 *
 * Violation is a **warn** (naming convention, not a hard AGENTS.md
 * rule) — it does not affect the exit code. Files outside the three
 * governed folders are not evaluated (the rule simply does not apply).
 */
const KNOWN_HANDLERS = new Set<string>([
  ...Object.values(COMMAND_HANDLER_EXPORTS),
  ...Object.values(AI_COMMAND_HANDLER_EXPORTS),
]);

/**
 * Required prefix for a file, derived from its project-relative path.
 * `undefined` = the §3a prefix rule does not apply to this file.
 */
function requiredPrefix(rel: string): string | undefined {
  const m = rel.match(
    /^src\/(?:cli|ai)\/functions\/(commands|flags)\/([a-z0-9-]+)\.ts$/,
  );
  if (m !== null && m[1] !== undefined && m[2] !== undefined) {
    if (m[1] === "flags") return m[2];
    return m[2].replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
  }
  const domain = rel.match(/^src\/(cli|ai)\//);
  return domain === null ? undefined : domain[1];
}

const functionPrefix: Rule = {
  slug: "function-prefix",
  scope: "function",
  check(rel, _name, scope) {
    if (scope === undefined) return [];
    const prefix = requiredPrefix(rel);
    if (prefix === undefined) return []; // §3a: folder not governed
    if (scope.name.startsWith(prefix)) return [];
    if (KNOWN_HANDLERS.has(scope.name)) return []; // dispatch handler
    return [
      {
        rule: "function-prefix",
        line: 1, // slice-relative: declaration is always line 1 of the slice
        message:
          `function "${scope.name}" in ${rel} should start with ` +
          `"${prefix}" (§3a folder-prefix naming, e.g. "${prefix}" + "ParseArgs")`,
        status: "warn",
      },
    ];
  },
};

/**
 * Kategori (per-function): function tidak boleh berada di folder
 * `{constants,types}` (§3b, slug `fn-in-const-types`).
 *
 * `src/constants/**` hanya untuk konstanta & variable; `src/types/**`
 * hanya untuk `type`/`interface` (type-only). Function yang ditemukan di
 * sana harus dipindahkan ke `src/functions/`:
 *   - command `<name>`  → `src/functions/commands/<name>.ts`
 *   - flag `<flag>`     → `src/functions/flags/<flag>.ts`
 *   - lainnya / shared  → `src/functions/shared/<base>.ts`
 *
 * Status `warn` (aturan kategori = konvensi, bukan hard rule AGENTS.md)
 * → tidak memengaruhi exit code (§2 #6). Hanya dievaluasi bila `--folder`
 * mencakup `src/constants/` atau `src/types/` (mis. default `src`).
 */
function constTypesTarget(rel: string): string {
  // Suggest the matching destination under src/functions/:
  //   src/cli/constants/commands/foo.ts → src/cli/functions/commands/foo.ts
  //   src/ai/types/flags/bar.ts         → src/ai/functions/flags/bar.ts
  //   src/cli/constants/foo.ts          → src/cli/functions/shared/foo.ts
  const m = rel.match(
    /^src\/(cli|ai)\/(?:constants|types)\/(commands|flags|shared)\/([^/]+\.ts)$/,
  );
  if (m !== null) {
    return `src/${m[1]}/functions/${m[2]}/${m[3]}`;
  }
  const base = rel.split("/").pop() ?? rel;
  const domain = rel.match(/^src\/(cli|ai)\//)?.[1] ?? "cli";
  return `src/${domain}/functions/shared/${base}`;
}

const fnInConstTypes: Rule = {
  slug: "fn-in-const-types",
  scope: "function",
  check(rel, _name, scope) {
    if (scope === undefined) return [];
    const inConst = /^src\/(?:cli|ai)\/constants\//.test(rel);
    const inTypes = /^src\/(?:cli|ai)\/types\//.test(rel);
    if (!inConst && !inTypes) return [];
    const folder = inConst ? "constants" : "types";
    const target = constTypesTarget(rel);
    return [
      {
        rule: "fn-in-const-types",
        line: 1, // slice-relative: declaration is always line 1 of the slice
        message:
          `function "${scope.name}" di ${rel} — folder ${folder}/ bukan ` +
          `tempat function; pindahkan ke ${target}`,
        status: "warn",
      },
    ];
  },
};

/** Penamaan (per-file): no default export. */
const explicitExport: Rule = {
  slug: "explicit-export",
  scope: "file",
  check(_rel, _name, _scope, slice) {
    return findLines(slice, /export\s+default\b/).map((h): RuleHit => ({
      rule: "explicit-export",
      line: h.line,
      message: "default export found (explicit named exports required)",
      status: "error",
    }));
  },
};

/**
 * Dokumentasi (per-function): an exported function must have a JSDoc
 * block (`/** … *\/`) directly above it. The block sits *above* the
 * declaration, outside the function's own slice — so this rule is
 * evaluated specially in `auditFunctions` via `jsdocHitsFor()` using
 * the file lines. Its `check()` is a no-op (never called by the engine
 * for this slug — see the `rule.slug === "jsdoc"` branch).
 */
const jsdoc: Rule = {
  slug: "jsdoc",
  scope: "function",
  check() {
    // No-op: handled by jsdocHitsFor() in auditFunctions().
    return [];
  },
};

/**
 * Dokumentasi (per-function): incomplete `@param`/`@returns` doc.
 * Evaluated against the file lines (passed as `slice` by the engine).
 */
const jsdocTags: Rule = {
  slug: "jsdoc-tags",
  scope: "function",
  check(_rel, _name, scope, slice) {
    if (scope === undefined) return [];
    const lines = slice;
    const issues: string[] = [];
    // Find the JSDoc block directly above the declaration. Blank lines are
    // allowed; the first non-blank line must close a `/** ... */` block, or
    // there is no attached doc (stops at unrelated code/comments).
    let j = scope.startLine - 2;
    while (j >= 0 && (lines[j] ?? "").trim() === "") j--;
    const block: string[] = [];
    if (j >= 0 && (lines[j] ?? "").trim().endsWith("*/")) {
      let k = j;
      while (k >= 0 && !(lines[k] ?? "").includes("/**")) k--;
      if (k >= 0) {
        for (let p = k; p <= j; p++) block.push((lines[p] ?? "").trim());
      }
    }
    const hasParam = block.some((l) => /^\*?\s*@param\b/.test(l));
    const hasReturns = block.some((l) => /^\*?\s*@returns\b/.test(l));
    const takesParams = /\(\s*\w/.test(
      (lines[scope.startLine - 1] ?? "") + " " + (lines[scope.startLine] ?? ""),
    );
    // Signature spans from the declaration to the opening `{` / `=>`.
    const signatureLines: string[] = [];
    for (let i = scope.startLine - 1; i < lines.length; i++) {
      const lineText = lines[i] ?? "";
      signatureLines.push(lineText);
      if (/[{(]|=>/.test(lineText)) break;
    }
    const returnsVoid = /:\s*void\b/.test(signatureLines.join(" "));

    if (takesParams && !hasParam) issues.push("missing @param");
    if (!returnsVoid && !hasReturns) issues.push("missing @returns");
    if (issues.length > 0) {
      return [
        {
          rule: "jsdoc-tags",
          line: 1, // slice-relative: declaration is always line 1 of the slice
          message: `${scope.name}: ${issues.join(", ")}`,
          status: "warn",
        },
      ];
    }
    return [];
  },
};

/** State (per-file): no top-level `let`/`var` mutable state. */
const noMutableState: Rule = {
  slug: "no-mutable-state",
  scope: "file",
  check(_rel, _name, _scope, slice) {
    // `var` anywhere → warn; top-level `let` with an initializer → error
    // (heuristic, v1 regex — see §6).
    const varHits = findLines(slice, /^\s*var\s+/).map((h): RuleHit => ({
      rule: "no-mutable-state",
      line: h.line,
      message: "mutable `var` detected: " + h.message,
      status: "warn",
    }));
    if (varHits.length > 0) return varHits;
    return findLines(slice, /^let\s+[A-Za-z_$][\w$]*\s*=/).map((h): RuleHit => ({
      rule: "no-mutable-state",
      line: h.line,
      message: "top-level `let` with initializer: " + h.message,
      status: "error",
    }));
  },
};

// Stable rule order (§3 groups: modul, tipe, I/O, konstanta, penamaan,
// dokumentasi, state).
export const AUDIT_RULES: readonly Rule[] = [
  importExtensions,
  esmOnly,
  noAny,
  noTsIgnore,
  ioWrite,
  fsReadOnly,
  hardcodedConstants,
  fileKebabCase,
  functionCamelCase,
  functionPrefix,
  fnInConstTypes,
  explicitExport,
  jsdoc,
  jsdocTags,
  noMutableState,
];

// ---------------------------------------------------------------------------
// Per-function evaluation
// ---------------------------------------------------------------------------

/**
 * Evaluate the **JSDoc-presence** rule for one function against the
 * *file* lines (the JSDoc block sits above the declaration, outside the
 * function's own slice). Kept separate so the generic engine stays simple.
 */
function jsdocHitsFor(
  name: string,
  scope: FunctionScope,
  fileLines: string[],
): RuleHit[] {
  let j = scope.startLine - 2;
  while (j >= 0 && (fileLines[j] ?? "").trim() === "") j--;
  if (j < 0 || !(fileLines[j] ?? "").includes("*/")) {
    return [
      {
        rule: "jsdoc",
        line: 1, // slice-relative: declaration is always line 1 of the slice
        message: `exported function "${name}" has no JSDoc`,
        status: "error",
      },
    ];
  }
  return [];
}

/**
 * Run every rule against one **file** and produce one `AuditFileReport`
 * (the unit of the `--print`/`--save` JSON output). Pure: reads only the
 * supplied `content`.
 *
 * - **Per-function rules** (tipe, I/O, penamaan, dokumentasi, state)
 *   receive the function's line slice; their hits land in
 *   `functions[i].details`.
 * - **Per-file rules** (konvensi modul & konstanta) receive the whole
 *   file; their hits land in `moduleDetails` (reported once, not
 *   duplicated across the file's functions).
 *
 * @param rel - project-root-relative path (e.g. `src/functions/scan.ts`)
 * @param content - full file content (UTF-8)
 * @returns an `AuditFileReport`, or `null` when the file has no
 *          function declaration (§1: dropped, not flagged) — the caller
 *          filters `null` out of the report list.
 */
export function auditFile(
  rel: string,
  content: string,
): AuditFileReport | null {
  const name = rel.split("/").pop() as string;
  const fileLines = content.split("\n");
  const functions = extractFunctions(content);

  if (functions.length === 0) {
    // §1 Granularitas: a file with no function declaration is dropped
    // from the report entirely (not a finding, no exit-code effect).
    return null;
  }

  // --- Per-file rules → moduleDetails (evaluated once, on the whole file).
  const moduleHits: RuleHit[] = [];
  for (const rule of AUDIT_RULES) {
    if (rule.scope !== "file") continue;
    if (rule.slug === "jsdoc") continue; // handled per-function below
    moduleHits.push(...rule.check(rel, name, undefined, fileLines));
  }

  // --- Per-function rules → functions[i].details (each on its own slice).
  const functionFindings = functions.map((fn) => {
    const sliceStart = fn.startLine - 1; // 0-based
    const slice = fileLines.slice(sliceStart, fn.endLine);

    const hits: RuleHit[] = [];
    for (const rule of AUDIT_RULES) {
      if (rule.scope !== "function") continue;
      if (rule.slug === "jsdoc") {
        // `jsdocHitsFor` returns slice-relative lines (1 = declaration
        // line) like every other function-scoped rule.
        if (fn.exported) {
          for (const h of jsdocHitsFor(fn.name, fn, fileLines)) {
            hits.push({ ...h, line: h.line === 0 ? 0 : sliceStart + h.line });
          }
        }
        continue;
      }
      // jsdoc-tags looks at the JSDoc block above the declaration, so it
      // needs the file lines, not the function slice.
      const ruleInput = rule.slug === "jsdoc-tags" ? fileLines : slice;
      for (const h of rule.check(rel, name, fn, ruleInput)) {
        // `line` from function-scoped rules is slice-relative; make it
        // file-absolute (line 0 = not line-specific, keep as 0).
        hits.push({ ...h, line: h.line === 0 ? 0 : sliceStart + h.line });
      }
    }

    let status: AuditStatus = "ok";
    for (const h of hits) {
      if (STATUS_RANK[h.status] > STATUS_RANK[status]) status = h.status;
    }

    // Optional markers only written when true (hemat JSON, §4).
    const finding: {
      name: string;
      startLine: number;
      endLine: number;
      exported?: true;
      isAsync?: true;
      isArrow?: true;
      status: AuditStatus;
      details?: AuditDetail[];
    } = {
      name: fn.name,
      startLine: fn.startLine,
      endLine: fn.endLine,
      status,
    };
    if (fn.exported) finding.exported = true;
    if (fn.isAsync) finding.isAsync = true;
    if (fn.isArrow) finding.isArrow = true;
    if (hits.length > 0) {
      finding.details = hits.map((h) => ({
        rule: h.rule,
        status: h.status,
        line: h.line,
        message: h.message,
      }));
    }
    return finding;
  });

  // --- File status = worst of moduleDetails ∪ all functionFindings.
  let fileStatus: AuditStatus = "ok";
  for (const h of moduleHits) {
    if (STATUS_RANK[h.status] > STATUS_RANK[fileStatus]) fileStatus = h.status;
  }
  for (const ff of functionFindings) {
    if (STATUS_RANK[ff.status] > STATUS_RANK[fileStatus]) fileStatus = ff.status;
  }

  const report: {
    file: string;
    status: AuditStatus;
    moduleDetails?: AuditDetail[];
    functions: typeof functionFindings;
  } = {
    file: rel,
    status: fileStatus,
    functions: functionFindings,
  };
  if (moduleHits.length > 0) {
    report.moduleDetails = moduleHits.map((h) => ({
      rule: h.rule,
      status: h.status,
      line: h.line,
      message: h.message,
    }));
  }
  return report;
}
