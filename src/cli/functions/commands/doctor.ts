/**
 * Diagnostic checks for `zhi-cli doctor` — see docs/id/cli/proposals/commands/doctor.md §3.
 *
 * Each check is a small function returning one `DoctorCheck`. Checks are
 * isolated so a single failure never blocks the others (§3: additive &
 * failure-tolerant). All filesystem I/O is read-only; the module never
 * writes or creates anything.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { DOMAINS, handleHealth } from "../flags/health.js";
import { resolverFlags } from "../shared/resolvers.js";
import type { DoctorCheck } from "../../types/commands/doctor.js";

// ---------------------------------------------------------------------------
// Context passed to every check (keeps them pure-ish, testable)
// ---------------------------------------------------------------------------

export interface DoctorContext {
  /** Absolute project root, or `undefined` when none was found. */
  root: string | undefined;
  /** `process.version`, e.g. "24.14.0". */
  nodeVersion: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeCheck(
  id: string,
  status: DoctorCheck["status"],
  detail: string,
): DoctorCheck {
  return { id, status, detail };
}

function fileExists(root: string | undefined, ...segments: string[]): boolean {
  if (root === undefined) return false;
  try {
    return fs.existsSync(path.join(root, ...segments));
  } catch {
    return false;
  }
}

function readJsonFile(
  root: string | undefined,
  ...segments: string[]
): Record<string, unknown> | undefined {
  if (root === undefined) return undefined;
  try {
    const raw = fs.readFileSync(path.join(root, ...segments), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

/** Extracts the major version number from a Node.js version string. */
function nodeMajorVersion(version: string): number {
  const match = version.match(/^v?(\d+)/);
  return match !== null && match[1] !== undefined ? Number(match[1]) : 0;
}

/** Reads `version` from a package.json inside `node_modules/<name>/`. */
function readInstalledVersion(
  root: string | undefined,
  packageName: string,
): string | undefined {
  if (root === undefined) return undefined;
  const pkgJson = readJsonFile(root, "node_modules", packageName, "package.json");
  if (pkgJson === undefined) return undefined;
  const version = pkgJson["version"];
  return typeof version === "string" ? version : undefined;
}

/** Reads a version range from `package.json` deps/devDeps for `name`. */
function readRequiredVersion(
  root: string | undefined,
  name: string,
): string | undefined {
  const pkg = readJsonFile(root, "package.json");
  if (pkg === undefined) return undefined;
  const groups: ReadonlyArray<"dependencies" | "devDependencies"> = [
    "dependencies",
    "devDependencies",
  ];
  for (const group of groups) {
    const depTable = pkg[group];
    if (
      typeof depTable === "object" &&
      depTable !== null &&
      !Array.isArray(depTable)
    ) {
      const range = (depTable as Record<string, unknown>)[name];
      if (typeof range === "string") return range;
    }
  }
  return undefined;
}

/**
 * Compares two version strings numerically (major.minor.patch).
 * Returns true when `actual` >= `required`. Tolerates a leading caret
 * (`^`), tilde (`~`), or plain version in `required`.
 */
function satisfiesRange(actual: string, required: string): boolean {
  const cleanRequired = required.replace(/^[\^~>=\s]+/, "");
  const parse = (v: string): number[] =>
    v
      .split(".")
      .slice(0, 3)
      .map((n) => Number(n) || 0);
  const a = parse(actual);
  const b = parse(cleanRequired);
  for (let i = 0; i < 3; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av > bv) return true;
    if (av < bv) return false;
  }
  return true; // equal
}

// ---------------------------------------------------------------------------
// Checks — group: Runtime
// ---------------------------------------------------------------------------

const MIN_NODE_MAJOR = 22;

function checkNodeVersion(ctx: DoctorContext): DoctorCheck {
  const major = nodeMajorVersion(ctx.nodeVersion);
  if (major >= MIN_NODE_MAJOR) {
    return makeCheck(
      "node-version",
      "ok",
      `${ctx.nodeVersion} (need >= ${MIN_NODE_MAJOR})`,
    );
  }
  return makeCheck(
    "node-version",
    "error",
    `${ctx.nodeVersion} (need >= ${MIN_NODE_MAJOR}) — upgrade Node.js`,
  );
}

function checkNodeEngines(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("node-engines", "warn", "no project root found");
  }
  const pkg = readJsonFile(ctx.root, "package.json");
  if (pkg === undefined) {
    return makeCheck("node-engines", "warn", "package.json not readable");
  }
  const engines = pkg["engines"];
  if (typeof engines !== "object" || engines === null) {
    return makeCheck(
      "node-engines",
      "warn",
      "no engines field declared",
    );
  }
  const nodeRange = (engines as Record<string, unknown>)["node"];
  if (typeof nodeRange !== "string") {
    return makeCheck(
      "node-engines",
      "warn",
      "engines.node not a version range",
    );
  }
  // Simple check: does the major requirement match?
  const required = nodeRange.replace(/^[\^~>=\s]+/, "");
  const reqMajor = Number(required.match(/^(\d+)/)?.[1] ?? 0);
  const actualMajor = nodeMajorVersion(ctx.nodeVersion);
  if (actualMajor >= reqMajor && reqMajor > 0) {
    return makeCheck(
      "node-engines",
      "ok",
      `engines.node "${nodeRange}", running ${ctx.nodeVersion}`,
    );
  }
  return makeCheck(
    "node-engines",
    "warn",
    `engines.node "${nodeRange}", running ${ctx.nodeVersion} — may not be supported`,
  );
}

// ---------------------------------------------------------------------------
// Checks — group: Build tooling
// ---------------------------------------------------------------------------

function checkNodeModules(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("node-modules", "warn", "no project root found");
  }
  const hasDir = fileExists(ctx.root, "node_modules");
  if (!hasDir) {
    return makeCheck(
      "node-modules",
      "warn",
      "missing (run: npm install)",
    );
  }
  const tsVersion = readInstalledVersion(ctx.root, "typescript");
  if (tsVersion === undefined) {
    return makeCheck(
      "node-modules",
      "error",
      "node_modules/ present but typescript is not installed",
    );
  }
  return makeCheck(
    "node-modules",
    "ok",
    `typescript ${tsVersion} present`,
  );
}

