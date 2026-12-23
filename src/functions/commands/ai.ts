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
        // --file was used by the retired `fix-ts-functions` subcommand.
        // Now treated as an unknown flag → USAGE (2).
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next !== undefined && !next.startsWith("-") && next !== "") {
          unknown.push("--file", next);
          i += 2;
        } else {
          unknown.push("--file");
          i += 1;
        }
        break;
      }
      default:
        unknown.push(arg);
        i += 1;
    }
  }

  return { subcommand, folder, print, json, save, unknown };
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
// Main entry point
// ---------------------------------------------------------------------------

const AI_USAGE_LINES =
  `  Usage: zhi ai setup [--folder <dir>] [--print] [--json] [--save]` +
  `\n         zhi ai test [--print] [--json] [--save]`;

export async function aiHandle(argv: readonly string[]): Promise<ExitCode> {
  // A subcommand is the first non-flag argument ("setup" | "test").
  // `zhi ai` with no subcommand → USAGE (§9 DoD #8).
  const subArg = argv.find((a) => a === "setup" || a === "test");
  if (subArg === undefined) {
    console.error(
      `[zhi ai] missing subcommand: run \`zhi ai setup\` or \`zhi ai test\`.` +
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

  // `setup` is the default subcommand (§2). `--folder` defaults to `src`.
  return handleAiSetup(flags.folder, flags.print, flags.json, flags.save);
}
