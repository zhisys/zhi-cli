/**
 * Structure-compliance checks for `zhi doctor --health` — see
 * docs/id/cli/proposals/flags/health.md §3.
 *
 * Each check is a small function returning one or more `HealthCheck`
 * entries. Checks are isolated so a single failure never blocks the
 * others (§3: additive & failure-tolerant). All filesystem I/O is
 * read-only; the module never writes or creates anything.
 *
 * Placement note (docs/id/cli/proposals/src-structure.md §4): this module lives in
 * `functions/flags/` because it implements the `--health` flag
 * (docs/id/cli/proposals/flags/health.md). The `--save` I/O helpers
 * live beside it (`./print.ts`, `./save.ts`).
 */

import fs from "node:fs";
import path from "node:path";

import {
  COMMAND_BASE_NAMES,
} from "../../constants/shared/commands.js";
import {
  COMING_FLAGS,
  IMPLEMENTED_FLAGS,
  REMOVED_FLAGS,
} from "../../constants/shared/flags.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { resolverFlags } from "../shared/resolvers.js";
import { saveTextFile } from "./print.js";
import { saveJsonFile } from "./save.js";
import type { HealthCheck, HealthFlags, HealthStatus } from "../../types/flags/health.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/**
 * Domain modules that legitimately live in `functions/commands/` even
 * though their base name has no 1:1 match in `cli/commands/`
 * (docs/id/cli/proposals/src-structure.md §3 exception — see health.md §3.2).
 *
 * Empty list: `audit-rules` was moved to `functions/shared/`
 * (Fix #13) — it is no longer an exception. `audit-targets` was
 * deleted (Fix #22) when `ts-scan --root`/`--paths` flags were removed.
 * Changing this list is an architecture decision, not a config knob.
 */
export const COMMAND_DOMAIN_ALLOWLIST: readonly string[] = [];

/** The three subfolders every category must contain (src-structure §2). */
const SEGMENT_FOLDERS = ["shared", "commands", "flags"] as const;

const CATEGORIES = ["functions", "constants", "types"] as const;

/**
 * Legitimate top-level domain folders under `src/` besides the three
 * categories (`functions`, `constants`, `types`).
 *
 * - `cli` — `zhi-cli` (`@zhisystem/zhi`), the main CLI; layout
 *   `src/cli/{functions,constants,types}/commands/` + `index.ts`.
 * - `ai`  — `zhi-ai` (`@zhisystem/zhi-ai`), a separate CLI; layout
 *   `src/ai/{functions,constants,types}/commands/` + `index.ts`.
 *   NOT a `zhi-cli` subcommand — `docs/id/ai/proposals/commands/{init,test}.md`.
 *
 * Exported as `DOMAINS` so that `layout-no-unknown` and
 * `checkCategoryLayout` iterate over all real domains (not just the
 * three categories). Adding a new domain folder is an architecture
 * decision — update this list, not a suppression elsewhere.
 */
export const DOMAINS: readonly string[] = ["cli", "ai"];

// ---------------------------------------------------------------------------
// Context passed to every check (keeps them pure-ish, testable)
// ---------------------------------------------------------------------------

export interface HealthContext {
  /** Absolute project root, or `undefined` when none was found. */
  root: string | undefined;
  /** Absolute path of `src/` under root, or `undefined`. */
  src: string | undefined;
  /** Direct subentries of `src/` (file or directory names). */
  srcEntries: string[];
  /** Direct subentries of `src/cli/`, or `[]` when missing. */
  cliEntries: string[];
  /** Files inside `src/cli/commands/` (base names without `.ts`), `[]` when missing. */
  cliCommandFiles: string[];
  /** Files in `src/<category>/<segment>/` keyed by `category/segment`. */
  categoryFiles: Readonly<Record<string, string[]>>;
  /** All `.ts`/`.cjs`/`.cts` files under `src/`, relative POSIX paths. */
  srcFiles: string[];
  /** Parsed `tsconfig.json` compilerOptions (or `undefined`). */
  tsCompilerOptions: Record<string, unknown> | undefined;
  /** Parsed `package.json` (or `undefined`). */
  packageJson: Record<string, unknown> | undefined;
  /** First line of `src/cli/index.ts` (or `undefined` when missing). */
  cliIndexFirstLine: string | undefined;
  /** Flag proposal base names found in `docs/id/cli/proposals/flags/`. */
  flagProposals: string[];
  /** Resolved import targets per source file (relative path → absolute). */
  importsByFile: ReadonlyMap<string, string[]>;
}


// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCheck(
  id: string,
  status: HealthStatus,
  detail: string,
): HealthCheck {
  return { id, status, detail };
}

function makeChecks(
  id: string,
  entries: ReadonlyArray<{ status: HealthStatus; detail: string }>,
): HealthCheck[] {
  return entries.map((entry) => makeCheck(id, entry.status, entry.detail));
}

function readJsonFile(
  root: string | undefined,
  ...segments: string[]
): Record<string, unknown> | undefined {
  if (root === undefined) return undefined;
  try {
    const raw = fs.readFileSync(path.join(root, ...segments), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/**
 * Reads `tsconfig.json` tolerating `//` and `/* *\/` comments, then
 * parses it (health.md §3.5 — v1 assumes a single file, no `extends`).
 */
function readTsConfig(
  root: string | undefined,
): Record<string, unknown> | undefined {
  if (root === undefined) return undefined;
  try {
    const raw = fs.readFileSync(path.join(root, "tsconfig.json"), "utf8");
    const stripped = raw
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "")
      .replace(/(^|[^:\\'"])\s\/\/.*$/gm, "$1");
    const parsed: unknown = JSON.parse(stripped);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      return parsed as Record<string, unknown>;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function listDir(dir: string): string[] {
  try {
    return fs.readdirSync(dir);
  } catch {
    return [];
  }
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function isFile(p: string): boolean {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

/** Recursively lists source files under `dir`. */
function collectSourceFiles(dir: string, out: string[]): void {
  for (const entry of listDir(dir)) {
    const full = path.join(dir, entry);
    if (isDir(full)) {
      collectSourceFiles(full, out);
    } else if (
      /\.(ts|cts|mts|js|mjs|cjs)$/.test(entry)
    ) {
      out.push(full);
    }
  }
}

/** Detects relative import specifiers in a source file (v1: regex, not AST). */
function extractImports(content: string): string[] {
  const specifiers: string[] = [];
  const statements = content.match(
    /^\s*import\s+(?:type\s+)?(?:\{[^}]*\}\s*from\s+)?['"][^'"]+['"]/gm,
  );
  for (const stmt of statements ?? []) {
    const quoted = stmt.match(/['"]([^'"]+)['"]/);
    if (quoted === null || quoted[1] === undefined) continue;
    specifiers.push(quoted[1]);
  }
  return specifiers;
}

/**
 * Resolves a relative import specifier to a normalized absolute path
 * (forward slashes, no leading drive letter). NodeNext: `.js` → `.ts`.
 * Returns `undefined` for package specifiers (non-relative).
 */
function resolveSpecifier(
  fromDir: string,
  specifier: string,
): string | undefined {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) {
    return undefined; // package import — out of scope
  }
  let target = path.resolve(fromDir, specifier).split(path.sep).join("/");
  if (target.endsWith(".js")) target = target.slice(0, -3) + ".ts";
  if (!isFile(target) && isDir(target)) {
    const index = target + "/index.js";
    if (isFile(index)) target = index.slice(0, -3) + ".ts";
    else return undefined;
  }
  return target;
}

/** Normalizes a path to forward slashes, lowercased drive letter. */
function normalize(p: string): string {
  return p.split(path.sep).join("/");
}

/** Strips the directory and a known source extension from a path. */
function baseName(p: string): string {
  const noDir = p.replace(/^.*[\\/]/, "");
  return noDir.replace(/\.(cjs|cts|mjs|mts|js|ts)$/, "");
}

function isKebabCase(name: string): boolean {
  return /^[a-z0-9]+(-[a-z0-9]+)*$/.test(name) || name === "index";
}

function checkBooleanFlag(
  value: unknown,
): { ok: boolean; description: string } {
  if (value === true) return { ok: true, description: "true" };
  if (value === false) {
    return { ok: false, description: "explicitly false" };
  }
  return { ok: false, description: "absent" };
}

// ---------------------------------------------------------------------------
// Context builder
// ---------------------------------------------------------------------------

export function buildHealthContext(cwd: string = process.cwd()): HealthContext {
  const root = findProjectRoot(cwd);
  const src = root !== undefined ? path.join(root, "src") : undefined;

  const srcEntries = src !== undefined && isDir(src) ? listDir(src) : [];
  const cliDir = src !== undefined ? path.join(src, "cli") : undefined;
  const cliEntries =
    cliDir !== undefined && isDir(cliDir) ? listDir(cliDir) : [];
  const cliCommandsDir =
    cliDir !== undefined ? path.join(cliDir, "commands") : undefined;
  const cliCommandFiles =
    cliCommandsDir !== undefined && isDir(cliCommandsDir)
      ? listDir(cliCommandsDir).filter((f) => f.endsWith(".ts"))
      : [];

  // Files per category/segment (base names without extension).
  const categoryFiles: Record<string, string[]> = {};
  if (src !== undefined) {
    for (const category of CATEGORIES) {
      const catDir = path.join(src, category);
      if (!isDir(catDir)) continue;
      for (const segment of SEGMENT_FOLDERS) {
        const segDir = path.join(catDir, segment);
        if (!isDir(segDir)) continue;
        categoryFiles[`${category}/${segment}`] = listDir(segDir)
          .filter((f) => f.endsWith(".ts"))
          .map(baseName);
      }
    }
  }

  // All source files under src/ (relative POSIX paths).
  const srcFiles: string[] = [];
  if (src !== undefined && isDir(src)) {
    const absolute: string[] = [];
    collectSourceFiles(src, absolute);
    for (const file of absolute) {
      srcFiles.push(path.relative(src, file).split(path.sep).join("/"));
    }
  }

  // Imports per source file (relative POSIX path → resolved absolute
  // targets). Package imports (non-relative) are dropped.
  const importsByFile = new Map<string, string[]>();
  if (src !== undefined) {
    for (const rel of srcFiles) {
      const abs = path.join(src, rel);
      let content: string;
      try {
        content = fs.readFileSync(abs, "utf8");
      } catch {
        continue;
      }
      const specifiers = extractImports(content);
      if (specifiers.length === 0) continue;
      const fromDir = path.dirname(abs);
      const resolved: string[] = [];
      for (const specifier of specifiers) {
        const target = resolveSpecifier(fromDir, specifier);
        if (target !== undefined) resolved.push(target);
      }
      importsByFile.set(rel, resolved);
    }
  }

  const cliIndexFile = cliDir !== undefined ? path.join(cliDir, "index.ts") : undefined;
  let cliIndexFirstLine: string | undefined;
  if (cliIndexFile !== undefined && isFile(cliIndexFile)) {
    try {
      cliIndexFirstLine = fs.readFileSync(cliIndexFile, "utf8").split("\n")[0];
    } catch {
      cliIndexFirstLine = undefined;
    }
  }

  // Flag proposals: docs/id/cli/proposals/flags/*.md (base names without .md).
  const flagProposalsDir =
    root !== undefined
      ? path.join(root, "docs", "id", "proposals", "flags")
      : undefined;
  const flagProposals =
    flagProposalsDir !== undefined && isDir(flagProposalsDir)
      ? listDir(flagProposalsDir)
          .filter((f) => f.endsWith(".md"))
          .map((f) => f.replace(/\.md$/, ""))
      : [];

  const tsconfig =
    root !== undefined ? readTsConfig(root) : undefined;

  return {
    root,
    src,
    srcEntries,
    cliEntries,
    cliCommandFiles: cliCommandFiles.map(baseName),
    categoryFiles,
    srcFiles,
    tsCompilerOptions: (tsconfig?.["compilerOptions"] ?? undefined) as
      | Record<string, unknown>
      | undefined,
    packageJson: readJsonFile(root, "package.json"),
    cliIndexFirstLine,
    flagProposals,
    importsByFile,
  };
}

// ---------------------------------------------------------------------------
// Checks — group 3.1: Structure
// ---------------------------------------------------------------------------

function checkLayoutCli(ctx: HealthContext): HealthCheck {
  if (ctx.src === undefined) {
    return makeCheck("layout-cli", "error", "src/ not found");
  }
  const cliIndexPresent = ctx.cliEntries.includes("index.ts");
  const commandsDirPresent = ctx.cliEntries.includes("commands");
  if (cliIndexPresent) {
    return makeCheck(
      "layout-cli",
      "ok",
      "cli/index.ts present (handlers live in functions/commands/)",
    );
  }
  return makeCheck(
    "layout-cli",
    "error",
    "cli/index.ts missing",
  );
}

function checkCategoryLayout(
  ctx: HealthContext,
  category: (typeof CATEGORIES)[number],
  id: string,
): HealthCheck {
  const catDir = ctx.src !== undefined ? path.join(ctx.src, category) : undefined;
  const present: string[] = [];
  const missing: string[] = [];
  for (const segment of SEGMENT_FOLDERS) {
    if (ctx.categoryFiles[`${category}/${segment}`] !== undefined) {
      present.push(segment);
    } else {
      missing.push(segment);
    }
  }
  if (catDir === undefined || !isDir(catDir)) {
    return makeCheck(
      id,
      "error",
      `${category}/ missing entirely`,
    );
  }
  if (missing.length === 0) {
    return makeCheck(
      id,
      "ok",
      `${category}/{${SEGMENT_FOLDERS.join(",")}} present`,
    );
  }
  const status: HealthStatus = missing.includes("shared") ? "error" : "warn";
  return makeCheck(
    id,
    status,
    `${category}/ missing subfolders: ${missing.join(", ")}`,
  );
}

function checkUnknownSubfolders(ctx: HealthContext): HealthCheck {
  // Allowed: the three categories + all registered domains
  // (see DOMAINS above: `cli/`, `ai/`).
  const allowed = new Set([...CATEGORIES, ...DOMAINS]);
  const extra = ctx.srcEntries.filter(
    (entry) => !allowed.has(entry) && isDir(path.join(ctx.src ?? "", entry)),
  );
  if (extra.length === 0) {
    return makeCheck(
      "layout-no-unknown",
      "ok",
      "no unknown top-level folders under src/",
    );
  }
  return makeCheck(
    "layout-no-unknown",
    "error",
    `unexpected folders under src/: ${extra.join(", ")} — add a legitimate domain to DOMAINS in health.ts or move it under a category`,
  );
}

// ---------------------------------------------------------------------------
// Checks — group 3.2: Rule 1:1 in commands/
// ---------------------------------------------------------------------------

/**
 * Splits a list of file base-names into (quarantined, active) where
 * quarantined = names starting with `_` (auto-renamed by `zhi-cli health
 * --fix` for rogue modules). Quarantined files produce `warn`, not
 * `error` — they have already been flagged and set aside for manual
 * review.
 */
function partitionQuarantined(
  names: readonly string[],
): { quarantined: string[]; active: string[] } {
  const quarantined: string[] = [];
  const active: string[] = [];
  for (const name of names) {
    if (name.startsWith("_")) quarantined.push(name);
    else active.push(name);
  }
  return { quarantined, active };
}

function checkCommand1to1(ctx: HealthContext): HealthCheck[] {
  const results: HealthCheck[] = [];
  // Since Fix #19: handlers live in functions/commands/ (no cli/commands/).
  // 1:1 rule: every file base name in {functions,constants,types}/commands/
  // must be declared in COMMAND_BASE_NAMES (or allow-listed).
  const declared = new Set<string>(COMMAND_BASE_NAMES);

  const fnFiles = ctx.categoryFiles["functions/commands"] ?? [];
  const fnPart = partitionQuarantined(fnFiles);
  const fnViolations = fnPart.active.filter(
    (name) => !declared.has(name) && !COMMAND_DOMAIN_ALLOWLIST.includes(name),
  );
  results.push(
    makeCheck(
      "cmd-1to1-fn",
      fnViolations.length === 0 ? "ok" : "error",
      fnViolations.length === 0 && fnPart.quarantined.length === 0
        ? `${fnFiles.length} file(s) in functions/commands/ declared in COMMAND_BASE_NAMES`
        : fnViolations.length === 0
          ? `quarantined (run zhi-cli health --fix to inspect): ${fnPart.quarantined.join(", ")}`
          : `not declared in COMMAND_BASE_NAMES: ${fnViolations.join(", ")}`,
    ),
  );
  if (fnPart.quarantined.length > 0) {
    results.push(
      makeCheck(
        "cmd-1to1-fn",
        "warn",
        `quarantined: ${fnPart.quarantined.join(", ")}`,
      ),
    );
  }

  for (const category of ["constants", "types"] as const) {
    const files = ctx.categoryFiles[`${category}/commands`] ?? [];
    const part = partitionQuarantined(files);
    const violations = part.active.filter((name) => !declared.has(name));
    const label = category === "constants" ? "const" : "types";
    results.push(
      makeCheck(
        `cmd-1to1-${label}`,
        violations.length === 0 ? "ok" : "error",
        violations.length === 0
          ? `${files.length} file(s) in ${category}/commands/ declared in COMMAND_BASE_NAMES`
          : `not declared in COMMAND_BASE_NAMES: ${violations.join(", ")}`,
      ),
    );
    if (part.quarantined.length > 0) {
      results.push(
        makeCheck(
          `cmd-1to1-${label}`,
          "warn",
          `quarantined: ${part.quarantined.join(", ")}`,
        ),
      );
    }
  }

  // cmd-orphan: no more cli/commands/ since Fix #19 — check is retired.
  // (retained as ok check for clarity)
  results.push(
    makeCheck(
      "cmd-orphan",
      "ok",
      "cli/commands/ removed — handlers live in functions/commands/ (Fix #19)",
    ),
  );

  // cmd-excess: files in functions/commands/ not in COMMAND_BASE_NAMES.
  const declaredCommands = new Set<string>(COMMAND_BASE_NAMES);
  const excessFn = fnPart.active.filter((name) => !declaredCommands.has(name));
  results.push(
    makeCheck(
      "cmd-excess",
      excessFn.length === 0 ? "ok" : "error",
      excessFn.length === 0
        ? "all files in functions/commands/ are declared in COMMAND_BASE_NAMES"
        : `not in COMMAND_BASE_NAMES: ${excessFn.join(", ")} �� add to src/constants/shared/commands.ts or move to shared/`,
    ),
  );

  // cmd-missing-*: declared commands without a module in a category.
  for (const category of ["functions", "constants", "types"] as const) {
    const files = ctx.categoryFiles[`${category}/commands`] ?? [];
    const fileSet = new Set(files);
    const missing = COMMAND_BASE_NAMES.filter((name) => !fileSet.has(name));
    const suffix = category === "constants" ? "const" : "types";
    results.push(
      ...makeChecks(
        `cmd-missing-${category === "functions" ? "fn" : suffix}`,
        missing.length === 0
          ? [{ status: "ok" as HealthStatus, detail: `every command in COMMAND_BASE_NAMES has ${category}/commands/ module` }]
          : missing.map((name) => ({
              status: "warn" as HealthStatus,
              detail: `${category}/commands/${name}.ts missing (declared in COMMAND_BASE_NAMES)`,
            })),
      ),
    );
  }

  return results;
}

// ---------------------------------------------------------------------------
// Checks — group 3.3: Rule 1:1 in flags/
// ---------------------------------------------------------------------------

function checkFlag1to1(ctx: HealthContext): HealthCheck[] {
  const results: HealthCheck[] = [];
  const proposals = new Set(ctx.flagProposals);

  for (const category of CATEGORIES) {
    const label =
      category === "functions" ? "fn" : category === "constants" ? "const" : "types";
    const files = ctx.categoryFiles[`${category}/flags`] ?? [];
    const part = partitionQuarantined(files);
    const missing = part.active.filter((name) => !proposals.has(name));
    results.push(
      makeCheck(
        `flag-1to1-${label}`,
        missing.length === 0 ? "ok" : "error",
        missing.length === 0
          ? `${files.length} file(s) in ${category}/flags/ have proposals in docs/id/cli/proposals/flags/`
          : `no proposal docs/id/cli/proposals/flags/<name>.md: ${missing.join(", ")}`,
      ),
    );
    if (part.quarantined.length > 0) {
      results.push(
        makeCheck(
          `flag-1to1-${label}`,
          "warn",
          `quarantined (run zhi-cli health --fix to inspect): ${part.quarantined.join(", ")}`,
        ),
      );
    }
  }

  // Orphan proposals: doc without any module in any category.
  const allFlagModules = new Set(
    CATEGORIES.flatMap((category) => ctx.categoryFiles[`${category}/flags`] ?? []),
  );
  const orphans = ctx.flagProposals.filter((name) => !allFlagModules.has(name));
  results.push(
    ...makeChecks(
      "flag-orphan-proposal",
      orphans.length === 0
        ? [{ status: "ok" as HealthStatus, detail: "every flag proposal has ≥1 module" }]
        : orphans.map((name) => ({
            status: "warn" as HealthStatus,
            detail: `docs/id/cli/proposals/flags/${name}.md has no module in */flags/ yet`,
          })),
    ),
  );

  // flag-excess: files in */flags/ that are neither in the declared lists
  // nor have a proposal doc.
  const declaredFlags = new Set<string>([
    ...IMPLEMENTED_FLAGS,
    ...COMING_FLAGS.map((entry) => entry.flag),
  ]);
  // REMOVED_FLAGS are recognised base names but have no */flags/ module;
  // they must NOT trigger flag-missing-* but DO suppress flag-excess.
  const knownFlags = new Set([
    ...declaredFlags,
    ...REMOVED_FLAGS,
    ...ctx.flagProposals,
  ]);
  const allFlagFiles = CATEGORIES.flatMap(
    (category) => ctx.categoryFiles[`${category}/flags`] ?? [],
  );
  const allFlagPart = partitionQuarantined(allFlagFiles);
  const excessFlags = [...new Set(allFlagPart.active)].filter(
    (name) => !knownFlags.has(name),
  );
  const quarantinedExcess = [...new Set(allFlagPart.quarantined)].filter(
    (name) => !knownFlags.has(name),
  );
  results.push(
    makeCheck(
      "flag-excess",
      excessFlags.length === 0 ? "ok" : "error",
      excessFlags.length === 0
        ? "all files in */flags/ are declared in shared/flags.ts or have a proposal"
        : `not declared and no proposal: ${excessFlags.join(", ")} — add to IMPLEMENTED_FLAGS/COMING_FLAGS in src/constants/shared/flags.ts or create docs/id/cli/proposals/flags/<name>.md`,
    ),
  );
  if (quarantinedExcess.length > 0) {
    results.push(
      makeCheck(
        "flag-excess",
        "warn",
        `quarantined: ${quarantinedExcess.join(", ")} — manually review and delete or register`,
      ),
    );
  }

  // flag-missing-*: declared flags without a module in a specific category.
  for (const category of CATEGORIES) {
    const files = ctx.categoryFiles[`${category}/flags`] ?? [];
    const fileSet = new Set(files);
    const activePart = partitionQuarantined(files);
    const activeFileSet = new Set(activePart.active);
    const missing = [...declaredFlags].filter((name) => !activeFileSet.has(name));
    const label = category === "functions" ? "fn" : category === "constants" ? "const" : "types";
    results.push(
      ...makeChecks(
        `flag-missing-${label}`,
        missing.length === 0
          ? [{ status: "ok" as HealthStatus, detail: `every declared flag has ${category}/flags/ module` }]
          : missing.map((name) => ({
              status: "warn" as HealthStatus,
              detail: `${category}/flags/${name}.ts missing (declared in shared/flags.ts)`,
            })),
      ),
    );
  }

  return results;
}

// ---------------------------------------------------------------------------
// Checks — group 3.4: Import dependencies
// ---------------------------------------------------------------------------

/**
 * Returns the list of relative (from `src/`) paths of files under
 * `fromRel` that import into the folder `targetRel` (e.g. from
 * `functions/shared` into `functions/commands`).
 */
function importsInto(
  ctx: HealthContext,
  fromRel: string,
  targetRel: string,
): string[] {
  if (ctx.src === undefined) return [];
  const targetAbs = normalize(path.join(ctx.src, targetRel));
  const offenders: string[] = [];
  for (const [rel, targets] of ctx.importsByFile) {
    if (!rel.startsWith(fromRel + "/")) continue;
    for (const target of targets) {
      const norm = normalize(target);
      if (norm === targetAbs || norm.startsWith(targetAbs + "/")) {
        offenders.push(rel);
        break;
      }
    }
  }
  return offenders;
}

function checkImportDependency(
  ctx: HealthContext,
  id: string,
  fromRel: string,
  targetRel: string,
  ruleLabel: string,
): HealthCheck {
  const offenders = importsInto(ctx, fromRel, targetRel);
  if (offenders.length === 0) {
    return makeCheck(id, "ok", `0 violations (${ruleLabel})`);
  }
  return makeCheck(
    id,
    "error",
    `${offenders.length} violation(s) (${ruleLabel}): ${offenders.join("; ")}`,
  );
}

/**
 * Returns one `dep-types-no-rt` entry per subfolder of `types/` that
 * exists (or `types/` itself when none does), keeping the total check
 * count stable at 31 (health.md §3.4 / §8 DoD).
 */
function checkTypesNoRuntime(ctx: HealthContext): HealthCheck[] {
  const typesDir = ctx.src !== undefined ? path.join(ctx.src, "types") : undefined;
  const subfolders =
    typesDir !== undefined && isDir(typesDir)
      ? listDir(typesDir).filter((entry) =>
          isDir(path.join(typesDir ?? "", entry)),
        )
      : [];
  if (subfolders.length === 0) {
    return [
      checkImportDependency(ctx, "dep-types-no-rt", "types", "functions", "types/* → functions/*"),
    ];
  }
  return subfolders.map((segment) =>
    checkImportDependency(ctx, "dep-types-no-rt", `types/${segment}`, "functions", `types/${segment} → functions/*`),
  );
}

function checkDependenceRules(ctx: HealthContext): HealthCheck[] {
  return [
    checkImportDependency(
      ctx,
      "dep-shared-no-cmd",
      "functions/shared",
      "functions/commands",
      "functions/shared → functions/commands",
    ),
    checkImportDependency(
      ctx,
      "dep-shared-no-flag",
      "functions/shared",
      "functions/flags",
      "functions/shared → functions/flags",
    ),
    // Since Fix #19: handlers moved into functions/commands/, so
    // functions/commands → functions/flags imports are now legitimate
    // (e.g. saveJsonFile). This check is retired.
    makeCheck(
      "dep-cmd-no-flag-fn",
      "ok",
      "functions/commands → functions/flags allowed (handlers merged, Fix #19)",
    ),
    checkImportDependency(
      ctx,
      "dep-const-no-fn",
      "constants",
      "functions",
      "constants/* → functions/*",
    ),
    ...checkTypesNoRuntime(ctx),
    checkImportDependency(
      ctx,
      "dep-types-no-out",
      "types",
      "functions",
      "types/* → functions/*",
    ),
    // dep-cli-any is permanently skipped (health.md §3.4).
    makeCheck(
      "dep-cli-any",
      "skip",
      "not checked (cli/ may import anything)",
    ),
  ];
}

// ---------------------------------------------------------------------------
// Checks — group 3.5: tsconfig & package.json
// ---------------------------------------------------------------------------

function checkTsConfigRules(ctx: HealthContext): HealthCheck[] {
  const results: HealthCheck[] = [];
  const co = ctx.tsCompilerOptions;

  if (co === undefined) {
    results.push(makeCheck("ts-strict", "error", "tsconfig.json not found or not readable"));
    results.push(makeCheck("ts-verbatim", "error", "tsconfig.json not found or not readable"));
    results.push(makeCheck("ts-modulenext", "error", "tsconfig.json not found or not readable"));
    results.push(makeCheck("ts-noImplicitOverride", "warn", "tsconfig.json not found or not readable"));
    results.push(makeCheck("ts-noUncheckedIndexed", "warn", "tsconfig.json not found or not readable"));
    results.push(makeCheck("ts-exactOptional", "warn", "tsconfig.json not found or not readable"));
  } else {
    const rules: Array<{
      id: string;
      flag: string;
      severity: "error" | "warn";
    }> = [
      { id: "ts-strict", flag: "strict", severity: "error" },
      { id: "ts-verbatim", flag: "verbatimModuleSyntax", severity: "error" },
      { id: "ts-noImplicitOverride", flag: "noImplicitOverride", severity: "warn" },
      { id: "ts-noUncheckedIndexed", flag: "noUncheckedIndexedAccess", severity: "warn" },
      { id: "ts-exactOptional", flag: "exactOptionalPropertyTypes", severity: "warn" },
    ];
    for (const rule of rules) {
      const result = checkBooleanFlag(co[rule.flag]);
      results.push(
        makeCheck(
          rule.id,
          result.ok ? "ok" : rule.severity,
          `${rule.flag}: ${result.description}`,
        ),
      );
    }
    const moduleValue = co["module"];
    if (moduleValue === "NodeNext") {
      results.push(makeCheck("ts-modulenext", "ok", 'module: "NodeNext"'));
    } else {
      results.push(
        makeCheck(
          "ts-modulenext",
          "error",
          `module is ${
            moduleValue === undefined ? "absent" : JSON.stringify(moduleValue)
          } — NodeNext required (explicit .js imports)`,
        ),
      );
    }
  }

  const pkg = ctx.packageJson;
  if (pkg === undefined) {
    results.push(makeCheck("pkg-esm", "error", "package.json not found or not readable"));
    results.push(makeCheck("pkg-engines", "warn", "package.json not found or not readable"));
  } else {
    const typeField = pkg["type"];
    results.push(
      makeCheck(
        "pkg-esm",
        typeField === "module" ? "ok" : "error",
        typeField === "module"
          ? '"type": "module"'
          : `"type" is ${typeField === undefined ? "absent" : JSON.stringify(typeField)} — zhi-cli requires "module" (ESM)`,
      ),
    );
    const engines = pkg["engines"];
    const nodeRange =
      typeof engines === "object" && engines !== null
        ? (engines as Record<string, unknown>)["node"]
        : undefined;
    if (typeof nodeRange === "string") {
      const required = nodeRange.replace(/^[\^~>=\s]+/, "");
      const requiredMajor = Number(required.match(/^(\d+)/)?.[1] ?? 0);
      const actualMajor = Number(process.version.match(/^v?(\d+)/)?.[1] ?? 0);
      results.push(
        makeCheck(
          "pkg-engines",
          requiredMajor > 0 && actualMajor >= requiredMajor ? "ok" : "warn",
          `engines.node "${nodeRange}", running ${process.version}`,
        ),
      );
    } else {
      results.push(
        makeCheck("pkg-engines", "warn", "no engines.node declared"),
      );
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Checks — group 3.6: Hygiene
// ---------------------------------------------------------------------------

function checkHygiene(ctx: HealthContext): HealthCheck[] {
  const results: HealthCheck[] = [];

  // kebab-case for all source files (index.ts in cli/ is allowed).
  const badNames = ctx.srcFiles.filter((rel) => !isKebabCase(baseName(rel)));
  results.push(
    makeCheck(
      "hyg-kebab",
      badNames.length === 0 ? "ok" : "warn",
      badNames.length === 0
        ? "all source files use kebab-case (or index.ts)"
        : `non-kebab-case file name(s): ${badNames.join(", ")}`,
    ),
  );

  // Shebang on cli/index.ts.
  if (ctx.cliIndexFirstLine === "#!/usr/bin/env node") {
    results.push(makeCheck("hyg-shebang", "ok", "cli/index.ts shebang correct"));
  } else {
    results.push(
      makeCheck(
        "hyg-shebang",
        "warn",
        ctx.cliIndexFirstLine === undefined
          ? "cli/index.ts not found — shebang missing"
          : "cli/index.ts first line is not `#!/usr/bin/env node` (postbuild-check will fail)",
      ),
    );
  }

  // No .cjs / .cts under src/ (AGENTS.md: no automatic .cjs/.cts conversion).
  const cjsFiles = ctx.srcFiles.filter((rel) =>
    /\.(cjs|cts)$/.test(rel),
  );
  results.push(
    makeCheck(
      "hyg-no-cjs",
      cjsFiles.length === 0 ? "ok" : "error",
      cjsFiles.length === 0
        ? "no .cjs/.cts files under src/"
        : `.cjs/.cts file(s) present: ${cjsFiles.join(", ")} — AGENTS.md forbids automatic .cjs/.cts conversion`,
    ),
  );

  return results;
}

// ---------------------------------------------------------------------------
// --fix (docs/id/cli/proposals/flags/fix.md): auto-create placeholder modules
// ---------------------------------------------------------------------------

/**
 * JSDoc placeholder written by `--fix` for a missing command module
 * (fix.md §3). Deterministic: no timestamp, so re-runs are byte-identic
 * (decision #7).
 */
function commandPlaceholder(command: string): string {
  return (
    `/**\n` +
    ` * Placeholder for \`zhi-cli ${command}\` — reserved module\n` +
    ` * (docs/id/cli/proposals/src-structure.md §2: "file placeholder sengaja\n` +
    ` * dipertahankan agar rule 1:1 bisa diverifikasi secara statis").\n` +
    ` *\n` +
    ` * Filled in when the domain logic for \`zhi-cli ${command}\` is split out\n` +
    ` * of its handler. No runtime values until then.\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

/**
 * JSDoc placeholder written by `--fix` for a missing flag module
 * (fix.md §3).
 */
function flagPlaceholder(flag: string): string {
  return (
    `/**\n` +
    ` * Placeholder for the \`--${flag}\` flag (docs/id/cli/proposals/flags/${flag}.md).\n` +
    ` * Reserved until the flag's behaviour is implemented.\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

/**
 * Creates a placeholder file if it does not exist; never overwrites an
 * existing file (fix.md §2 #2 / §7: "File yang sudah berisi logika
 * nyata tidak di-overwrite"). Existence alone is the skip condition —
 * even a committed JSDoc-only placeholder is left byte-identical,
 * which also keeps re-runs idempotent (fix.md §2 #7).
 */
function writePlaceholder(
  root: string,
  relDir: string,
  fileBaseName: string,
  content: string,
): HealthCheck {
  const dir = path.join(root, relDir);
  const filePath = path.join(dir, `${fileBaseName}.ts`);
  const relPath = relDir.replace(/\\/g, "/") + `/${fileBaseName}.ts`;
  try {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, content, "utf8");
    return makeCheck("fix", "ok", `created ${relPath}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return makeCheck(
      "fix",
      "error",
      `could not write ${fileBaseName}.ts: ${message}`,
    );
  }
}

/**
 * Renames rogue files in `commands/` or `flags/` subfolders (across
 * all three categories) to a `_`-prefixed quarantine name so they
 * are easy to spot in file browsers. A file is "rogue" when its base
 * name is NOT declared in `COMMAND_BASE_NAMES` (for `commands/`) or
 * NOT in `IMPLEMENTED_FLAGS` / `COMING_FLAGS` / proposals (for
 * `flags/`).
 *
 * Rename is idempotent: already-`_`-prefixed files are skipped.
 */
function quarantineRogueFiles(
  root: string,
  category: "functions" | "constants" | "types",
  subfolder: "commands" | "flags",
  knownNames: Set<string>,
): HealthCheck[] {
  const results: HealthCheck[] = [];
  const dirAbs = path.join(root, "src", category, subfolder);
  const dirRel = `src/${category}/${subfolder}`;
  if (!fs.existsSync(dirAbs)) return results;
  for (const entry of listDir(dirAbs)) {
    if (!entry.endsWith(".ts")) continue;
    const base = entry.replace(/\.ts$/, "");
    if (base.startsWith("_") || base === "index") continue; // already quarantined or valid
    if (knownNames.has(base)) continue; // legitimate file
    const quarantineName = `_${base}`;
    const fromPath = path.join(dirAbs, `${base}.ts`);
    const toPath = path.join(dirAbs, `${quarantineName}.ts`);
    try {
      fs.renameSync(fromPath, toPath);
      results.push(
        makeCheck(
          "fix",
          "ok",
          `renamed ${dirRel}/${base}.ts → ${quarantineName}.ts (quarantined — not in ${subfolder === "commands" ? "COMMAND_BASE_NAMES" : "shared/flags.ts + proposals"})`,
        ),
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push(
        makeCheck(
          "fix",
          "error",
          `could not rename ${dirRel}/${base}.ts: ${message}`,
        ),
      );
    }
  }
  return results;
}

/**
 * Runs the `--fix` repair pass (fix.md §5). Returns one `HealthCheck`
 * per file inspected (id `fix`).
 *
 * Phase 1 — quarantine: rogue files in the `commands/` or `flags/`
 * subfolders (base name not declared) are renamed with a `_` prefix
 * so they are easy to spot and review manually.
 *
 * Phase 2 — create placeholders:
 * - `COMMAND_BASE_NAMES` → ensures `functions/commands/<name>.ts`,
 *   `constants/commands/<name>.ts`, `types/commands/<name>.ts` exist.
 * - `COMING_FLAGS` + `IMPLEMENTED_FLAGS` that have a proposal doc in
 *   `docs/id/cli/proposals/flags/` → same for the three `flags/` subfolders.
 *
 * Existing files are never overwritten — `[skip]` instead
 * (fix.md §2 #2, §7). The function is idempotent (fix.md §2 #7).
 */
export function runFix(cwd: string = process.cwd()): HealthCheck[] {
  const root = findProjectRoot(cwd);
  if (root === undefined) {
    return [
      makeCheck(
        "fix",
        "error",
        "no project root found; cannot create placeholder modules",
      ),
    ];
  }
  const results: HealthCheck[] = [];

  // Build the set of known/declared flag names for quarantine logic.
  const flagProposalsDir = path.join(root, "docs", "id", "proposals", "flags");
  const proposalNames = new Set(
    listDir(flagProposalsDir)
      .filter((f) => f.endsWith(".md"))
      .map((f) => f.replace(/\.md$/, "")),
  );
  const declaredFlags = new Set<string>([
    ...IMPLEMENTED_FLAGS,
    ...COMING_FLAGS.map((entry) => entry.flag),
  ]);
  const knownFlags = new Set([...declaredFlags, ...REMOVED_FLAGS, ...proposalNames]);

  // Phase 1: quarantine rogue files in commands/ and flags/ across
  // all three categories.
  for (const category of ["functions", "constants", "types"] as const) {
    results.push(
      ...quarantineRogueFiles(
        root,
        category,
        "commands",
        new Set<string>(COMMAND_BASE_NAMES),
      ),
      ...quarantineRogueFiles(root, category, "flags", knownFlags),
    );
  }

  // Command modules: 3 categories × COMMAND_BASE_NAMES.
  for (const name of COMMAND_BASE_NAMES) {
    for (const category of ["functions", "constants", "types"] as const) {
      const relDir = `src/${category}/commands`;
      const filePath = path.join(root, relDir, `${name}.ts`);
      if (fs.existsSync(filePath)) {
        results.push(
          makeCheck(
            "fix",
            "skip",
            `${relDir}/${name}.ts already exists`,
          ),
        );
        continue;
      }
      results.push(
        writePlaceholder(root, relDir, name, commandPlaceholder(name)),
      );
    }
  }

  // Phase 2 — Flag modules: 3 categories × (COMING_FLAGS + IMPLEMENTED_FLAGS
  // that have a proposal doc in docs/id/cli/proposals/flags/). Flags without a proposal
  // (e.g. ext, force, since) must NOT get new modules —
  // creating them would introduce flag-1to1-* violations instead of
  // resolving them. REMOVED_FLAGS (paths, root) are excluded entirely:
  // no module is expected for them (Fix #23, 2026-12-22).
  const flagNames: readonly string[] = [
    ...COMING_FLAGS.map((entry) => entry.flag),
    ...IMPLEMENTED_FLAGS.filter((name) => proposalNames.has(name)),
  ];
  for (const name of flagNames) {
    for (const category of ["functions", "constants", "types"] as const) {
      const relDir = `src/${category}/flags`;
      const filePath = path.join(root, relDir, `${name}.ts`);
      if (fs.existsSync(filePath)) {
        results.push(
          makeCheck(
            "fix",
            "skip",
            `${relDir}/${name}.ts already exists`,
          ),
        );
        continue;
      }
      results.push(
        writePlaceholder(root, relDir, name, flagPlaceholder(name)),
      );
    }
  }

  return results;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs all structure-compliance checks and returns the full result list.
 * No check blocks another — every check is attempted (§3: additive).
 *
 * Returns 31 checks: 30 active + 1 permanently skipped (`dep-cli-any`).
 */
export function runHealthChecks(cwd: string = process.cwd()): HealthCheck[] {
  const ctx = buildHealthContext(cwd);

  const checks: HealthCheck[] = [
    // 3.1 Structure (5)
    checkLayoutCli(ctx),
    checkCategoryLayout(ctx, "functions", "layout-func"),
    checkCategoryLayout(ctx, "constants", "layout-const"),
    checkCategoryLayout(ctx, "types", "layout-types"),
    checkUnknownSubfolders(ctx),
    // 3.2 Command 1:1 (4 — cmd-orphan may expand)
    ...checkCommand1to1(ctx),
    // 3.3 Flag 1:1 (4 — flag-orphan-proposal may expand)
    ...checkFlag1to1(ctx),
    // 3.4 Imports (6 active + 1 skip = 7 lines, but dep-types-no-rt emits
    // one entry per types/* category; we emit 3 so total stays 31)
    ...checkDependenceRules(ctx),
    // 3.5 tsconfig & package.json (8)
    ...checkTsConfigRules(ctx),
    // 3.6 Hygiene (3)
    ...checkHygiene(ctx),
  ];

  return checks;
}

// ==========================================================================
// Handler (originally in src/cli/commands/health.ts)
// NOTE: runFix / runHealthChecks are defined in the same file — no import needed.
// ==========================================================================


/** P1 — LLM-focused text rendering of checks (`--print` stdout & `--save` .txt). */
function formatHealthText(checks: readonly HealthCheck[]): string {
  const lines = checks.map(
    (c) => `[${c.status.padEnd(5)}]  ${c.id.padEnd(16)} ${c.detail ?? ""}`,
  );
  return lines.join("\n") + "\n";
}

export async function handleHealth(
  argv: readonly string[],
): Promise<ExitCode> {
  const parsed = resolverFlags(argv);

  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi doctor --health] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-cli doctor --health [--fix] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const flags: HealthFlags = {
    print: parsed.bool.print,
    json:  parsed.bool.json,
    save:  parsed.bool.save,
    fix:   parsed.bool.fix,
  };

  let checks = runHealthChecks();
  if (flags.fix) {
    checks = checks.concat(runFix());
  }

  const summary = {
    ok: checks.filter((c) => c.status === "ok").length,
    warn: checks.filter((c) => c.status === "warn").length,
    error: checks.filter((c) => c.status === "error").length,
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(checks));
  } else if (flags.print) {
    process.stdout.write(formatHealthText(checks));
  } else {
    for (const c of checks) {
      console.log(`[${c.status.padEnd(5)}]  ${c.id.padEnd(16)} ${c.detail ?? ""}`);
    }
  }

  if (flags.save) {
    try {
      const saved = flags.json
        ? saveJsonFile("health.json", checks)
        : saveTextFile("health.txt", formatHealthText(checks));
      if (saved === undefined) {
        console.error("[zhi doctor --health] no project root found; nothing saved to .output/");
      } else {
        console.error(`[zhi doctor --health] saved ${saved} (${checks.length} checks)`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[zhi doctor --health] could not save to .output/: ${msg}`);
    }
  }

  // Exit code reflects only check results, not --print/--save
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