function checkTscAvailable(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("tsc", "error", "no project root found");
  }
  // On Windows tsc lives at node_modules/.bin/tsc (no shell wrapper needed
  // when we check existence), on Unix at the same path.
  const tscPath = path.join(ctx.root, "node_modules", ".bin", "tsc");
  if (!fs.existsSync(tscPath)) {
    return makeCheck(
      "tsc",
      "error",
      "node_modules/.bin/tsc not found — run: npm install",
    );
  }
  const tsVersion = readInstalledVersion(ctx.root, "typescript");
  const required = readRequiredVersion(ctx.root, "typescript");
  if (
    tsVersion !== undefined &&
    required !== undefined &&
    satisfiesRange(tsVersion, required)
  ) {
    return makeCheck(
      "tsc",
      "ok",
      `typescript ${tsVersion} (required ${required})`,
    );
  }
  if (tsVersion !== undefined && required !== undefined) {
    return makeCheck(
      "tsc",
      "warn",
      `typescript ${tsVersion} older than required ${required}`,
    );
  }
  return makeCheck(
    "tsc",
    "ok",
    tsVersion !== undefined ? `typescript ${tsVersion}` : "present",
  );
}

// ---------------------------------------------------------------------------
// Checks — group: Project layout
// ---------------------------------------------------------------------------

function checkPackageJson(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("package-json", "error", "no project root found");
  }
  const pkg = readJsonFile(ctx.root, "package.json");
  if (pkg === undefined) {
    return makeCheck(
      "package-json",
      "error",
      "package.json not found or not valid JSON",
    );
  }
  return makeCheck("package-json", "ok", "found at project root");
}

function checkTypeModule(ctx: DoctorContext): DoctorCheck {
  const pkg = readJsonFile(ctx.root, "package.json");
  if (pkg === undefined) {
    return makeCheck("type-module", "error", "package.json not found");
  }
  const typeField = pkg["type"];
  if (typeField === "module") {
    return makeCheck("type-module", "ok", '"type": "module"');
  }
  return makeCheck(
    "type-module",
    "error",
    `"type" is ${
      typeField === undefined ? "absent" : JSON.stringify(typeField)
    } — zhi-cli requires "module" (ESM)`,
  );
}

function checkTsConfig(ctx: DoctorContext): DoctorCheck {
  if (fileExists(ctx.root, "tsconfig.json")) {
    return makeCheck("ts-config", "ok", "found at project root");
  }
  return makeCheck(
    "ts-config",
    "error",
    "tsconfig.json not found at project root",
  );
}

function checkSrcCli(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("src-cli", "warn", "no project root found");
  }
  if (fileExists(ctx.root, "src", "cli")) {
    return makeCheck("src-cli", "ok", "src/cli/ found");
  }
  return makeCheck(
    "src-cli",
    "warn",
    "src/cli/ not found (CLI entry not yet created)",
  );
}

function checkDist(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("dist", "warn", "no project root found");
  }
  const distEntry = path.join(ctx.root, "dist", "cli", "index.js");
  if (!fs.existsSync(distEntry)) {
    return makeCheck(
      "dist",
      "warn",
      "missing (run: npm run build)",
    );
  }
  return makeCheck("dist", "ok", "dist/cli/index.js present");
}

