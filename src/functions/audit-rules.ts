/**
 * Rule engine for `zhi audit:functions` — see
 * docs/id/commands/audit/functions.md §3 (Daftar Aturan).
 *
 * Each rule is a pure function over (rel path, file name, content) and
 * returns the findings it triggered. Rules are additive & failure-tolerant
 * (§3): one rule that cannot evaluate a file contributes nothing, it
 * never stops the others.
 *
 * v1 is regex-based (no AST, zero new dependencies) — see §6.
 *
 * Conventions (AGENTS.md):
 * - `zero any`: no `: any` / `as any` anywhere (§3 "Tipe").
 * - `@ts-expect-error` is skipped deliberately (§3 "Tipe"): it is the
 *   sanctioned suppression — only `@ts-ignore` counts as a violation.
 */

import type { AuditDetail, AuditFinding, AuditStatus } from "../types/audit.js";

// ---------------------------------------------------------------------------
// Plumb
// ---------------------------------------------------------------------------

export interface RuleHit {
  /** Rule slug — stable order, for CI diffing. */
  rule: string;
  line: number;
  snippet: string;
  status: Exclude<AuditStatus, "info" | "ok">;
}

export interface Rule {
  slug: string;
  /** Returns the hits this rule triggered (empty = passed). */
  check(rel: string, name: string, content: string): RuleHit[];
}

type CheckResult = {
  ok: boolean;
  hits: RuleHit[];
  status: "ok" | "warn" | "error" | "info";
};

const STATUS_RANK: Record<AuditStatus, number> = {
  ok: 0,
  info: 0,
  warn: 1,
  error: 2,
};

/**
 * I/O write exceptions (§2 decision #10): `log.ts` & `output-dir.ts`
 * legitimately perform fs writes; `ensure-zhi-dir.ts` creates `.zhi/` via
 * `fs.mkdirSync` (documented alongside them in doctor.md §5).
 */
const IO_WRITE_EXCEPTIONS = new Set([
  "log.ts",
  "output-dir.ts",
  "ensure-zhi-dir.ts",
]);

/** Read-only I/O warnings apply to the same exception set. */
const IO_READ_EXCEPTIONS = new Set(["log.ts", "output-dir.ts"]);

const EXIT_CODE_CONSTANTS = new Set(["OK", "FAIL", "USAGE", "ENV_GUARD"]);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Find lines matching `re`; returns 1-based line numbers with trimmed snippets. */
function findLines(content: string, re: RegExp): Array<{ line: number; snippet: string }> {
  const lines = content.split("\n");
  const hits: Array<{ line: number; snippet: string }> = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    if (re.test(text)) {
      hits.push({ line: i + 1, snippet: text.trim().slice(0, 80) });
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

/** Exported function declaration names. */
function exportedFunctionNames(content: string): string[] {
  const re = /export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g;
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(content)) !== null) out.push(m[1] as string);
  return out;
}

// ---------------------------------------------------------------------------
// Rules (§3 table order)
// ---------------------------------------------------------------------------

/** Konvensi modul: relative imports must carry an extension (`.js`). */
const importExtensions: Rule = {
  slug: "import-extensions",
  check(_rel, _name, content) {
    const code = stripComments(content);
    const hits: RuleHit[] = [];
    for (const h of findLines(code, /['"]\.\.?\/[^'"]+['"]/)) {
      const lineText = code.split("\n")[h.line - 1] ?? "";
      const m = lineText.match(/['"](\.[^'"]+)['"]/);
      const spec = m?.[1] ?? "";
      if (spec !== "" && !/\.\w+$/.test(spec)) {
        hits.push({ rule: "import-extensions", line: h.line, snippet: h.snippet, status: "error" });
      }
    }
    return hits;
  },
};

/** Konvensi modul: no `require(` / `module.exports` (ESM-only). */
const esmOnly: Rule = {
  slug: "esm-only",
  check(_rel, _name, content) {
    const code = stripComments(content);
    const hits = [
      ...findLines(code, /\brequire\s*\(/),
      ...findLines(code, /\bmodule\.exports\b/),
    ].map((h): RuleHit => ({
      rule: "esm-only",
      line: h.line,
      snippet: h.snippet,
      status: "error",
    }));
    return hits;
  },
};

/** Tipe: zero `any` (error); `as unknown as T` is warn (§3 "Tipe"). */
const noAny: Rule = {
  slug: "no-any",
  check(_rel, _name, content) {
    const code = stripComments(content);
    const errHits = findLines(code, /:\s*any\b|as\s+any\b/).map(
      (h): RuleHit => ({ rule: "no-any", line: h.line, snippet: h.snippet, status: "error" }),
    );
    if (errHits.length > 0) return errHits;
    return findLines(code, /as\s+unknown\s+as\s+[A-Za-z_$]/).map(
      (h): RuleHit => ({ rule: "no-any", line: h.line, snippet: h.snippet, status: "warn" }),
    );
  },
};

/**
 * Tipe: `@ts-ignore` is an error. `@ts-expect-error` is skipped
 * intentionally (§3 "Tipe" + §6): it is the sanctioned form.
 */
const noTsIgnore: Rule = {
  slug: "no-ts-ignore",
  check(_rel, _name, content) {
    // Only real suppression directives in code matter — mentions of
    // `@ts-ignore` inside string literals (regexes, docs, test fixtures)
    // do not. A directive is either `// @ts-ignore` (line comment) or
    // `/* @ts-ignore */` (block comment).
    const code = stripComments(content);
    const lines = code.split("\n");
    const hits: RuleHit[] = [];
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i] ?? "";
      // Only real suppression directives count; a mention inside a string
      // literal (e.g. a regex or test fixture in a rule/audit module) does
      // not. The directive must not sit inside quotes.
      if (isInsideStringLiteral(t, "@ts-ignore")) continue;
      if (t.includes("@ts-ignore")) {
        hits.push({
          rule: "no-ts-ignore",
          line: i + 1,
          snippet: t.trim().slice(0, 80),
          status: "error",
        });
      }
    }
    return hits;
  },
};

