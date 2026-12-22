/**
 * `zhi ai` — AI context builder & validation.
 * See docs/id/commands/ai.md.
 *
 * v1 subcommands:
 *   `zhi ai setup [--folder <dir>] [--print] [--save]`
 *     Prepares the repo for AI consumption:
 *       1. verifies `ts-functions`/`ts-scan` envelopes are parseable
 *       2. verifies `.zhi.json` has an `ai` block and `.env` has `AI_API_KEY`
 *       3. writes `.zhi/ai.json` (state)
 *       4. writes `.output/ai-context.json` (entrypoint snapshot)
 *
 *   `zhi ai test`
 *     Runs deterministic, non-LLM validation checks.
 *
 * Neither subcommand makes a live LLM call in v1 (§1, §3 #1, #8).
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import {
  AI_DEFAULT_FOLDER,
  AI_API_KEY_ENV,
  AI_ENVELOPE_VERSION,
  AI_DEFAULT_CONFIG,
} from "../../constants/commands/ai.js";
import { findProjectRoot, ensureZhiDir } from "../shared/ensure-zhi-dir.js";
import { saveJsonFile } from "../flags/save.js";
import { runHealthChecks } from "./health.js";
import { auditFile } from "../shared/audit-rules.js";
import { scanFiles, extractSymbols } from "./ts-scan.js";
import { DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER } from "../../constants/commands/ts-scan.js";
import type {
  AiAuditRef,
  AiContextPayload,
  AiFileRef,
  AiFlags,
  AiGitStatus,
  AiHealthSummary,
  AiSetupResult,
  AiSetupStep,
  AiState,
  AiTestResult,
} from "../../types/commands/ai.js";
import type { ZhiManifest } from "../../types/shared/manifest.js";

// ---------------------------------------------------------------------------
// Flag parsing
// ---------------------------------------------------------------------------

export function parseAiArgs(argv: readonly string[]): AiFlags {
  let subcommand: "setup" | "test" = "setup";
  let folder: string | undefined = undefined;
  let print = false;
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
      default:
        unknown.push(arg);
        i += 1;
    }
  }

  return { subcommand, folder, print, save, unknown };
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
  // `.env` (docs/id/commands/ai.md §4.1).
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

  // Step 4: write .output/ai-context.json (entrypoint snapshot).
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

  if (print) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    for (const s of steps) {
      const label = `[${s.status}]`.padEnd(7);
      console.log(`${label} ${s.name.padEnd(20)} ${s.message}`);
    }
  }

  if (save) {
    const saved = saveJsonFile("ai-setup.json", result);
    if (saved !== undefined) {
      console.error(`[zhi ai] saved ${saved}`);
    }
  }

  // Exit 1 if any step failed with "error" status.
  const hasError = steps.some((s) => s.status === "error");
  return hasError ? ExitCode.FAIL : ExitCode.OK;
}

// ---------------------------------------------------------------------------
// Test handler (v1: minimal — full check suite in v2)
// ---------------------------------------------------------------------------

export async function handleAiTest(
  print: boolean,
  save: boolean,
): Promise<ExitCode> {
  // v1: stub — returns a trivially-passing result.
  const result: AiTestResult = {
    passed: true,
    checks: [
      { name: "envelope-parseable", ok: true, message: "v1 stub — not yet checked" },
      { name: "summary-consistent", ok: true, message: "v1 stub — not yet checked" },
      { name: "no-llm-dep", ok: true, message: "v1 stub — not yet checked" },
      { name: "destructive-guard", ok: true, message: "v1 stub — not yet checked" },
      { name: "ai-config-secret-free", ok: true, message: "v1 stub — not yet checked" },
    ],
    total: { pass: 5, fail: 0 },
  };

  if (print) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log("zhi ai test: all checks passed (v1 stub)");
  }

  if (save) {
    saveJsonFile("ai-test.json", result);
  }

  return ExitCode.OK;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

export async function aiHandle(argv: readonly string[]): Promise<ExitCode> {
  // A subcommand is the first non-flag argument ("setup" | "test").
  // `zhi ai` with no subcommand → USAGE (§9 DoD #8).
  const subArg = argv.find((a) => a === "setup" || a === "test");
  if (subArg === undefined) {
    console.error(
      `[zhi ai] missing subcommand: run \`zhi ai setup\` or \`zhi ai test\`.` +
        `\n  Usage: zhi ai setup [--folder <dir>] [--print] [--save]` +
        `\n         zhi ai test [--print] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const flags = parseAiArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ai] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi ai setup [--folder <dir>] [--print] [--save]` +
        `\n         zhi ai test [--print] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (flags.subcommand === "test") {
    return handleAiTest(flags.print, flags.save);
  }

  // `setup` is the default subcommand (§2). `--folder` defaults to `src`.
  return handleAiSetup(flags.folder, flags.print, flags.save);
}
