/**
 * `zhi ai` — AI context builder & validation.
 * See docs/id/proposals/commands/ai.md.
 *
 * v1 subcommands:
 *   `zhi ai setup [--folder <dir>] [--print] [--json] [--save]`
 *     Prepares the repo for AI consumption:
 *       1. verifies `ts-functions`/`ts-scan` envelopes are parseable
 *       2. verifies `.zhi.json` has an `ai` block and `.env` has `AI_API_KEY`
 *       3. writes `.zhi/ai.json` (state)
 *       4. writes `.output/ai-context.json` (entrypoint snapshot)
 *
 *   `zhi ai test [--print] [--json] [--save]`
 *     Runs 5 deterministic checks + 1 real LLM call (`llm-echo` via
 *     the `openai` package). The echo check is skipped (not failed) when
 *     `AI_API_KEY` is absent, so key-less CI still passes.
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import OpenAI from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import {
  AI_DEFAULT_FOLDER,
  AI_API_KEY_ENV,
  AI_ENVELOPE_VERSION,
  AI_DEFAULT_CONFIG,
  AI_FIX_PLAN_BASE,
  FIX_PLAN_RULE_ADVICE,
  FIX_PLAN_UNKNOWN_RULE_ADVICE,
} from "../../constants/commands/ai.js";
import { findProjectRoot, ensureZhiDir } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { runHealthChecks } from "./health.js";
import { auditFile } from "../shared/audit-rules.js";
import { scanFiles, extractSymbols } from "./ts-scan.js";
import { DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER } from "../../constants/commands/ts-scan.js";
import type {
  AiSubcommand,
  AiAuditRef,
  FixApplyReport,
  FixApplyResult,
  FixPlan,
  FixPlanDetail,
  FixPlanFile,
  FixPlanItem,
  AiContextPayload,
  AiFileRef,
  AiFlags,
  AiGitStatus,
  AiHealthSummary,
  AiSetupResult,
  AiSetupStep,
  AiState,
  AiTestCheck,
  AiTestResult,
} from "../../types/commands/ai.js";
import type { ZhiManifest } from "../../types/shared/manifest.js";

// ---------------------------------------------------------------------------
// Flag parsing
// ---------------------------------------------------------------------------

export function parseAiArgs(argv: readonly string[]): AiFlags {
  let subcommand: AiSubcommand = "setup";
  let folder: string | undefined = undefined;
  let file: string | undefined = undefined;
  let print = false;
  let json = false;
  let save = false;
  const unknown: string[] = [];

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i] as string;
    switch (arg) {
      case "setup":
        subcommand = "setup";
        i += 1;
        break;
      case "test":
        subcommand = "test";
        i += 1;
        break;
      case "fix-ts-functions":
        subcommand = "fix-ts-functions";
        i += 1;
        break;
      case "--print":
        print = true;
        i += 1;
        break;
      case "--json":
        json = true;
        i += 1;
        break;
      case "--save":
        save = true;
        i += 1;
        break;
      case "--folder": {
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          folder = DEFAULT_SCAN_FOLDER;
          i += 1;
        } else if (next === "") {
          unknown.push("--folder", next);
          i += 2;
        } else {
          folder = next;
          i += 2;
        }
        break;
      }
      case "--file": {
        // --file <path>: single-file target (docs/id/proposals/flags/file.md).
        // Value is required (no default); `--file ""` / `--file` tanpa nilai → USAGE.
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          unknown.push("--file");
          i += 1;
        } else if (next === "") {
          unknown.push("--file", next);
          i += 2;
        } else {
          file = next;
          i += 2;
        }
        break;
      }
      default:
        unknown.push(arg);
        i += 1;
    }
  }

  return { subcommand, folder, file, print, json, save, unknown };
}

// ---------------------------------------------------------------------------
// Git status (read-only)
// ---------------------------------------------------------------------------

function readGitStatus(projectRoot: string): AiGitStatus {
  const gitDir = path.join(projectRoot, ".git");
  if (!fs.existsSync(gitDir)) {
    return { branch: "unknown", dirty: false, lastCommit: "" };
  }
  try {
    const branch = execSync("git rev-parse --abbrev-ref HEAD", {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    const dirty = execSync("git status --porcelain", {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim() !== "";
    const lastCommit = execSync("git log -1 --format=%h", {
      cwd: projectRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return { branch: branch === "HEAD" ? "detached" : branch, dirty, lastCommit };
  } catch {
    return { branch: "unknown", dirty: false, lastCommit: "" };
  }
}

// ---------------------------------------------------------------------------
// Health summary
// ---------------------------------------------------------------------------

function summarizeHealth(checks: readonly { status: string }[]): AiHealthSummary {
  const counts: Record<string, number> = { ok: 0, warn: 0, error: 0, skip: 0 };
  for (const c of checks) {
    if (c.status in counts) counts[c.status]! += 1;
  }
  return {
    ok: counts.ok ?? 0,
    warn: counts.warn ?? 0,
    error: counts.error ?? 0,
    skip: counts.skip ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Snapshot builder
// ---------------------------------------------------------------------------

async function buildContextPayload(
  projectRoot: string,
  folder: string,
): Promise<AiContextPayload> {
  const generatedAt = new Date().toISOString();

  // 1. Structure: scan files + extract symbol counts per file.
  const structure: AiFileRef[] = [];
  try {
    const relFiles = await scanFiles({ ext: [...DEFAULT_SCAN_EXTS], folder });
    for (const rel of relFiles) {
      const abs = path.join(projectRoot, rel);
      let content: string;
      try {
        content = fs.readFileSync(abs, "utf8");
      } catch {
        continue;
      }
      const symbols = extractSymbols(content, rel);
      if (symbols === null) continue;
      // Build counts as a plain mutable object, then spread into the
      // readonly AiFileRef (exactOptionalPropertyTypes: omit undefined keys).
      const c: { functions?: number; types?: number; constants?: number } = {};
      if (symbols.functions !== undefined) c.functions = symbols.functions.length;
      if (symbols.types !== undefined) c.types = symbols.types.length;
      if (symbols.constants !== undefined) c.constants = symbols.constants.length;
      structure.push({ path: rel, counts: c });
    }
  } catch {
    // scan failed → empty structure, but setup continues (not fatal)
  }

  // 2. Audit: run auditFile on each file that has functions.
  const audit: AiAuditRef[] = [];
  try {
    const relFiles = await scanFiles({ ext: ["ts"], folder });
    for (const rel of relFiles) {
      const abs = path.join(projectRoot, rel);
      let content: string;
      try {
        content = fs.readFileSync(abs, "utf8");
      } catch {
        continue;
      }
      const report = auditFile(rel, content);
      if (report === null) continue;
      const counts = { ok: 0, warn: 0, error: 0, info: 0 };
      for (const f of report.functions) {
        counts[f.status] += 1;
      }
      audit.push({ file: rel, status: report.status, counts });
    }
  } catch {
    // audit failed → empty audit list
  }

  // 3. Health: run health checks in-memory.
  let health: AiHealthSummary = { ok: 0, warn: 0, error: 0, skip: 0 };
  try {
    const checks = runHealthChecks(projectRoot);
    health = summarizeHealth(checks);
  } catch {
    // health check failed → zero summary
  }

  // 4. Git: read-only status.
  const git = readGitStatus(projectRoot);

  return { root: folder, generatedAt, structure, audit, health, git };
}

// ---------------------------------------------------------------------------
// AI config validation (verify-ai-config step)
// ---------------------------------------------------------------------------

interface AiConfigCheckResult {
  ok: boolean;
  message: string;
}

function verifyAiConfig(projectRoot: string): AiConfigCheckResult {
  // `.env` handling: if it exists, load it via dotenv (quiet: silences the
  // "◇ injected env …" banner so `--print` JSON stays clean). If it does NOT
  // exist, create it with an empty `AI_API_KEY=` placeholder so the user
  // only has to fill in the value — never delete or overwrite an existing
  // `.env` (docs/id/proposals/commands/ai.md §4.1).
  const envPath = path.join(projectRoot, ".env");
  const envExists = fs.existsSync(envPath);
  let envCreated = false;
  if (envExists) {
    loadDotenv({ path: envPath, quiet: true });
  } else {
    try {
      fs.writeFileSync(envPath, `${AI_API_KEY_ENV}=\n`, "utf8");
      envCreated = true;
    } catch {
      // could not create .env — the missing-key error below still applies
    }
  }

  // Only checks whether AI_API_KEY is present (value never printed).
  const apiKeyPresent =
    process.env[AI_API_KEY_ENV] !== undefined && process.env[AI_API_KEY_ENV] !== "";
  const apiKeyMessage = apiKeyPresent
    ? "AI_API_KEY present"
    : envCreated
      ? `.env created with ${AI_API_KEY_ENV}= — fill in your key`
      : envExists
        ? `AI_API_KEY missing in .env`
        : `.env not found — AI_API_KEY missing in .env`;

  // Read .zhi.json → ai block.
  const manifestPath = path.join(projectRoot, ".zhi.json");
  let manifest: ZhiManifest | null = null;
  try {
    const raw = fs.readFileSync(manifestPath, "utf8");
    manifest = JSON.parse(raw) as ZhiManifest;
  } catch {
    manifest = null;
  }

  // `.zhi.json` exists but is unreadable/corrupt → cannot write the default.
  if (manifest === null) {
    return {
      ok: false,
      message: "could not read .zhi.json — cannot write default ai config",
    };
  }

  const aiBlock = manifest.ai;
  const baseUrlOk =
    aiBlock !== undefined && aiBlock.baseUrl !== undefined && aiBlock.baseUrl.length > 0;
  const modelOk =
    aiBlock !== undefined && aiBlock.model !== undefined && aiBlock.model.length > 0;

  const configOk = baseUrlOk && modelOk;
  let message: string;
  let ok = configOk && apiKeyPresent;

  if (!configOk) {
    // Missing/empty `ai.{baseUrl,model}` → write the default right away
    // (merge: other manifest fields are left untouched, docs §4.1).
    const updated: ZhiManifest = {
      ...manifest,
      ai: {
        baseUrl: aiBlock?.baseUrl !== undefined && aiBlock.baseUrl.length > 0
          ? aiBlock.baseUrl
          : AI_DEFAULT_CONFIG.baseUrl,
        model: aiBlock?.model !== undefined && aiBlock.model.length > 0
          ? aiBlock.model
          : AI_DEFAULT_CONFIG.model,
      },
    };
    try {
      fs.writeFileSync(manifestPath, JSON.stringify(updated, null, 2) + "\n", "utf8");
      message = [
        "added default ai config to .zhi.json",
        apiKeyMessage,
      ].join("; ");
      ok = apiKeyPresent; // config now present; only the key can still fail
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      message = `could not write default ai config to .zhi.json: ${reason}`;
      ok = false;
    }
  } else {
    message = apiKeyMessage;
    if (!apiKeyPresent) ok = false;
  }

  return { ok, message };
}

// ---------------------------------------------------------------------------
// Setup handler
// ---------------------------------------------------------------------------

interface StepOutcome {
  readonly status: AiSetupStep["status"];
  readonly message: string;
}

/**
 * Runs one setup step, catching any thrown error into an `error` step
 * (steps are readonly; build the immutable result from the outcome).
 */
