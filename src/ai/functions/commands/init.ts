/**
 * `zhi-ai` domain — handler for `zhi-ai init` (setup, no LLM call).
 *
 * Proposal: docs/id/ai/proposals/commands/init.md
 *
 * Runs four deterministic steps:
 *   1. `verify-envelope`   — ts-scan / ts-functions envelopes parseable
 *   2. `verify-ai-config` — `.zhi.json` ai block + `.env` AI_API_KEY
 *   3. `write-state`      — `.zhi/ai.json`
 *   4. `write-context`    — `.output/ai-context.json`
 *
 * All shared utilities come from `src/cli/*` (imported, never duplicated):
 * `ExitCode`, `resolverFlags`, `findProjectRoot`/`ensureZhiDir`,
 * `saveTextFile`/`saveJsonFile`, `scanFiles`/`extractSymbols`,
 * `runHealthChecks`, `auditFile`, `DEFAULT_SCAN_EXTS`, `ZhiManifest`.
 */

import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import {
  AI_API_KEY_ENV,
  AI_DEFAULT_CONFIG,
  AI_DEFAULT_FOLDER,
  AI_ENVELOPE_VERSION,
} from "../../constants/commands/init.js";
import {
  ensureZhiDir,
  findProjectRoot,
} from "../../../cli/functions/shared/ensure-zhi-dir.js";
import { saveTextFile } from "../../../cli/functions/flags/print.js";
import { saveJsonFile } from "../../../cli/functions/flags/save.js";
import { resolverFlags } from "../../../cli/functions/shared/resolvers.js";
import { runHealthChecks } from "../../../cli/functions/flags/health.js";
import { auditFile } from "../../../cli/functions/shared/audit-rules.js";
import { initGitignore } from "../../../cli/functions/commands/init.js";
import { extractSymbols, scanFiles } from "../../../cli/functions/commands/ts-scan.js";
import { DEFAULT_SCAN_EXTS } from "../../../cli/constants/commands/ts-scan.js";
import type {
  AiAuditRef,
  AiContextPayload,
  AiFileRef,
  AiGitStatus,
  AiHealthSummary,
  AiSetupResult,
  AiSetupStep,
  AiState,
} from "../../types/commands/init.js";
import type { ZhiManifest } from "../../../cli/types/shared/manifest.js";

// ---------------------------------------------------------------------------
// Git status (read-only)
// ---------------------------------------------------------------------------

/**
 * Reads branch / dirty / last-commit via read-only `git` calls
 * (init.md §4.1: only `git status`/`log -1`/`rev-parse`; the working
 * tree is never touched).
 */
function readAiGitStatus(projectRoot: string): AiGitStatus {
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
    return {
      branch: branch === "HEAD" ? "detached" : branch,
      dirty,
      lastCommit,
    };
  } catch {
    return { branch: "unknown", dirty: false, lastCommit: "" };
  }
}

// ---------------------------------------------------------------------------
// Health summary
// ---------------------------------------------------------------------------