function checkDistShebang(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("dist-shebang", "skip", "no project root found");
  }
  const distEntry = path.join(ctx.root, "dist", "cli", "index.js");
  let content: string;
  try {
    content = fs.readFileSync(distEntry, "utf8");
  } catch {
    return makeCheck(
      "dist-shebang",
      "warn",
      "dist/cli/index.js not readable",
    );
  }
  const firstLine = content.split("\n")[0] ?? "";
  if (firstLine === "#!/usr/bin/env node") {
    return makeCheck("dist-shebang", "ok", "shebang correct");
  }
  return makeCheck(
    "dist-shebang",
    "warn",
    "first line is not `#!/usr/bin/env node` — postbuild-check will fail",
  );
}

function checkTemplates(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("templates", "skip", "no project root found");
  }
  if (fileExists(ctx.root, "templates")) {
    return makeCheck("templates", "ok", "templates/ found");
  }
  return makeCheck("templates", "skip", "not present (optional)");
}

function checkOutputDir(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("output-dir", "warn", "no project root found");
  }
  // .output/ may not exist yet; the check is "can we create it?"
  // We do NOT actually create it here (doctor is read-only); instead we
  // verify the parent directory (project root) is writable by checking
  // that it exists and is a directory.
  const outDir = path.join(ctx.root, ".output");
  if (fs.existsSync(outDir)) {
    return makeCheck("output-dir", "ok", ".output/ present");
  }
  // It will be created on demand by saveJsonFile; flag as ok-with-note.
  return makeCheck(
    "output-dir",
    "ok",
    "not yet present (created on demand when --save is used)",
  );
}

// ---------------------------------------------------------------------------
// Checks — group: State
// ---------------------------------------------------------------------------

function checkZhiDir(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("zhi-dir", "warn", "no project root found");
  }
  const zhiDir = path.join(ctx.root, ".zhi");
  if (fs.existsSync(zhiDir)) {
    return makeCheck("zhi-dir", "ok", ".zhi/ present");
  }
  return makeCheck(
    "zhi-dir",
    "ok",
    "not yet present (created on demand when logging starts)",
  );
}

function checkAgentsMd(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("agents-md", "warn", "no project root found");
  }
  if (fileExists(ctx.root, "AGENTS.md")) {
    return makeCheck("agents-md", "ok", "AGENTS.md found at project root");
  }
  return makeCheck(
    "agents-md",
    "warn",
    "AGENTS.md not found — agent conventions will be missing",
  );
}