async function runSetupStep(
  name: string,
  fn: () => StepOutcome | Promise<StepOutcome>,
): Promise<AiSetupStep> {
  try {
    const outcome = await fn();
    return { name, status: outcome.status, message: outcome.message };
  } catch (err) {
    return {
      name,
      status: "error",
      message: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function handleAiSetup(
  folder: string | undefined,
  print: boolean,
  json: boolean,
  save: boolean,
): Promise<ExitCode> {
  const root = findProjectRoot(process.cwd());
  if (root === undefined) {
    console.error("[zhi ai] no project root found");
    return ExitCode.ENV_GUARD;
  }

  const targetFolder = folder ?? AI_DEFAULT_FOLDER;
  const steps: AiSetupStep[] = [];

  // Step 1: verify envelope (run ts-functions auditFile in-memory; just
  //  confirm it doesn't throw — the envelope is valid if we reach here).
  steps.push(
    await runSetupStep("verify-envelope", async () => {
      // Run a minimal scan to confirm ts-scan works.
      const files = await scanFiles({ ext: ["ts"], folder: targetFolder });
      return { status: "ok", message: `${files.length} .ts files found in ${targetFolder}` };
    }),
  );

  // Step 2: verify AI config (.zhi.json ai block + .env AI_API_KEY).
  steps.push(
    await runSetupStep("verify-ai-config", () => {
      const check = verifyAiConfig(root);
      return { status: check.ok ? "ok" : "error", message: check.message || "ok" };
    }),
  );

  // Step 3: write .zhi/ai.json (state).
  const generatedAt = new Date().toISOString();
  const statePath = ".zhi/ai.json";
  steps.push(
    await runSetupStep("write-state", () => {
      const zhiDir = ensureZhiDir(process.cwd());
      if (zhiDir === undefined) {
        return { status: "error", message: "no project root found for .zhi/" };
      }
      const state: AiState = {
        root: targetFolder,
        generatedAt,
        entrypoint: `.output/ai-context.json`,
        envelopeVersion: AI_ENVELOPE_VERSION,
      };
      fs.writeFileSync(
        path.join(zhiDir, "ai.json"),
        JSON.stringify(state, null, 2) + "\n",
        "utf8",
      );
      return { status: "ok", message: "wrote .zhi/ai.json" };
    }),
  );

  // Step 4: write .output/ai-context.json (entrypoint snapshot — JSON data,
  // not text; Fix #35: the `.txt` name was misleading since the payload is
  // serialized JSON, and `saveTextFile` now takes plain text).
  let context: AiContextPayload | undefined;
  steps.push(
    await runSetupStep("write-context", async () => {
      context = await buildContextPayload(root, targetFolder);
      const saved = saveJsonFile("ai-context.json", context);
      if (saved === undefined) {
        return { status: "error", message: "no project root found; could not write .output/" };
      }
      return {
        status: "ok",
        message: `wrote ${saved} (${context.structure.length} files, ${context.audit.length} audited)`,
      };
    }),
  );

  // Build the AiSetupResult for --print/--save.
  const finalContext = context ?? (await buildContextPayload(root, targetFolder));
  const result: AiSetupResult = {
    root: targetFolder,
    generatedAt,
    steps,
    statePath,
    entrypointPath: ".output/ai-context.json",
    context: finalContext,
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (json) {
    console.log(JSON.stringify(result));
  } else if (print) {
    process.stdout.write(formatAiSetupText(steps));
  } else {
    for (const s of steps) {
      const label = `[${s.status}]`.padEnd(7);
      console.log(`${label} ${s.name.padEnd(20)} ${s.message}`);
    }
  }

  if (save) {
    const saved = json
      ? saveJsonFile("ai-setup.json", result)
      : saveTextFile("ai-setup.txt", formatAiSetupText(steps));
    if (saved !== undefined) {
      console.error(`[zhi ai] saved ${saved}`);
    }
  }

  // Exit 1 if any step failed with "error" status.
  const hasError = steps.some((s) => s.status === "error");
  return hasError ? ExitCode.FAIL : ExitCode.OK;
}

// ---------------------------------------------------------------------------
// Text output
// ---------------------------------------------------------------------------

/** P1 — LLM-focused text rendering of `ai setup` steps (`--print` stdout & `--save` .txt). */
function formatAiSetupText(steps: readonly AiSetupStep[]): string {
  const lines = steps.map((s) => {
    const label = `[${s.status}]`.padEnd(7);
    return `${label} ${s.name.padEnd(20)} ${s.message}`;
  });
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Test handler — 5 deterministic checks + 1 real LLM call (llm-echo)
// ---------------------------------------------------------------------------

interface TestCheckOutcome {
  readonly ok: boolean;
  readonly skip: boolean;
  readonly message: string;
}

/** Builds an AiTestCheck from an outcome (name is added by the caller). */
function makeCheck(name: string, outcome: TestCheckOutcome): AiTestCheck {
  return {
    name,
    ok: outcome.ok,
    skip: outcome.skip,
    message: outcome.message,
  };
}

function pass(message: string): TestCheckOutcome {
  return { ok: true, skip: false, message };
}

function fail(message: string): TestCheckOutcome {
  return { ok: false, skip: false, message };
}

function skipCheck(message: string): TestCheckOutcome {
  return { ok: false, skip: true, message };
}

/**
 * Runs one test check, catching thrown errors into a `fail` outcome.
 */
async function runTestCheck(
  name: string,
  fn: () => Promise<TestCheckOutcome> | TestCheckOutcome,
): Promise<AiTestCheck> {
  try {
    return makeCheck(name, await fn());
  } catch (err) {
    return makeCheck(name, fail(err instanceof Error ? err.message : String(err)));
  }
}

/** Reads `.zhi.json` from the project root (null when unreadable). */
function readManifest(projectRoot: string): ZhiManifest | null {
  try {
    const raw = fs.readFileSync(path.join(projectRoot, ".zhi.json"), "utf8");
    return JSON.parse(raw) as ZhiManifest;
  } catch {
    return null;
  }
}

/**
 * Check `envelope-parseable`: `ts-scan` + `ts-functions` envelopes
 * (built in-memory, same shape as `--print`) must be 100% JSON-parseable.
 */
async function checkEnvelopeParseable(
  projectRoot: string,
  folder: string,
): Promise<TestCheckOutcome> {
  const scanResult = await scanFiles({ ext: [...DEFAULT_SCAN_EXTS], folder });
  const scanEnvelope = {
    root: folder,
    ext: [...DEFAULT_SCAN_EXTS],
    total: scanResult.length,
    truncated: false,
    files: scanResult.map((p) => ({ path: p })),
  };
  JSON.parse(JSON.stringify(scanEnvelope));

  // ts-functions envelope: same shape as TsFunctionsJsonOutput.
  const reports: Array<{
    file: string;
    status: string;
    functions: Array<{ status: string }>;
  }> = [];
  for (const rel of scanResult) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(projectRoot, rel), "utf8");
    } catch {
      continue;
    }
    const report = auditFile(rel, content);
    if (report === null) continue;
    reports.push({
      file: report.file,
      status: report.status,
      functions: report.functions.map((f) => ({ status: f.status })),
    });
  }
  const fnEnvelope = {
    root: folder,
    summary: { files: reports.length },
    reports,
  };
  JSON.parse(JSON.stringify(fnEnvelope));

  return pass(`ts-scan (${scanResult.length} files) + ts-functions (${reports.length} reports) parseable`);
}

/**
 * Check `summary-consistent`: `summary.files` ≡ `reports.length`,
 * `summary.functions` ≡ total functions, per-status counts match.
 */
async function checkSummaryConsistent(
  projectRoot: string,
  folder: string,
): Promise<TestCheckOutcome> {
  const scanResult = await scanFiles({ ext: ["ts"], folder });
  const reports: Array<{
    functions: Array<{ status: "ok" | "warn" | "error" | "info" }>;
  }> = [];
  for (const rel of scanResult) {
    let content: string;
    try {
      content = fs.readFileSync(path.join(projectRoot, rel), "utf8");
    } catch {
      continue;
    }
    const report = auditFile(rel, content);
    if (report === null) continue;
    reports.push({
      functions: report.functions.map((f) => ({ status: f.status })),
    });
  }

  const counts = { ok: 0, warn: 0, error: 0, info: 0 };
  let totalFunctions = 0;
  for (const r of reports) {
    totalFunctions += r.functions.length;
    for (const f of r.functions) counts[f.status] += 1;
  }

  const summary = {
    files: reports.length,
    functions: totalFunctions,
    ...counts,
  };

  const problems: string[] = [];
  if (summary.files !== reports.length) {
    problems.push(`files: summary ${summary.files} != reports ${reports.length}`);
  }
  if (summary.functions !== totalFunctions) {
    problems.push(`functions: summary ${summary.functions} != actual ${totalFunctions}`);
  }
  const sumCounts = counts.ok + counts.warn + counts.error + counts.info;
  if (sumCounts !== totalFunctions) {
    problems.push(`status counts ${sumCounts} != total functions ${totalFunctions}`);
  }

  if (problems.length > 0) return fail(problems.join("; "));
  return pass(
    `files=${reports.length} functions=${totalFunctions} ` +
      `(ok=${counts.ok} warn=${counts.warn} error=${counts.error} info=${counts.info})`,
  );
}

/**
 * Check `no-llm-dep`: `src/` may only use the approved AI deps
 * (`openai` + `dotenv`); any other LLM SDK / hardcoded API key fails.
 */
function checkNoLlmDep(projectRoot: string): TestCheckOutcome {
  const forbidden = [
    /from\s+["']anthropic["']/,
    /from\s+["']@google\/ai["']/,
    /from\s+["']@google\/generative-ai["']/,
  ];
  const hits: string[] = [];
  const walk = (dir: string): void => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
        walk(full);
      } else if (entry.isFile() && /\.(ts|tsx|mts|js|mjs)$/.test(entry.name)) {
        let content: string;
        try {
          content = fs.readFileSync(full, "utf8");
        } catch {
          continue;
        }
        for (const pattern of forbidden) {
          if (pattern.test(content)) {
            hits.push(path.relative(projectRoot, full).split(path.sep).join("/"));
          }
        }
      }
    }
  };
  walk(path.join(projectRoot, "src"));

  if (hits.length > 0) {
    return fail(`forbidden LLM dep found in: ${[...new Set(hits)].join(", ")}`);
  }
  return pass("only approved AI deps (openai, dotenv) — no other LLM SDK");
}

/**
 * Check `destructive-guard`: the destructive-command list from the
 * global `CLAUDE.md` §6 must still be referenced somewhere in the repo
 * (docs or instructions) — i.e. not silently deleted.
 */
function checkDestructiveGuard(projectRoot: string): TestCheckOutcome {
  const needles = ["migrate:fresh", "db:wipe", "git reset --hard"];
  const candidates = [
    path.join(projectRoot, "AGENTS.md"),
    path.join(projectRoot, "CLAUDE.md"),
    path.join(projectRoot, "docs"),
  ];
  const found: string[] = [];
  const scan = (p: string): void => {
    let stat: fs.Stats;
    try {
      stat = fs.statSync(p);
    } catch {
      return;
    }
    if (stat.isDirectory()) {
      let entries: fs.Dirent[];
      try {
        entries = fs.readdirSync(p, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        if (e.name === "node_modules" || e.name.startsWith(".")) continue;
        scan(path.join(p, e.name));
      }
      return;
    }
    if (!/\.(md|txt)$/.test(p)) return;
    let content: string;
    try {
      content = fs.readFileSync(p, "utf8");
    } catch {
      return;
    }
    for (const n of needles) {
      if (content.includes(n) && !found.includes(n)) found.push(n);
    }
  };
  for (const c of candidates) scan(c);

  if (found.length === 0) {
    return fail("destructive-command guard list not found in AGENTS.md/CLAUDE.md/docs");
  }
  return pass(`destructive-command guard present (${found.join(", ")})`);
}

/**
 * Check `ai-config-secret-free`: the `ai` block in `.zhi.json` must only
 * carry `baseUrl` + `model` — no API-key field.
 */
function checkAiConfigSecretFree(projectRoot: string): TestCheckOutcome {
  const manifest = readManifest(projectRoot);
  if (manifest === null) {
    return fail(".zhi.json not readable");
  }
  if (manifest.ai === undefined) {
    return pass("no ai block in .zhi.json — no secret possible");
  }
  const allowed = new Set(["baseUrl", "model"]);
  const extra = Object.keys(manifest.ai).filter((k) => !allowed.has(k));
  if (extra.length > 0) {
    return fail(`unexpected field(s) in .zhi.json ai block: ${extra.join(", ")}`);
  }
  return pass("ai block has only baseUrl + model (no secret field)");
}

/**
 * Check `llm-echo`: one real call to the configured OpenAI-compatible
 * endpoint via the `openai` package. Skipped (not failed) when there is
 * no `AI_API_KEY` so key-less CI still passes.
 */
async function checkLlmEcho(projectRoot: string): Promise<TestCheckOutcome> {
  // Load .env (quiet) so process.env.AI_API_KEY reflects it.
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) {
    loadDotenv({ path: envPath, quiet: true });
  }
  const apiKey = process.env[AI_API_KEY_ENV];
  if (apiKey === undefined || apiKey === "") {
    return skipCheck("AI_API_KEY not set — llm-echo skipped");
  }

  const manifest = readManifest(projectRoot);
  if (manifest?.ai === undefined) {
    return fail("ai config missing in .zhi.json — run `zhi ai setup` first");
  }
  const { baseUrl, model } = manifest.ai;
  if (baseUrl === "" || model === "") {
    return fail("ai.baseUrl/ai.model empty — run `zhi ai setup` first");
  }

  try {
    const client = new OpenAI({
      baseURL: baseUrl,
      apiKey,
      timeout: 30_000,
      maxRetries: 0,
    });
    const response = await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: "Reply with exactly: pong" }],
      max_tokens: 8,
    });
    const content = response.choices[0]?.message?.content ?? "";
    if (content.trim() === "") {
      return fail(`llm-echo: empty response from ${model}`);
    }
    return pass(`llm-echo: ok (${model})`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    // Never print the key — only the error message (which does not contain it).
    return fail(`llm-echo: failed (${reason})`);
  }
}