/** Collapses health-check statuses into the compact `AiHealthSummary` shape. */
function summarizeAiHealth(checks: readonly { status: string }[]): AiHealthSummary {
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
// Snapshot builder (init.md §4.1: summary-only, no raw file content)
// ---------------------------------------------------------------------------

async function buildAiContextPayload(
  projectRoot: string,
  folder: string,
  scanned?: readonly string[],
): Promise<AiContextPayload> {
  const generatedAt = new Date().toISOString();

  let relFiles: readonly string[] = scanned ?? [];
  if (scanned === undefined) {
    try {
      relFiles = await scanFiles({ ext: [...DEFAULT_SCAN_EXTS], folder });
    } catch {
      // scan failed → empty structure/audit, but setup continues (not fatal)
    }
  }

  // 1. Structure: scan files + extract symbol counts per file.
  const structure: AiFileRef[] = [];
  try {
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
    for (const rel of relFiles.filter((f) => f.endsWith(".ts"))) {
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
    health = summarizeAiHealth(checks);
  } catch {
    // health check failed → zero summary
  }

  // 4. Git: read-only status.
  const git = readAiGitStatus(projectRoot);

  return { root: folder, generatedAt, structure, audit, health, git };
}

// ---------------------------------------------------------------------------
// AI config validation (verify-ai-config step, init.md §4.1 / §6)
// ---------------------------------------------------------------------------

interface AiConfigCheckResult {
  ok: boolean;
  message: string;
}

function verifyAiConfig(projectRoot: string): AiConfigCheckResult {
  // `.env` handling (init.md §4.1): if it exists, load it via dotenv
  // (quiet: silences the banner so `--print` JSON stays clean). If it
  // does NOT exist, create it with an empty `AI_API_KEY=` placeholder
  // — never delete or overwrite an existing `.env`.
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

  // `.env` holds the API key — make sure Git ignores it before the user
  // can stage it (the same managed block `zhi-cli init` writes).
  let gitignoreNote = "";
  if (envCreated) {
    const step = initGitignore(projectRoot);
    gitignoreNote =
      step.status === "error"
        ? ` — WARNING: could not update .gitignore: ${step.detail}`
        : step.status === "ok"
          ? ""
          : " — added .gitignore protection";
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
    // (merge: other manifest fields are left untouched, init.md §4.1).
    const updated: ZhiManifest = {
      ...manifest,
      ai: {
        baseUrl:
          aiBlock?.baseUrl !== undefined && aiBlock.baseUrl.length > 0
            ? aiBlock.baseUrl
            : AI_DEFAULT_CONFIG.baseUrl,
        model:
          aiBlock?.model !== undefined && aiBlock.model.length > 0
            ? aiBlock.model
            : AI_DEFAULT_CONFIG.model,
      },
    };
    try {
      fs.writeFileSync(manifestPath, JSON.stringify(updated, null, 2) + "\n", "utf8");
      message = [
        "added default ai config to .zhi.json",
        apiKeyMessage,
      ].join("; ") + gitignoreNote;
      ok = apiKeyPresent; // config now present; only the key can still fail
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      message = `could not write default ai config to .zhi.json: ${reason}`;
      ok = false;
    }
  } else {
    message = apiKeyMessage + gitignoreNote;
    if (!apiKeyPresent) ok = false;
  }

  return { ok, message };
}

// ---------------------------------------------------------------------------
// Setup step runner
// ---------------------------------------------------------------------------

interface StepOutcome {
  readonly status: AiSetupStep["status"];
  readonly message: string;
}

/**
 * Runs one setup step, catching any thrown error into an `error` step
 * (steps are readonly; build the immutable result from the outcome).
 */
async function runAiSetupStep(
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

/**
 * Handler for `zhi-ai init` — prepares the repo for AI consumption
 * (init.md §2: 4 deterministic steps; exit 0/1/2/3 per init.md §3 #8).
 */
export async function handleAiInit(
  argv: readonly string[],
): Promise<ExitCode> {
  const parsed = parseAiInitArgs(argv);
  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi-ai init] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-ai init [--folder <dir>] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }
  const { folder, print, json, save } = parsed;
  const root = findProjectRoot(process.cwd());
  if (root === undefined) {
    console.error("[zhi-ai] no project root found");
    return ExitCode.ENV_GUARD;
  }

  const targetFolder = folder ?? AI_DEFAULT_FOLDER;
  const steps: AiSetupStep[] = [];

  // Step 1: verify envelope (run a minimal ts-scan to confirm it works).
  let scannedFiles: readonly string[] | undefined;
  steps.push(
    await runAiSetupStep("verify-envelope", async () => {
      scannedFiles = await scanFiles({ ext: [...DEFAULT_SCAN_EXTS], folder: targetFolder });
      const tsCount = scannedFiles.filter((f) => f.endsWith(".ts")).length;
      return {
        status: "ok",
        message: `${tsCount} .ts files found in ${targetFolder}`,
      };
    }),
  );

  // Step 2: verify AI config (.zhi.json ai block + .env AI_API_KEY).
  steps.push(
    await runAiSetupStep("verify-ai-config", () => {
      const check = verifyAiConfig(root);
      return { status: check.ok ? "ok" : "error", message: check.message || "ok" };
    }),
  );

  // Step 3: write .zhi/ai.json (state).
  const generatedAt = new Date().toISOString();
  const statePath = ".zhi/ai.json";
  steps.push(
    await runAiSetupStep("write-state", () => {
      const zhiDir = ensureZhiDir(process.cwd());
      if (zhiDir === undefined) {
        return { status: "error", message: "no project root found for .zhi/" };
      }
      const state: AiState = {
        root: targetFolder,
        generatedAt,
        entrypoint: ".output/ai-context.json",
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
  // not text; the payload is serialized JSON, `saveJsonFile` writes it).
  let context: AiContextPayload | undefined;
  steps.push(
    await runAiSetupStep("write-context", async () => {
      context = await buildAiContextPayload(root, targetFolder, scannedFiles);
      const saved = saveJsonFile("ai-context.json", context);
      if (saved === undefined) {
        return {
          status: "error",
          message: "no project root found; could not write .output/",
        };
      }
      return {
        status: "ok",
        message: `wrote ${saved} (${context.structure.length} files, ${context.audit.length} audited)`,
      };
    }),
  );

  // Build the AiSetupResult for --print/--save.
  const finalContext =
    context ?? (await buildAiContextPayload(root, targetFolder, scannedFiles));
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
    process.stdout.write(formatAiInitText(steps));
  } else {
    for (const s of steps) {
      const label = `[${s.status}]`.padEnd(7);
      console.log(`${label} ${s.name.padEnd(20)} ${s.message}`);
    }
  }

  if (save) {
    const saved = json
      ? saveJsonFile("ai-setup.json", result)
      : saveTextFile("ai-setup.txt", formatAiInitText(steps));
    if (saved !== undefined) {
      console.error(`[zhi-ai] saved ${saved}`);
    }
  }

  // Exit 1 if any step failed with "error" status.
  const hasError = steps.some((s) => s.status === "error");
  return hasError ? ExitCode.FAIL : ExitCode.OK;
}

// ---------------------------------------------------------------------------
// Text output
// ---------------------------------------------------------------------------

/** P1 — LLM-focused text rendering of `zhi-ai init` steps (`--print` & `--save` .txt). */
function formatAiInitText(steps: readonly AiSetupStep[]): string {
  const lines = steps.map((s) => {
    const label = `[${s.status}]`.padEnd(7);
    return `${label} ${s.name.padEnd(20)} ${s.message}`;
  });
  return lines.join("\n") + "\n";
}

/** Parses `zhi-ai init [flags]` via the shared `resolverFlags` data-driven parser. */
export function parseAiInitArgs(argv: readonly string[]): {
  folder: string | undefined;
  print: boolean;
  json: boolean;
  save: boolean;
  unknown: readonly string[];
} {
  const parsed = resolverFlags(argv);
  return {
    folder: parsed.values.folder,
    print: parsed.bool.print,
    json: parsed.bool.json,
    save: parsed.bool.save,
    unknown: parsed.unknown,
  };
}
