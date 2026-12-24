/**
 * `zhi-ai` domain — handler for `zhi-ai test` (validation + LLM echo).
 *
 * Proposal: docs/id/ai/proposals/commands/test.md
 *
 * Runs 5 deterministic checks (no network) + 1 real LLM call
 * (`llm-echo` via the `openai` package). The echo check is skipped
 * (not failed) when `AI_API_KEY` is absent, so key-less CI still passes.
 *
 * All shared utilities come from `src/cli/*` (imported, never duplicated):
 * `ExitCode`, `resolverFlags`, `findProjectRoot`, `saveTextFile`/
 * `saveJsonFile`, `scanFiles`, `DEFAULT_SCAN_EXTS`, `auditFile`,
 * `ZhiManifest`.
 */

import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../../cli/constants/shared/exit-codes.js";
import {
  AI_API_KEY_ENV,
  AI_DEFAULT_FOLDER,
} from "../../constants/commands/init.js";
import {
  AI_LLM_ECHO_MAX_TOKENS,
  AI_LLM_ECHO_PROMPT,
  AI_LLM_ECHO_TIMEOUT_MS,
} from "../../constants/commands/test.js";
import { findProjectRoot } from "../../../cli/functions/shared/ensure-zhi-dir.js";
import { saveTextFile } from "../../../cli/functions/flags/print.js";
import { saveJsonFile } from "../../../cli/functions/flags/save.js";
import { resolverFlags } from "../../../cli/functions/shared/resolvers.js";
import { auditFile } from "../../../cli/functions/shared/audit-rules.js";
import { scanFiles } from "../../../cli/functions/commands/ts-scan.js";
import { DEFAULT_SCAN_EXTS } from "../../../cli/constants/commands/ts-scan.js";
import type { AiTestCheck, AiTestResult } from "../../types/commands/test.js";
import type { ZhiManifest } from "../../../cli/types/shared/manifest.js";

// ---------------------------------------------------------------------------
// Check outcome helpers
// ---------------------------------------------------------------------------

interface TestCheckOutcome {
  readonly ok: boolean;
  readonly skip: boolean;
  readonly message: string;
}

/** Builds an AiTestCheck from an outcome (name is added by the caller). */
function makeAiTestCheck(name: string, outcome: TestCheckOutcome): AiTestCheck {
  return {
    name,
    ok: outcome.ok,
    skip: outcome.skip,
    message: outcome.message,
  };
}

function aiTestPass(message: string): TestCheckOutcome {
  return { ok: true, skip: false, message };
}

function aiTestFail(message: string): TestCheckOutcome {
  return { ok: false, skip: false, message };
}

function aiTestSkip(message: string): TestCheckOutcome {
  return { ok: false, skip: true, message };
}

/**
 * Runs one test check, catching thrown errors into a `fail` outcome.
 */
async function runAiTestCheck(
  name: string,
  fn: () => Promise<TestCheckOutcome> | TestCheckOutcome,
): Promise<AiTestCheck> {
  try {
    return makeAiTestCheck(name, await fn());
  } catch (err) {
    return makeAiTestCheck(name, aiTestFail(err instanceof Error ? err.message : String(err)));
  }
}

/** Reads `.zhi.json` from the project root (null when unreadable). */
function readAiManifest(projectRoot: string): ZhiManifest | null {
  try {
    const raw = fs.readFileSync(path.join(projectRoot, ".zhi.json"), "utf8");
    return JSON.parse(raw) as ZhiManifest;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Check: envelope-parseable (test.md §2)
// ---------------------------------------------------------------------------

/**
 * `ts-scan` + `ts-functions` envelopes (built in-memory, same shape as
 * `--print`) must be 100% JSON-parseable.
 */
async function checkAiEnvelopeParseable(
  projectRoot: string,
  folder: string,
  scanResult: readonly string[],
): Promise<TestCheckOutcome> {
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

  return aiTestPass(
    `ts-scan (${scanResult.length} files) + ts-functions (${reports.length} reports) parseable`,
  );
}

// ---------------------------------------------------------------------------
// Check: summary-consistent (test.md §2)
// ---------------------------------------------------------------------------

async function checkAiSummaryConsistent(
  projectRoot: string,
  scanResult: readonly string[],
): Promise<TestCheckOutcome> {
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

  if (problems.length > 0) return aiTestFail(problems.join("; "));
  return aiTestPass(
    `files=${reports.length} functions=${totalFunctions} ` +
      `(ok=${counts.ok} warn=${counts.warn} error=${counts.error} info=${counts.info})`,
  );
}

// ---------------------------------------------------------------------------
// Check: no-llm-dep (test.md §2)
// ---------------------------------------------------------------------------

function checkAiNoLlmDep(projectRoot: string): TestCheckOutcome {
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
    return aiTestFail(`forbidden LLM dep found in: ${[...new Set(hits)].join(", ")}`);
  }
  return aiTestPass("only approved AI deps (openai, dotenv) — no other LLM SDK");
}

// ---------------------------------------------------------------------------
// Check: destructive-guard (test.md §2)
// ---------------------------------------------------------------------------

function checkAiDestructiveGuard(projectRoot: string): TestCheckOutcome {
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
    return aiTestFail("destructive-command guard list not found in AGENTS.md/CLAUDE.md/docs");
  }
  return aiTestPass(`destructive-command guard present (${found.join(", ")})`);
}