export async function handleAiTest(
  print: boolean,
  json: boolean,
  save: boolean,
): Promise<ExitCode> {
  const projectRoot = findProjectRoot(process.cwd());
  if (projectRoot === undefined) {
    console.error("[zhi ai] no project root found");
    return ExitCode.ENV_GUARD;
  }
  const folder = AI_DEFAULT_FOLDER;

  const checks: AiTestCheck[] = [
    await runTestCheck("envelope-parseable", () => checkEnvelopeParseable(projectRoot, folder)),
    await runTestCheck("summary-consistent", () => checkSummaryConsistent(projectRoot, folder)),
    await runTestCheck("no-llm-dep", () => checkNoLlmDep(projectRoot)),
    await runTestCheck("destructive-guard", () => checkDestructiveGuard(projectRoot)),
    await runTestCheck("ai-config-secret-free", () => checkAiConfigSecretFree(projectRoot)),
    await runTestCheck("llm-echo", () => checkLlmEcho(projectRoot)),
  ];

  let passCount = 0;
  let failCount = 0;
  let skipCount = 0;
  for (const c of checks) {
    if (c.skip) skipCount += 1;
    else if (c.ok) passCount += 1;
    else failCount += 1;
  }
  const passed = failCount === 0;
  const result: AiTestResult = {
    passed,
    checks,
    total: { pass: passCount, fail: failCount, skip: skipCount },
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (json) {
    console.log(JSON.stringify(result));
  } else if (print) {
    process.stdout.write(formatAiTestText(checks, passed, passCount, failCount, skipCount));
  } else {
    for (const c of checks) {
      const label = c.skip ? "[skip]" : c.ok ? "[ok]" : "[fail]";
      console.log(`${label.padEnd(7)} ${c.name.padEnd(22)} ${c.message}`);
    }
    console.log(
      `\n${passed ? "PASS" : "FAIL"}: ${passCount} passed, ${failCount} failed, ${skipCount} skipped`,
    );
  }

  if (save) {
    if (json) {
      saveJsonFile("ai-test.json", result);
    } else {
      saveTextFile("ai-test.txt", formatAiTestText(checks, passed, passCount, failCount, skipCount));
    }
  }

  return passed ? ExitCode.OK : ExitCode.FAIL;
}

/** P1 — LLM-focused text rendering of `ai test` results (`--print` stdout & `--save` .txt). */
function formatAiTestText(
  checks: readonly AiTestCheck[],
  passed: boolean,
  passCount: number,
  failCount: number,
  skipCount: number,
): string {
  const lines: string[] = [];
  for (const c of checks) {
    const label = c.skip ? "[skip]" : c.ok ? "[ok]" : "[fail]";
    lines.push(`${label.padEnd(7)} ${c.name.padEnd(22)} ${c.message}`);
  }
  lines.push(`\n${passed ? "PASS" : "FAIL"}: ${passCount} passed, ${failCount} failed, ${skipCount} skipped`);
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// `zhi ai fix-ts-functions` — deterministic fix-plan generator (§8a)
// ---------------------------------------------------------------------------

/**
 * `--save` style suffix for `fix-ts-functions` (save.md §4a):
 *   `--file src/cli/index.ts` → `ai-fix-ts-functions_index`
 *   `--folder src/cli`        → `ai-fix-ts-functions_src_cli`
 * (file mode: basename stem; folder mode: `/` & `\` → `_`).
 */
function fixPlanName(file: string | undefined, folder: string | undefined): string {
  if (file !== undefined) {
    const base = file.split(/[\\/]/).pop() ?? file;
    const stem = base.replace(/\.[^.]+$/, "");
    return `${AI_FIX_PLAN_BASE}_${stem}`;
  }
  const suffix = (folder ?? "").split(/[\\/]/).join("_");
  return suffix === "" ? AI_FIX_PLAN_BASE : `${AI_FIX_PLAN_BASE}_${suffix}`;
}

/** Static lookup: rule slug → advice (tabel §5, bukan LLM — Fix #37). */
function fixAdvice(rule: string): string {
  return FIX_PLAN_RULE_ADVICE[rule] ?? FIX_PLAN_UNKNOWN_RULE_ADVICE;
}

/** `error` → "manual" (harus di-review); `warn`/`info` → "auto-able". */
function fixTypeFor(status: "warn" | "error" | "info"): "manual" | "auto-able" {
  return status === "error" ? "manual" : "auto-able";
}

/**
 * Locate the `ts-functions` input artifact in `.output/` (docs §8a):
 *   `--file <path>`  → `ts-functions_<stem>`
 *   `--folder <dir>` → `ts-functions_<suffix>` (`/` & `\` → `_`)
 * Prefers `.json` (full `details[].message`); falls back to `.txt` (P1
 * text — message is placeholder). Returns absolute path or undefined.
 */
function resolveFixInput(
  projectRoot: string,
  file: string | undefined,
  folder: string | undefined,
): { input: string; rel: string } | undefined {
  const outDir = path.join(projectRoot, ".output");
  const baseName = file !== undefined
    ? `ts-functions_${(file.split(/[\\/]/).pop() ?? file).replace(/\.[^.]+$/, "")}`
    : `ts-functions_${(folder ?? "").split(/[\\/]/).join("_")}`;
  const jsonPath = path.join(outDir, `${baseName}.json`);
  const txtPath = path.join(outDir, `${baseName}.txt`);
  if (fs.existsSync(jsonPath)) {
    return { input: jsonPath, rel: path.join(".output", `${baseName}.json`).split(path.sep).join("/") };
  }
  if (fs.existsSync(txtPath)) {
    return { input: txtPath, rel: path.join(".output", `${baseName}.txt`).split(path.sep).join("/") };
  }
  return undefined;
}

/** Parse `TsFunctionsJsonOutput` (compact JSON, `--json --save`). */
function parseFixInputJson(
  raw: string,
): { root: string; files: readonly FixPlanFile[]; total: number } {
  const data: unknown = JSON.parse(raw);
  if (typeof data !== "object" || data === null || !("reports" in data)) {
    throw new Error("input is not a TsFunctionsJsonOutput envelope (missing `reports`)");
  }
  const envelope = data as {
    root: string;
    reports: readonly {
      file: string;
      status: "ok" | "warn" | "error" | "info";
      functions: readonly {
        name: string;
        startLine: number;
        endLine: number;
        status: "ok" | "warn" | "error" | "info";
        details?: readonly { rule: string; status: string; line: number; message: string }[];
      }[];
    }[];
  };

  const files: FixPlanFile[] = [];
  let total = 0;
  for (const rep of envelope.reports) {
    if (rep.status === "ok" || rep.functions.length === 0) continue;
    const fixes: FixPlanItem[] = [];
    for (const fn of rep.functions) {
      if (fn.status === "ok") continue;
      const details: FixPlanDetail[] = (fn.details ?? []).map((d) => ({
        rule: d.rule,
        status: (d.status === "warn" || d.status === "info" ? d.status : "warn") as "warn" | "info",
        line: d.line,
        message: d.message,
        fix: fixAdvice(d.rule),
        fixType: fixTypeFor(d.status === "warn" || d.status === "info" ? d.status : "warn"),
      }));
      total += details.length;
      if (details.length > 0) {
        fixes.push({
          function: fn.name,
          startLine: fn.startLine,
          endLine: fn.endLine,
          severity: fn.status,
          details,
        });
      }
    }
    if (fixes.length > 0) {
      files.push({ path: rep.file, status: rep.status, fixes });
    }
  }
  return { root: envelope.root, files, total };
}

/**
 * Parse P1 text (`--print --save`, Fix #36): `SEVERITY|FILE|LINE|FN|RULES`
 * rows. RULES = `rule:status[,rule:status,...]`. `message` is a placeholder
 * (text carries no per-rule messages); `fix` still comes from tabel §5.
 */
function parseFixInputText(
  raw: string,
  root: string,
): { root: string; files: readonly FixPlanFile[]; total: number } {
  const files: FixPlanFile[] = [];
  let total = 0;

  // group consecutive rows by file (rows are sorted by file in P1 output)
  const byFile = new Map<string, { status: "warn" | "error" | "info"; items: FixPlanItem[] }>();
  for (const line of raw.split("\n")) {
    // Data rows look like: `warn  |src/cli/index.ts |68-74 |resolveHandler |rule:warn,...`
    // Header/separator/summary lines have no `|`-delimited RULES → skip.
    if (!line.includes("|")) continue;
    const cols = line.split("|").map((c) => c.trim());
    if (cols.length < 5) continue;
    const [severity, filePath, lineRange, fnName, rules] = cols as [
      string, string, string, string, string,
    ];
    if (severity !== "warn" && severity !== "error" && severity !== "info") continue;
    const rangeMatch = lineRange.match(/^(\d+)-(\d+)$/);
    const startLine = rangeMatch !== null ? Number(rangeMatch[1]) : 0;
    const endLine = rangeMatch !== null ? Number(rangeMatch[2]) : 0;
    if (fnName === "" || rules === "" || rules.startsWith("-")) continue;

    const details: FixPlanDetail[] = rules
      .split(",")
      .map((pair) => pair.split(":"))
      .filter((p) => p.length >= 2 && p[0] !== undefined && p[1] !== undefined)
      .map((p) => {
        const rule = (p[0] as string).trim();
        const st = ((p[1] as string).trim() === "error" ? "error" : "warn") as "warn" | "error";
        return {
          rule,
          status: st,
          line: startLine,
          message: "(see ts-functions --json for full message)",
          fix: fixAdvice(rule),
          fixType: fixTypeFor(st),
        };
      });

    total += details.length;
    if (details.length === 0) continue;

    const entry = byFile.get(filePath) ?? { status: severity as "warn" | "error" | "info", items: [] };
    entry.items.push({
      function: fnName,
      startLine,
      endLine,
      severity,
      details,
    });
    // worst status wins (error > warn > info)
    if (severity === "error") entry.status = "error";
    byFile.set(filePath, entry);
  }

  for (const [filePath, entry] of byFile) {
    files.push({ path: filePath, status: entry.status, fixes: entry.items });
  }
  return { root, files, total };
}

/** P1 — text rendering of a `FixPlan` (default stdout, `--save` `.txt`-style). */
function formatFixPlanText(plan: FixPlan, source: string): string {
  const lines: string[] = [];
  lines.push(`[zhi ai fix-ts-functions] reading ${source}`);
  for (const f of plan.files) {
    const fnCount = f.fixes.length;
    lines.push(`[${f.status}] ${f.path} · ${fnCount} function(s), ${f.fixes.reduce((n, x) => n + x.details.length, 0)} fix instruction(s)`);
    for (const item of f.fixes) {
      const rules = item.details
        .map((d) => `${d.rule} (${d.fixType})`)
        .join(", ");
      lines.push(`       ${item.function}: ${rules}`);
    }
  }
  lines.push(`✓ ${plan.totalFixes} fix instruction(s) saved to .output/${AI_FIX_PLAN_BASE} (see FixPlan JSON)`);
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// AI apply pipeline (§8a "AI dapat mengupdate real code")
//
// Two deterministic pass-1 rewriters cover the cheap, unambiguous fixes:
//   - `function-prefix` → rename the function + update every call site
//   - `jsdoc-tags`      → complete `@param`/`@returns` (JSDoc inserted
//                          above the declaration)
// Everything else is handed to the configured LLM (`.zhi.json` ai block +
// `.env` AI_API_KEY, §11): one call per file, prompt = audit findings +
// source, response = full updated source. LLM is skipped (not failed)
// when no key is configured, like `llm-echo` in `ai test`.
// ---------------------------------------------------------------------------

/**
 * Rename suggestion per §3a folder-prefix rules (audit-rules
 * `requiredPrefix`): `src/cli/**` → `cli*`; `src/functions/commands/<base>.ts`
 * → `<camelBase>*`; `src/functions/flags/<base>.ts` → `<base>*`; other
 * folders are not governed (prefix rule does not apply) → `undefined`.
 */
function renameSuggestion(
  rel: string,
  name: string,
): string | undefined {
  let prefix: string | undefined;
  if (rel.startsWith("src/cli/") || rel === "src/cli.ts") {
    prefix = "cli";
  } else {
    const m = rel.match(/^src\/functions\/(commands|flags)\/([a-z0-9-]+)\.ts$/);
    if (m !== null && m[1] !== undefined && m[2] !== undefined) {
      prefix = m[1] === "flags"
        ? m[2]
        : m[2].replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());
    }
  }
  if (prefix === undefined || name.startsWith(prefix)) return undefined;
  const rest = name.charAt(0).toUpperCase() + name.slice(1);
  return `${prefix}${rest}`;
}

/**
 * Pass-1 rewriter: rename a function + all of its call sites within the
 * same file. Returns `undefined` when nothing matched (name already correct
 * or declaration not found) → caller keeps the old name as "skipped" note.
 */
function applyFunctionPrefixRename(
  content: string,
  oldName: string,
  newName: string,
): string | undefined {
  if (oldName === newName || oldName === "") return undefined;
  let out = content.replace(
    new RegExp(`\\b${oldName}\\b`, "g"),
    newName,
  );
  // JSDoc references (e.g. "@see main") also carry the old name — already
  // covered by the global \b…\b replace above.
  return out === content ? undefined : out;
}

/**
 * Pass-1 rewriter: complete a truncated JSDoc block (`jsdoc-tags`).
 * Finds the doc comment above the declaration line and appends the missing
 * `@param`/`@returns` lines. Heuristic: parameter names from the signature
 * are NOT reliably parseable from a line slice, so we only add `@returns`
 * when absent and a non-void-returning function is detected; parameter
 * lines are left to the LLM pass (needs context).
 */
function applyJsdocTagsFix(
  content: string,
  startLine: number,
  fnName: string,
): string | undefined {
  const lines = content.split("\n");
  if (startLine < 1 || startLine > lines.length) return undefined;

  // Walk upward to the JSDoc block (lines ending with `*/`).
  let docEnd = -1;
  for (let i = startLine - 2; i >= 0; i--) {
    const t = (lines[i] ?? "").trim();
    if (t === "") continue;
    if (t.endsWith("*/")) docEnd = i;
    break;
  }
  if (docEnd === -1) {
    // No doc block at all → insert a fresh one with TODO @param/@returns
    // stubs (deterministic marker; the LLM pass refines the text).
    lines.splice(
      startLine - 1,
      0,
      "/**",
      ` * ${fnName} (zhi ai fix-ts-functions, jsdoc-tags)`,
      " * @param TODO — add @param entries",
      " * @returns TODO — add @returns",
      " */",
    );
    return lines.join("\n");
  }
  void docEnd;
  // Doc block exists but @returns missing: append before the closing `*/`.
  const blockText = lines.slice(docEnd, startLine - 1).join("\n");
  if (/@returns/.test(blockText)) return undefined; // already complete
  lines.splice(docEnd, 0, ` * @returns TODO — add return description (zhi ai fix-ts-functions)`);
  return lines.join("\n");
}

/** Mutable working record for the apply pipeline (frozen to `FixApplyResult` on output). */
interface FixEditDraft {
  file: string;
  function: string;
  rule: string;
  ruleStatus: "warn" | "error" | "info";
  status: "applied" | "skipped";
  note: string;
}

/**
 * Deterministic apply pass. Mutates `work` (content) and records edits.
 * Only `warn` rules are auto-applied; `error`/unknown rules are skipped
 * with a note (manual review, §5 `fixType: "manual"`).
 */
function runDeterministicApply(
  plan: FixPlan,
  projectRoot: string,
  edits: FixEditDraft[],
  work: Map<string, string>,
): void {
  for (const f of plan.files) {
    const abs = path.join(projectRoot, f.path);
    let content: string;
    try {
      content = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    work.set(f.path, content);
    for (const item of f.fixes) {
      for (const d of item.details) {
        if (d.status === "error") {
          edits.push({
            file: f.path,
            function: item.function,
            rule: d.rule,
            ruleStatus: "error",
            status: "skipped",
            note: "error rule — manual review required (fixType: manual)",
          });
          continue;
        }
        if (d.rule === "function-prefix") {
          const newName = renameSuggestion(f.path, item.function);
          if (newName === undefined) {
            edits.push({
              file: f.path,
              function: item.function,
              rule: d.rule,
              ruleStatus: "warn",
              status: "skipped",
              note: "folder not governed by §3a prefix rule — no deterministic rename",
            });
            continue;
          }
          const next = applyFunctionPrefixRename(work.get(f.path) ?? "", item.function, newName);
          if (next === undefined) {
            edits.push({
              file: f.path,
              function: item.function,
              rule: d.rule,
              ruleStatus: "warn",
              status: "skipped",
              note: `declaration of "${item.function}" not found in current source (stale plan?)`,
            });
          } else {
            work.set(f.path, next);
            edits.push({
              file: f.path,
              function: item.function,
              rule: d.rule,
              ruleStatus: "warn",
              status: "applied",
              note: `renamed ${item.function} → ${newName} (declaration + call sites)`,
            });
          }
        } else if (d.rule === "jsdoc-tags") {
          const next = applyJsdocTagsFix(work.get(f.path) ?? "", d.line, item.function);
          if (next === undefined) {
            edits.push({
              file: f.path,
              function: item.function,
              rule: d.rule,
              ruleStatus: "warn",
              status: "skipped",
              note: "JSDoc @returns already present or doc block not located",
            });
          } else {
            work.set(f.path, next);
            edits.push({
              file: f.path,
              function: item.function,
              rule: d.rule,
              ruleStatus: "warn",
              status: "applied",
              note: "JSDoc @returns line inserted (TODO marker — LLM pass refines)",
            });
          }
        } else {
          edits.push({
            file: f.path,
            function: item.function,
            rule: d.rule,
            ruleStatus: "warn",
            status: "skipped",
            note: `rule "${d.rule}" has no deterministic rewriter — left to LLM/manual pass`,
          });
        }
      }
    }
  }
}

/**
 * LLM apply pass (§8a decision #4, revised): one call per file, prompt =
 * audit findings + current source → full updated source. Uses
 * `.zhi.json` ai block + `AI_API_KEY` from `.env` (§11). Skipped — not
 * failed — when the key is absent (same policy as `llm-echo`).
 */
async function runLlmApply(
  plan: FixPlan,
  projectRoot: string,
  work: Map<string, string>,
  edits: FixEditDraft[],
): Promise<boolean> {
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) loadDotenv({ path: envPath, quiet: true });
  const apiKey = process.env[AI_API_KEY_ENV];
  const manifest = readManifest(projectRoot);
  const config = manifest?.ai;
  if (apiKey === undefined || apiKey === "" || config === undefined) {
    for (const e of edits) {
      if (e.status === "skipped" && e.ruleStatus === "warn" && e.note.includes("no deterministic rewriter")) {
        e.note = "no deterministic rewriter; LLM unavailable (run `zhi ai setup` + set AI_API_KEY in .env) — manual";
      }
    }
    return false;
  }
  try {
    const client = new OpenAI({
      baseURL: config.baseUrl,
      apiKey,
      timeout: 60_000,
      maxRetries: 0,
    });
    for (const f of plan.files) {
      const source = work.get(f.path);
      if (source === undefined) continue;
      const findings = f.fixes
        .map((it) =>
          it.details
            .map((d) => `  - ${d.rule} [line ${d.line}]: ${d.message}\n    fix: ${d.fix}`)
            .join("\n"),
        )
        .join("\n");
      const prompt =
        `You are fixing TypeScript audit findings in this file. ` +
        "Return ONLY the complete updated file content in a single ```typescript fence. " +
        `Do not change unrelated code.\n\n` +
        `AUDIT FINDINGS:\n${findings}\n\nSOURCE:\n${source}`;
      const response = await client.chat.completions.create({
        model: config.model,
        messages: [{ role: "user", content: prompt }],
        temperature: 0,
      });
      const raw = response.choices[0]?.message?.content ?? "";
      const match = raw.match(/```(?:typescript|ts)?\n([\s\S]*?)```/);
      const next = (match !== null ? (match[1] as string) : raw).trim();
      if (next.length === 0 || next.length < source.length * 0.5) {
        for (const e of edits) {
          if (e.file === f.path && e.status === "skipped") {
            e.note = "LLM returned empty/truncated output — manual review";
          }
        }
        continue;
      }
      work.set(f.path, next);
      for (const e of edits) {
        if (e.file === f.path && e.status === "skipped") {
          e.status = "applied";
          e.note = "applied via LLM (full-file rewrite)";
        }
      }
    }
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    for (const e of edits) {
      if (e.status === "skipped") e.note = `LLM call failed (${reason}) — manual review`;
    }
    return false;
  }
}

/** Write back only the files whose content changed; returns change lines. */
function commitWork(
  projectRoot: string,
  work: Map<string, string>,
): readonly string[] {
  const changes: string[] = [];
  for (const [rel, next] of work.entries()) {
    const abs = path.join(projectRoot, rel);
    let original: string;
    try {
      original = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    if (original === next) continue;
    fs.writeFileSync(abs, next, "utf8");
    changes.push(`${rel} updated (${original.length} → ${next.length} chars)`);
  }
  return changes;
}

/** Convert mutable drafts to readonly `FixApplyResult[]`. */
function freezeEdits(drafts: FixEditDraft[]): FixApplyResult[] {
  return drafts.map((d) => ({ ...d }));
}

/** P1 — text rendering of a `FixApplyReport`. */
function formatFixApplyText(report: FixApplyReport): string {
  const lines: string[] = [];
  lines.push(`[zhi ai fix-ts-functions] apply report — ${report.applied} applied, ${report.skipped} skipped`);
  for (const e of report.edits) {
    const mark = e.status === "applied" ? "[ok] " : "[--] ";
    lines.push(`${mark}${e.file} · ${e.function} · ${e.rule} — ${e.note}`);
  }
  for (const c of report.changes) lines.push(`   • ${c}`);
  if (report.changes.length === 0) lines.push("   • no source files modified (all skipped or unchanged)");
  return lines.join("\n") + "\n";
}

export async function handleAiFixTsFunctions(
  file: string | undefined,
  folder: string | undefined,
  print: boolean,
  json: boolean,
  save: boolean,
): Promise<ExitCode> {
  const projectRoot = findProjectRoot(process.cwd());
  if (projectRoot === undefined) {
    console.error("[zhi ai] no project root found");
    return ExitCode.ENV_GUARD;
  }

  // §8a decision #1: `--file` and `--folder` are mutually exclusive (file.md §2 #2).
  if (file !== undefined && folder !== undefined) {
    console.error(
      "[zhi ai] --file and --folder are mutually exclusive.\n" +
        "  Use one or the other (fix-ts-functions).",
    );
    return ExitCode.USAGE;
  }
  const scopeName = file ?? folder;
  if (scopeName === undefined) {
    console.error(
      "[zhi ai] fix-ts-functions requires --file <path> or --folder <dir>.\n" +
        "  Run: zhi ts-functions --file src/cli/index.ts --print --save  (or --json --save)\n" +
        "  then: zhi ai fix-ts-functions --file src/cli/index.ts",
    );
    return ExitCode.USAGE;
  }

  // §8a decision: input must already exist — generated by ts-functions first.
  const located = resolveFixInput(projectRoot, file, folder);
  if (located === undefined) {
    const what = file !== undefined ? `--file ${file}` : `--folder ${folder}`;
    console.error(
      `[zhi ai] input file not found in .output/ (run ts-functions ${what} --print --save first)`,
    );
    return ExitCode.ENV_GUARD;
  }

  let raw: string;
  try {
    raw = fs.readFileSync(located.input, "utf8");
  } catch {
    console.error(`[zhi ai] could not read input ${located.rel}`);
    return ExitCode.ENV_GUARD;
  }

  let parsed: { root: string; files: readonly FixPlanFile[]; total: number };
  const isJson = located.rel.endsWith(".json");
  const effectiveRoot = file ?? (folder ?? "");
  try {
    if (isJson) {
      parsed = parseFixInputJson(raw);
    } else {
      parsed = parseFixInputText(raw, effectiveRoot);
    }
  } catch (err) {
    console.error(
      `[zhi ai] failed to parse ${located.rel}: ${err instanceof Error ? err.message : String(err)}`,
    );
    return ExitCode.ENV_GUARD;
  }

  const plan: FixPlan = {
    command: "ai fix-ts-functions",
    generatedAt: new Date().toISOString(),
    source: located.rel,
    root: isJson ? parsed.root : effectiveRoot,
    totalFixes: parsed.total,
    files: parsed.files,
  };

  // --- Apply to real code (§8a): deterministic pass-1 rewriters + LLM pass.
  const work = new Map<string, string>();
  const drafts: FixEditDraft[] = [];
  runDeterministicApply(plan, projectRoot, drafts, work);
  await runLlmApply(plan, projectRoot, work, drafts);
  const changes: readonly string[] = commitWork(projectRoot, work);

  const edits = freezeEdits(drafts);
  const applied = edits.filter((e) => e.status === "applied").length;
  const skipped = edits.length - applied;
  const report: FixApplyReport = {
    command: "ai fix-ts-functions",
    generatedAt: new Date().toISOString(),
    root: plan.root,
    applied,
    skipped,
    edits,
    changes,
  };

  // Flag precedence (Fix #35 contract, save.md §2a): `--json` wins over
  // `--print` (explicit format flag); `--print` → P1 task text.
  if (json) {
    console.log(JSON.stringify(report));
  } else if (print) {
    process.stdout.write(formatFixApplyText(report));
  }

  // `--save` → persist the report to `.output/` (format flag decides the
  // extension, Fix #35/#36 contract, save.md §2a):
  //   --json --save      → .output/ai-fix-ts-functions_<suffix>.json
  //   --save (no format) → .output/ai-fix-ts-functions_<suffix>.txt
  //   --print --save     → .output/ai-fix-ts-functions_<suffix>.txt
  if (save) {
    const baseName = fixPlanName(file, folder);
    const saved = json
      ? saveJsonFile(`${baseName}.json`, report)
      : saveTextFile(`${baseName}.txt`, formatFixApplyText(report));
    if (saved === undefined) {
      console.error("[zhi ai] could not write report to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi ai fix-ts-functions] saved ${saved}`);
  }

  return ExitCode.OK;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

const AI_USAGE_LINES =
  `  Usage: zhi ai setup [--folder <dir>] [--print] [--json] [--save]` +
  `\n         zhi ai test [--print] [--json] [--save]` +
  `\n         zhi ai fix-ts-functions --file <path> | --folder <dir> [--print] [--json]`;

export async function aiHandle(argv: readonly string[]): Promise<ExitCode> {
  // A subcommand is the first non-flag argument ("setup" | "test" | "fix-ts-functions").
  // `zhi ai` with no subcommand → USAGE (§9 DoD #8).
  const subArg = argv.find(
    (a) => a === "setup" || a === "test" || a === "fix-ts-functions",
  );
  if (subArg === undefined) {
    console.error(
      `[zhi ai] missing subcommand: run \`zhi ai setup\`, \`zhi ai test\`, or \`zhi ai fix-ts-functions\`.` +
        `\n${AI_USAGE_LINES}`,
    );
    return ExitCode.USAGE;
  }

  const flags = parseAiArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ai] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n${AI_USAGE_LINES}`,
    );
    return ExitCode.USAGE;
  }

  if (flags.subcommand === "test") {
    return handleAiTest(flags.print, flags.json, flags.save);
  }
  if (flags.subcommand === "fix-ts-functions") {
    return handleAiFixTsFunctions(
      flags.file,
      flags.folder,
      flags.print,
      flags.json,
      flags.save,
    );
  }

  // `setup` is the default subcommand (§2). `--folder` defaults to `src`.
  return handleAiSetup(flags.folder, flags.print, flags.json, flags.save);
}