/** I/O: write calls only in the exception set (§2 #10). */
const ioWrite: Rule = {
  slug: "io-write",
  check(_rel, name, content) {
    if (IO_WRITE_EXCEPTIONS.has(name)) return [];
    const code = stripComments(content);
    const pats = [/\bfs\.writeFileSync\b/, /\bfs\.appendFileSync\b/, /\bfs\.mkdirSync\b/, /\bprocess\.exit\s*\(/];
    const hits: RuleHit[] = [];
    for (const p of pats) {
      for (const h of findLines(code, p)) {
        hits.push({ rule: "io-write", line: h.line, snippet: h.snippet, status: "error" });
      }
    }
    return hits;
  },
};

/** I/O: read-only fs calls outside the exception set → warn. */
const fsReadOnly: Rule = {
  slug: "fs-read-only",
  check(_rel, name, content) {
    if (IO_READ_EXCEPTIONS.has(name)) return [];
    const code = stripComments(content);
    const pats = [/\bfs\.readFileSync\b/, /\bfs\.statSync\b/, /\bfs\.readdirSync\b/, /\bfs\.existsSync\b/];
    const hits: RuleHit[] = [];
    for (const p of pats) {
      for (const h of findLines(code, p)) {
        hits.push({ rule: "fs-read-only", line: h.line, snippet: h.snippet, status: "warn" });
      }
    }
    return hits;
  },
};

/**
 * Konstanta: hardcoded exit-code literals outside `exit-codes.ts` → warn.
 * Lines that *define* the constant set (e.g. `new Set(["OK", …])` or
 * `const ExitCode = { OK: 0, … }`) are exempt — only *usages* of the
 * bare literals as values count.
 */
const hardcodedConstants: Rule = {
  slug: "hardcoded-constants",
  check(_rel, name, content) {
    if (name === "exit-codes.ts") return [];
    const code = stripComments(content);
    const lines = code.split("\n");
    const hits: RuleHit[] = [];
    for (let i = 0; i < lines.length; i++) {
      const lineText = lines[i] ?? "";
      // Definition lines carry the identifiers next to the literals; skip them.
      if (/\b(?:const|let|var)\s/.test(lineText) || lineText.includes("new Set") || lineText.includes("as const")) {
        continue;
      }
      for (const constant of EXIT_CODE_CONSTANTS) {
        const direct = new RegExp(`"${constant}"`);
        if (direct.test(lineText)) {
          hits.push({
            rule: "hardcoded-constants",
            line: i + 1,
            snippet: lineText.trim().slice(0, 80),
            status: "warn",
          });
        }
      }
    }
    return hits;
  },
};

/** Penamaan: file name must be kebab-case (no `_`, no uppercase). */
const fileKebabCase: Rule = {
  slug: "file-kebab-case",
  check(rel, name) {
    const base = name.replace(/\.ts$/, "");
    if (!/[_A-Z]/.test(base)) return [];
    return [
      {
        rule: "file-kebab-case",
        line: 0,
        snippet: `file "${rel}" is not kebab-case`,
        status: "error",
      },
    ];
  },
};

/** Penamaan: exported functions must be camelCase. */
const functionCamelCase: Rule = {
  slug: "function-camelcase",
  check(_rel, _name, content) {
    const bad = exportedFunctionNames(content).filter((n) => !/^[a-z_$][\w$]*$/.test(n));
    return bad.map((n): RuleHit => ({
      rule: "function-camelcase",
      line: 0,
      snippet: `function "${n}" is not camelCase`,
      status: "error",
    }));
  },
};

/** Penamaan: no default export. */
const explicitExport: Rule = {
  slug: "explicit-export",
  check(_rel, _name, content) {
    return findLines(content, /export\s+default\b/).map((h): RuleHit => ({
      rule: "explicit-export",
      line: h.line,
      snippet: h.snippet,
      status: "error",
    }));
  },
};

/** Dokumentasi: every exported function has a JSDoc block above it. */
const jsdoc: Rule = {
  slug: "jsdoc",
  check(_rel, _name, content) {
    const lines = content.split("\n");
    const hits: RuleHit[] = [];
    for (const n of exportedFunctionNames(content)) {
      const declIdx = lines.findIndex(
        (l) => l.includes(`function ${n}(`) && l.includes("export"),
      );
      if (declIdx === -1) continue;
      let j = declIdx - 1;
      while (j >= 0 && (lines[j] ?? "").trim() === "") j--;
      if (!(j >= 0 && (lines[j] ?? "").includes("*/"))) {
        hits.push({
          rule: "jsdoc",
          line: declIdx + 1,
          snippet: `exported function "${n}" has no JSDoc`,
          status: "error",
        });
      }
    }
    return hits;
  },
};

/**
 * Dokumentasi: incomplete `@param`/`@returns` documentation.
 * A function that has parameters but no `@param`, or that returns a
 * value but no `@returns`, is a warn (§3 "Dokumentasi").
 */
const jsdocTags: Rule = {
  slug: "jsdoc-tags",
  check(_rel, _name, content) {
    const lines = content.split("\n");
    const hits: RuleHit[] = [];
    for (const n of exportedFunctionNames(content)) {
      const declIdx = lines.findIndex(
        (l) => l.includes(`function ${n}(`) && l.includes("export"),
      );
      if (declIdx === -1) continue;
      // Collect the JSDoc block above the declaration.
      let j = declIdx - 1;
      const block: string[] = [];
      while (j >= 0) {
        const t = (lines[j] ?? "").trim();
        if (t.endsWith("*/")) {
          let k = j;
          while (k >= 0 && !(lines[k] ?? "").includes("/**")) k--;
          for (let p = k; p <= j; p++) block.push((lines[p] ?? "").trim());
          break;
        }
        j--;
      }
      const hasParam = block.some((l) => l.startsWith("@param"));
      const hasReturns = block.some((l) => l.startsWith("@returns"));
      const takesParams = /\(\s*\w/.test(
        (lines[declIdx] ?? "") + " " + (lines[declIdx + 1] ?? ""),
      );
      const returnsVoid =
        (lines[declIdx] ?? "").includes(": void") ||
        (lines[declIdx + 1] ?? "").includes(": void");

      const issues: string[] = [];
      if (takesParams && !hasParam) issues.push("missing @param");
      if (!returnsVoid && !hasReturns) issues.push("missing @returns");
      if (issues.length > 0) {
        hits.push({
          rule: "jsdoc-tags",
          line: declIdx + 1,
          snippet: `"${n}": ${issues.join(", ")}`,
          status: "warn",
        });
      }
    }
    return hits;
  },
};

/** State: no top-level `let`/`var` mutable state. */
const noMutableState: Rule = {
  slug: "no-mutable-state",
  check(_rel, _name, content) {
    // `var` anywhere → warn; top-level `let` with reassignment → error.
    const varHits = findLines(content, /^\s*var\s+/m).map((h): RuleHit => ({
      rule: "no-mutable-state",
      line: h.line,
      snippet: h.snippet,
      status: "warn",
    }));
    if (varHits.length > 0) return varHits;
    return findLines(content, /^let\s+[A-Za-z_$][\w$]*\s*=/m).map((h): RuleHit => ({
      rule: "no-mutable-state",
      line: h.line,
      snippet: h.snippet,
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
  explicitExport,
  jsdoc,
  jsdocTags,
  noMutableState,
];

// ---------------------------------------------------------------------------
// Per-file evaluation
// ---------------------------------------------------------------------------

/**
 * Run every rule against one file and produce a single `AuditFinding`.
 * Pure: reads only the supplied `content`.
 *
 * @param rel - project-root-relative path (e.g. `src/functions/scan.ts`)
 * @param content - full file content (UTF-8)
 * @returns the finding for this file (status, triggered rules, details)
 */
export function auditFile(rel: string, content: string): AuditFinding {
  const name = rel.split("/").pop() as string;
  const allHits: RuleHit[] = [];
  for (const rule of AUDIT_RULES) {
    allHits.push(...rule.check(rel, name, content));
  }

  // Empty file → info, no rules applied (§3).
  if (content.trim() === "") {
    return { file: rel, status: "info", rules: [], details: [] };
  }

  let status: AuditStatus = "ok";
  for (const hit of allHits) {
    if (STATUS_RANK[hit.status] > STATUS_RANK[status]) status = hit.status;
  }

  const rules = [...new Set(allHits.map((h) => h.rule))];
  const details: AuditDetail[] = allHits.map((h) => ({
    rule: h.rule,
    line: h.line,
    snippet: h.snippet,
  }));

  return { file: rel, status, rules, details };
}