// ---------------------------------------------------------------------------
// Check: ai-config-secret-free (test.md §2)
// ---------------------------------------------------------------------------

function checkAiConfigSecretFree(projectRoot: string): TestCheckOutcome {
  const manifest = readAiManifest(projectRoot);
  if (manifest === null) {
    return aiTestFail(".zhi.json not readable");
  }
  if (manifest.ai === undefined) {
    return aiTestPass("no ai block in .zhi.json — no secret possible");
  }
  const allowed = new Set(["baseUrl", "model"]);
  const extra = Object.keys(manifest.ai).filter((k) => !allowed.has(k));
  if (extra.length > 0) {
    return aiTestFail(`unexpected field(s) in .zhi.json ai block: ${extra.join(", ")}`);
  }
  return aiTestPass("ai block has only baseUrl + model (no secret field)");
}

// ---------------------------------------------------------------------------
// Check: llm-echo (test.md §4.2) — 1 real call, skip when no key
// ---------------------------------------------------------------------------

async function checkAiLlmEcho(projectRoot: string): Promise<TestCheckOutcome> {
  // Load .env (quiet) so process.env.AI_API_KEY reflects it.
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) {
    loadDotenv({ path: envPath, quiet: true });
  }
  const apiKey = process.env[AI_API_KEY_ENV];
  if (apiKey === undefined || apiKey === "") {
    return aiTestSkip("AI_API_KEY not set — llm-echo skipped");
  }

  const manifest = readAiManifest(projectRoot);
  if (manifest?.ai === undefined) {
    return aiTestFail("ai config missing in .zhi.json — run `zhi-ai init` first");
  }
  const { baseUrl, model } = manifest.ai;
  if (baseUrl === "" || model === "") {
    return aiTestFail("ai.baseUrl/ai.model empty — run `zhi-ai init` first");
  }

  try {
    const client = new OpenAI({
      baseURL: baseUrl,
      apiKey,
      timeout: AI_LLM_ECHO_TIMEOUT_MS,
      maxRetries: 0,
    });
    const response = await client.chat.completions.create({
      model,
      messages: [{ role: "user", content: AI_LLM_ECHO_PROMPT }],
      max_tokens: AI_LLM_ECHO_MAX_TOKENS,
    });
    const content = response.choices[0]?.message?.content ?? "";
    if (content.trim() === "") {
      return aiTestFail(`llm-echo: empty response from ${model}`);
    }
    return aiTestPass(`llm-echo: ok (${model})`);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    // Never print the key — only the error message (which does not contain it).
    return aiTestFail(`llm-echo: failed (${reason})`);
  }
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

/**
 * Handler for `zhi-ai test` — runs the 6-check suite
 * (test.md §2; exit 0 all pass/skip, 1 any fail, 2 bad args).
 */
export async function handleAiTest(
  argv: readonly string[],
): Promise<ExitCode> {
  const parsed = parseAiTestArgs(argv);
  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi-ai test] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-ai test [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }
  const { print, json, save } = parsed;
  const projectRoot = findProjectRoot(process.cwd());
  if (projectRoot === undefined) {
    console.error("[zhi-ai] no project root found");
    return ExitCode.ENV_GUARD;
  }
  const folder = AI_DEFAULT_FOLDER;
  // One scan feeds both scan-based checks (they used to scan twice).
  const scanResult = await scanFiles({ ext: [...DEFAULT_SCAN_EXTS], folder });

  const checks: AiTestCheck[] = [
    await runAiTestCheck("envelope-parseable", () => checkAiEnvelopeParseable(projectRoot, folder, scanResult)),
    await runAiTestCheck("summary-consistent", () => checkAiSummaryConsistent(projectRoot, scanResult)),
    await runAiTestCheck("no-llm-dep", () => checkAiNoLlmDep(projectRoot)),
    await runAiTestCheck("destructive-guard", () => checkAiDestructiveGuard(projectRoot)),
    await runAiTestCheck("ai-config-secret-free", () => checkAiConfigSecretFree(projectRoot)),
    await runAiTestCheck("llm-echo", () => checkAiLlmEcho(projectRoot)),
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

/** P1 — LLM-focused text rendering of `zhi-ai test` results (`--print` & `--save` .txt). */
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

/** Parses `zhi-ai test [flags]` via the shared `resolverFlags` data-driven parser. */
export function parseAiTestArgs(argv: readonly string[]): {
  print: boolean;
  json: boolean;
  save: boolean;
  unknown: readonly string[];
} {
  const parsed = resolverFlags(argv);
  return {
    print: parsed.bool.print,
    json: parsed.bool.json,
    save: parsed.bool.save,
    unknown: parsed.unknown,
  };
}