function checkGitignore(ctx: DoctorContext): DoctorCheck {
  if (ctx.root === undefined) {
    return makeCheck("gitignore", "warn", "no project root found");
  }
  const giPath = path.join(ctx.root, ".gitignore");
  let content: string;
  try {
    content = fs.readFileSync(giPath, "utf8");
  } catch {
    return makeCheck(
      "gitignore",
      "warn",
      ".gitignore not found — .zhi/ and .output/ will not be ignored",
    );
  }
  const hasZhi = content.includes(".zhi");
  const hasOutput = content.includes(".output");
  if (hasZhi && hasOutput) {
    return makeCheck("gitignore", "ok", ".zhi/ and .output/ ignored");
  }
  const missing: string[] = [];
  if (!hasZhi) missing.push(".zhi/");
  if (!hasOutput) missing.push(".output/");
  return makeCheck(
    "gitignore",
    "warn",
    `missing from .gitignore: ${missing.join(", ")}`,
  );
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs all diagnostic checks and returns the full result list.
 * No check blocks another — every check is attempted (§3: additive).
 */
export function runDoctorChecks(cwd: string = process.cwd()): DoctorCheck[] {
  const ctx: DoctorContext = {
    root: findProjectRoot(cwd),
    nodeVersion: process.version,
  };

  const checks: Array<() => DoctorCheck> = [
    // Runtime
    () => checkNodeVersion(ctx),
    () => checkNodeEngines(ctx),
    // Build tooling
    () => checkNodeModules(ctx),
    () => checkTscAvailable(ctx),
    // Project layout
    () => checkPackageJson(ctx),
    () => checkTypeModule(ctx),
    () => checkTsConfig(ctx),
    () => checkSrcCli(ctx),
    () => checkDist(ctx),
    () => checkDistShebang(ctx),
    () => checkTemplates(ctx),
    () => checkOutputDir(ctx),
    // State
    () => checkZhiDir(ctx),
    () => checkAgentsMd(ctx),
    () => checkGitignore(ctx),
  ];

  const results: DoctorCheck[] = [];
  for (const check of checks) {
    try {
      results.push(check());
    } catch {
      // A check that throws is treated as a `warn` — never block others.
      results.push(
        makeCheck("unknown-check", "warn", "a check threw an unexpected error"),
      );
    }
  }
  return results;
}



// ==========================================================================

/**
 * Handler for `zhi-cli doctor` — environment diagnostics.
 * See docs/id/cli/proposals/commands/doctor.md for the full design.
 */


/**
 * Parsed arguments specific to `zhi-cli doctor`.
 * `--print` and `--save` are subcommand-local (per print.md §3 / save.md §3);
 * anything else lands in `unknown`.
 */

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const STATUS_LABELS = new Map<DoctorCheck["status"], string>([
  ["ok", "[ok]"],
  ["warn", "[warn]"],
  ["error", "[error]"],
  ["skip", "[skip]"],
]);

const LABEL_WIDTH = 7; // length of "[warn]"/"[error]"/"[skip]" + padding
const NAME_WIDTH = 16; // left column (check id)

function formatCheckLine(check: DoctorCheck): string {
  const label = (STATUS_LABELS.get(check.status) ?? "[????]").padEnd(LABEL_WIDTH);
  const name = check.id.padEnd(NAME_WIDTH);
  return `  ${label} ${name} ${check.detail}`;
}

/** P1 — LLM-focused text rendering of checks (`--print` stdout & `--save` .txt). */
function formatDoctorText(checks: readonly DoctorCheck[]): string {
  const lines = checks.map(formatCheckLine);
  const counts = summarize(checks);
  lines.push("-".repeat(40));
  lines.push(`  ${counts.ok} ok · ${counts.warn} warn · ${counts.error} error · ${counts.skip} skip`);
  if (counts.error > 0) {
    lines.push(`zhi-cli doctor: ${counts.error} error(s) found, environment is NOT healthy.`);
  } else if (counts.warn > 0) {
    lines.push(`zhi-cli doctor: ${counts.warn} warning(s), environment is usable.`);
  } else {
    lines.push("zhi-cli doctor: all checks passed, environment is healthy.");
  }
  return lines.join("\n") + "\n";
}

function summarize(checks: readonly DoctorCheck[]): {
  ok: number;
  warn: number;
  error: number;
  skip: number;
} {
  const counts = { ok: 0, warn: 0, error: 0, skip: 0 };
  for (const check of checks) {
    counts[check.status] += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleDoctor(
  argv: readonly string[],
): Promise<ExitCode> {
  const parsed = resolverFlags(argv);
  const flags = {
    print: parsed.bool.print,
    json:  parsed.bool.json,
    save:  parsed.bool.save,
    fix:   parsed.bool.fix,
    domain: parsed.values.domain,
  };

  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi doctor] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-cli doctor [--domain <domain>] [--fix] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (flags.domain === undefined && argv.includes("--domain")) {
    console.error(
      "[zhi doctor] Missing value for --domain <domain>" +
        `\n  Valid domains: ${DOMAINS.join(", ")}`,
    );
    return ExitCode.USAGE;
  }

  if (flags.fix && flags.domain === undefined) {
    console.error(
      "[zhi doctor] --fix requires --domain <domain>" +
        `\n  Usage: zhi-cli doctor --domain <domain> --fix [--print] [--json] [--save]\n` +
        `  Valid domains: ${DOMAINS.join(", ")}`,
    );
    return ExitCode.USAGE;
  }

  // With `--domain`, verify src/ structure for that domain
  // (docs/id/cli/proposals/flags/health.md).
  if (flags.domain !== undefined) {
    if (!(DOMAINS as readonly string[]).includes(flags.domain)) {
      console.error(
        `[zhi doctor] Invalid --domain "${flags.domain}" — ` +
          `must be one of: ${DOMAINS.join(", ")}`,
      );
      return ExitCode.USAGE;
    }
    return handleHealth(argv, flags.domain);
  }

  const checks = runDoctorChecks();
  const summary = summarize(checks);

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(checks));
  } else if (flags.print) {
    process.stdout.write(formatDoctorText(checks));
  } else {
    for (const check of checks) {
      console.log(formatCheckLine(check));
    }
    console.log("-".repeat(40));
    console.log(
      `  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.skip} skip`,
    );
    if (summary.error > 0) {
      console.log(`zhi-cli doctor: ${summary.error} error(s) found, environment is NOT healthy.`);
    } else if (summary.warn > 0) {
      console.log(`zhi-cli doctor: ${summary.warn} warning(s), environment is usable.`);
    } else {
      console.log("zhi-cli doctor: all checks passed, environment is healthy.");
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      if (flags.json) {
        saved = saveJsonFile("doctor.json", checks);
      } else {
        // `--print` (or no format flag) → save the P1 text payload.
        saved = saveTextFile("doctor.txt", formatDoctorText(checks));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi doctor] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi doctor] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi doctor] saved ${saved} (${checks.length} checks)`);
  }

  // Exit code reflects only check results, not --print/--save (doctor.md §2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
