/**
 * Handler for `zhi ts-functions` — function quality audit.
 * See docs/id/proposals/commands/ts/functions.md for the full design.
 * `--folder` — see §4a (Fix #9).
 * `--fix`    — see §4b (2026-12-23, replaces `zhi ai fix-ts-functions`).
 */

import fs from "node:fs";
import path from "node:path";
import OpenAI from "openai";
import { config as loadDotenv } from "dotenv";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { DEFAULT_SCAN_FOLDER } from "../../constants/commands/ts-scan.js";
import {
  AI_API_KEY_ENV,
} from "../../constants/commands/ai.js";
import {
  FIX_PLAN_RULE_ADVICE,
  FIX_PLAN_UNKNOWN_RULE_ADVICE,
  TS_FIX_PLAN_BASE,
} from "../../constants/commands/ts-functions.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { auditFile } from "../shared/audit-rules.js";
import { scanFiles } from "./ts-scan.js";
import type {
  AuditFileReport,
  AuditFunctionFinding,
  AuditSummary,
  AuditStatus,
  AuditFunctionsFlags,
  TsFunctionsJsonOutput,
  FixApplyReport,
  FixApplyResult,
} from "../../types/commands/ts-functions.js";
import type { ZhiManifest } from "../../types/shared/manifest.js";

/**
 * Parsed arguments specific to `zhi ts-functions`.
 * `--print` and `--save` are subcommand-local (print.md §3 / save.md §3);
 * `--folder` auto-scans a subtree before auditing (§4a, Fix #9);
 * anything else lands in `unknown`.
 */
export function parseAuditFunctionsArgs(
  argv: readonly string[],
): AuditFunctionsFlags {
  let print = false;
  let json = false;
  let save = false;
  let fix = false;
  let folder: string | undefined = undefined;
  let file: string | undefined = undefined;
  const unknown: string[] = [];

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i] as string;
    switch (arg) {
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
      case "--fix":
        fix = true;
        i += 1;
        break;
      case "--folder": {
        // --folder is value-taking with a default (§4a / folder.md §5.1):
        //   --folder          → DEFAULT_SCAN_FOLDER ("src")
        //   --folder <path>   → <path>
        //   --folder ""       → USAGE: explicit empty value is not valid
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          folder = DEFAULT_SCAN_FOLDER;
          i += 1;
        } else if (next === "") {
          unknown.push("--folder");
          unknown.push(next);
          i += 2;
        } else {
          folder = next;
          i += 2;
        }
        break;
      }
      case "--file": {
        // --file <path>: single-file audit target (docs/id/proposals/flags/file.md).
        // Value is required (no default):
        //   --file <path>  → <path>
        //   --file ""      → USAGE: explicit empty value is not valid
        //   --file (no value) → USAGE: missing value
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          unknown.push("--file");
          i += 1;
        } else if (next === "") {
          unknown.push("--file");
          unknown.push(next);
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

  return { print, json, save, fix, folder, file, unknown };
}

/**
 * Builds the `.output/` file name for `--save`, appending a `--folder`
 * suffix when active (docs/id/proposals/flags/save.md §4a):
 *   `--folder src/functions` → `audit-functions_src_functions.txt`
 *   `--folder` (default)     → `audit-functions_src.txt`
 * No `--folder`             → `audit-functions.txt` (legacy, unchanged).
 * Slash separators (both `/` and `\` for Windows) become underscores.
 */
function auditSaveName(folder: string | undefined): string {
  // Basis nama memakai nama command (`ts-functions`), bukan nama modul
  // lama (`audit-functions`) — konsisten dengan rename command Fix #18
  // & aturan `docs/id/proposals/flags/save.md` §4 (nama file = nama command,
  // `:`/`-` disesuaikan agar legal di Windows/NTFS).
  if (folder === undefined) return "ts-functions.txt";
  const suffix = folder.split(/[\\/]/).join("_");
  return `ts-functions_${suffix}.txt`;
}

/**
 * `--save` file name when `--file <path>` is active
 * (docs/id/proposals/flags/file.md §9): suffix from the file's basename.
 *   `--file src/functions/commands/ts-scan.ts` → `ts-functions_ts-scan.txt`
 */
function auditFileSaveName(file: string): string {
  const base = file.split(/[\\/]/).pop() ?? file;
  const stem = base.replace(/\.[^.]+$/, "");
  return `ts-functions_${stem}.txt`;
}

/**
 * `.output/` file name for `--save`: `--json` → `.json`, otherwise `.txt`
 * (Fix #35: the format flag decides the extension).
 */
function withAuditFormatExt(name: string, json: boolean): string {
  return name.replace(/\.txt$/, json ? ".json" : ".txt");
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

// Column layout — one rigid header row defines widths; every data row
// reuses the same template so `cut -d'|' -f1` etc. stay aligned.
const COL_SEVERITY = 6;  // "error " (5 chars + 1 pad)
const COL_FILE     = 38;  // longest plausible relative path
const COL_LINE     = 8;   // "64-128  "
const COL_FN       = 26;  // longest plausible function name
const COL_RULES    = 40;  // minimum width of the rules column

/** One row of `-` dashes split by `|` — same widths as the data rows. */
const SEPARATOR =
  "-".repeat(COL_SEVERITY) + "|" +
  "-".repeat(COL_FILE) + "|" +
  "-".repeat(COL_LINE) + "|" +
  "-".repeat(COL_FN) + "|" +
  "-".repeat(COL_RULES);

const LEGEND =
  "# format: SEVERITY | FILE | LINE | FN_NAME | RULES\n" +
  "# RULES format: rule:status[,rule2:status2,...]  (status per rule, not just overall)\n" +
  "# SEVERITY = worst status across all rules in the function\n" +
  "# LINE = startLine-endLine (from ts-scan; absolute 1-based line numbers)\n";

/**
 * One **function** per text line. Column order is fixed:
 *   SEVERITY | FILE | LINE | FN_NAME | RULES
 *
 * `RULES` expands to one `rule:status` pair per triggered rule, so an LLM
 * sees *which* rule fired at *what* severity, not just a joined slug list.
 * File-level `moduleDetails` are surfaced on the **first** function of each
 * file only (they are not function-specific; mixing them into every row
 * misleads — see Fix #27 §1 Granularitas).
 */
function formatFindingLine(
  report: AuditFileReport,
  finding: AuditFunctionFinding,
  isFirstFunctionOfReport: boolean,
): string {
  const severity = finding.status.padEnd(COL_SEVERITY);
  const file = report.file.padEnd(COL_FILE).slice(0, COL_FILE);
  const line = `${finding.startLine}-${finding.endLine}`.padEnd(COL_LINE);
  const fn = finding.name.padEnd(COL_FN).slice(0, COL_FN);

  // Collect rule:status pairs from this function's details.
  const pairs = new Map<string, string>();
  for (const d of finding.details ?? []) {
    pairs.set(d.rule, d.status);
  }
  // File-level rules surface only on the first function of the file.
  if (isFirstFunctionOfReport) {
    for (const d of report.moduleDetails ?? []) {
      // Don't override a per-function rule with the file-level one.
      if (!pairs.has(d.rule)) pairs.set(d.rule, d.status);
    }
  }

  const rules =
    pairs.size > 0
      ? [...pairs.entries()].map(([rule, status]) => `${rule}:${status}`).join(",")
      : "ok:no-rules-applied";

  return `${severity}|${file}|${line}|${fn}|${rules}`;
}

/** Header block: legend + separator + column labels. */
function formatAuditHeader(): string {
  return (
    LEGEND +
    SEPARATOR + "\n" +
    "severity".padEnd(COL_SEVERITY) +
    "|" + "file".padEnd(COL_FILE) +
    "|" + "lines".padEnd(COL_LINE) +
    "|" + "function".padEnd(COL_FN) +
    "|" + "rules" + "\n" +
    SEPARATOR + "\n"
  );
}

/**
 * Builds the `AuditSummary` block of the `TsFunctionsJsonOutput`
 * envelope (docs §4 `--print`): per-function status counts plus the
 * total function/file counts. The status counts follow the text
 * summary line semantics (§1): one count per function finding.
 */
function buildSummary(
  reports: readonly AuditFileReport[],
): AuditSummary {
  const counts: Record<AuditStatus, number> = {
    ok: 0,
    warn: 0,
    error: 0,
    info: 0,
  };
  let totalFunctions = 0;
  for (const r of reports) {
    totalFunctions += r.functions.length;
    for (const f of r.functions) {
      counts[f.status] += 1;
    }
  }
  return {
    files: reports.length,
    functions: totalFunctions,
    ok: counts.ok,
    warn: counts.warn,
    error: counts.error,
    info: counts.info,
  };
}

/** Total function count across reports. */
function countFunctions(reports: readonly AuditFileReport[]): number {
  return reports.reduce((n, r) => n + r.functions.length, 0);
}

/** P1 — LLM-focused text rendering of audit reports (`--print` stdout & `--save` .txt). */
function formatAuditText(
  reports: readonly AuditFileReport[],
  summary: AuditSummary,
): string {
  const lines: string[] = [formatAuditHeader()];
  for (const r of reports) {
    for (let i = 0; i < r.functions.length; i++) {
      const f = r.functions[i] as AuditFunctionFinding;
      lines.push(formatFindingLine(r, f, i === 0));
    }
  }
  lines.push("-".repeat(40));
  const total = countFunctions(reports);
  lines.push(`  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.info} info`);
  if (summary.error > 0) {
    lines.push(
      `zhi ts-functions: ${summary.error} violation(s) found in ${total} functions across ${reports.length} files.`,
    );
  } else {
    lines.push(
      summary.warn > 0
        ? `zhi ts-functions: no errors, ${summary.warn} warning(s) in ${total} functions across ${reports.length} files.`
        : `zhi ts-functions: all ${total} functions passed.`,
    );
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// `--fix` pipeline (docs/id/proposals/commands/ts/functions.md §4b)
//
// Two-stage apply:
//   Stage (a) — deterministic rewriters:
//     - `function-prefix` → rename function + all call sites in the same file
//     - `jsdoc-tags`      → insert `@param`/`@returns` TODO stubs in JSDoc
//   Stage (b) — LLM pass (one call per file, `.zhi.json` ai block +
//     `AI_API_KEY` from `.env` via `dotenv`). Skipped (not failed) when
//     the key or config is absent — same policy as `zhi ai test llm-echo`.
// Only `warn`/`info` rules are auto-applied; `error` is always skipped.
// ---------------------------------------------------------------------------

/**
 * Rename suggestion per §3a folder-prefix rules:
 *   `src/cli/**`                → `cli*`
 *   `src/functions/commands/<b>.ts` → `<camelBase>*`
 *   `src/functions/flags/<b>.ts`    → `<base>*`
 * Other folders → `undefined` (prefix rule does not apply).
 */
function renameSuggestion(rel: string, name: string): string | undefined {
  let prefix: string | undefined;
  if (rel.startsWith("src/cli/") || rel === "src/cli.ts") {
    prefix = "cli";
  } else {
    const m = rel.match(/^src\/functions\/(commands|flags)\/([a-z0-9-]+)\.ts$/);
    if (m !== null && m[1] !== undefined && m[2] !== undefined) {
      prefix =
        m[1] === "flags"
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
 * same file. Returns `undefined` when nothing matched.
 */
function applyFunctionPrefixRename(
  content: string,
  oldName: string,
  newName: string,
): string | undefined {
  if (oldName === newName || oldName === "") return undefined;
  const out = content.replace(new RegExp(`\\b${oldName}\\b`, "g"), newName);
  return out === content ? undefined : out;
}

/**
 * Pass-1 rewriter: complete a truncated JSDoc block (`jsdoc-tags`).
 * Finds the doc comment above the declaration line and appends the missing
 * `@returns` line, or inserts a fresh JSDoc block with TODO stubs.
 */
function applyJsdocTagsFix(
  content: string,
  startLine: number,
  fnName: string,
): string | undefined {
  const lines = content.split("\n");
  if (startLine < 1 || startLine > lines.length) return undefined;

  let docEnd = -1;
  for (let i = startLine - 2; i >= 0; i--) {
    const t = (lines[i] ?? "").trim();
    if (t === "") continue;
    if (t.endsWith("*/")) docEnd = i;
    break;
  }
  if (docEnd === -1) {
    lines.splice(
      startLine - 1,
      0,
      "/**",
      ` * ${fnName} (zhi ts-functions --fix, jsdoc-tags)`,
      " * @param TODO — add @param entries",
      " * @returns TODO — add @returns",
      " */",
    );
    return lines.join("\n");
  }
  const blockText = lines.slice(docEnd, startLine - 1).join("\n");
  if (/@returns/.test(blockText)) return undefined;
  lines.splice(
    docEnd,
    0,
    " * @returns TODO — add return description (zhi ts-functions --fix)",
  );
  return lines.join("\n");
}

/** Mutable working record for the apply pipeline. */
interface FixEditDraft {
  file: string;
  function: string;
  rule: string;
  ruleStatus: "warn" | "error" | "info";
  status: "applied" | "skipped";
  note: string;
}

/** Reads `.zhi.json` from the project root (null when unreadable). */
function readZhiManifest(projectRoot: string): ZhiManifest | null {
  try {
    const raw = fs.readFileSync(path.join(projectRoot, ".zhi.json"), "utf8");
    return JSON.parse(raw) as ZhiManifest;
  } catch {
    return null;
  }
}

/**
 * Deterministic apply pass. For each finding in the audit reports, apply
 * the matching rewriter. `error` rules are always skipped (manual review).
 * Only files whose content actually changed are written back.
 */
function runDeterministicApply(
  reports: readonly AuditFileReport[],
  projectRoot: string,
  edits: FixEditDraft[],
  work: Map<string, string>,
): void {
  for (const report of reports) {
    if (report.status === "ok") continue;
    const abs = path.join(projectRoot, report.file);
    let content: string;
    try {
      content = fs.readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    work.set(report.file, content);

    for (const fn of report.functions) {
      for (const d of fn.details ?? []) {
        const status = d.status as "warn" | "error" | "info";
        if (status === "error") {
          edits.push({
            file: report.file,
            function: fn.name,
            rule: d.rule,
            ruleStatus: "error",
            status: "skipped",
            note: "error rule — manual review required",
          });
          continue;
        }
        if (d.rule === "function-prefix") {
          const newName = renameSuggestion(report.file, fn.name);
          if (newName === undefined) {
            edits.push({
              file: report.file,
              function: fn.name,
              rule: d.rule,
              ruleStatus: "warn",
              status: "skipped",
              note: "folder not governed by §3a prefix rule — no deterministic rename",
            });
          } else {
            const next = applyFunctionPrefixRename(
              work.get(report.file) ?? "",
              fn.name,
              newName,
            );
            if (next === undefined) {
              edits.push({
                file: report.file,
                function: fn.name,
                rule: d.rule,
                ruleStatus: "warn",
                status: "skipped",
                note: `declaration of "${fn.name}" not found in current source`,
              });
            } else {
              work.set(report.file, next);
              edits.push({
                file: report.file,
                function: fn.name,
                rule: d.rule,
                ruleStatus: "warn",
                status: "applied",
                note: `renamed ${fn.name} → ${newName} (declaration + call sites)`,
              });
            }
          }
        } else if (d.rule === "jsdoc-tags") {
          const next = applyJsdocTagsFix(
            work.get(report.file) ?? "",
            d.line,
            fn.name,
          );
          if (next === undefined) {
            edits.push({
              file: report.file,
              function: fn.name,
              rule: d.rule,
              ruleStatus: "warn",
              status: "skipped",
              note: "JSDoc @returns already present or doc block not located",
            });
          } else {
            work.set(report.file, next);
            edits.push({
              file: report.file,
              function: fn.name,
              rule: d.rule,
              ruleStatus: "warn",
              status: "applied",
              note: "JSDoc @returns line inserted (TODO marker — LLM pass refines)",
            });
          }
        } else {
          edits.push({
            file: report.file,
            function: fn.name,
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
 * LLM apply pass (§4b decision #4): one call per file, prompt = audit
 * findings + current source → full updated source. Uses `.zhi.json` ai
 * block + `AI_API_KEY` from `.env`. Skipped when key/config is absent.
 */
async function runLlmApply(
  reports: readonly AuditFileReport[],
  projectRoot: string,
  work: Map<string, string>,
  edits: FixEditDraft[],
): Promise<boolean> {
  const envPath = path.join(projectRoot, ".env");
  if (fs.existsSync(envPath)) loadDotenv({ path: envPath, quiet: true });
  const apiKey = process.env[AI_API_KEY_ENV];
  const manifest = readZhiManifest(projectRoot);
  const config = manifest?.ai;
  if (apiKey === undefined || apiKey === "" || config === undefined) {
    for (const e of edits) {
      if (
        e.status === "skipped" &&
        e.ruleStatus === "warn" &&
        e.note.includes("no deterministic rewriter")
      ) {
        e.note =
          "no deterministic rewriter; LLM unavailable " +
          "(run `zhi ai setup` + set AI_API_KEY in .env) — manual";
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
    for (const report of reports) {
      if (report.status === "ok") continue;
      const source = work.get(report.file);
      if (source === undefined) continue;
      const findings = report.functions
        .map((fn) =>
          (fn.details ?? [])
            .map(
              (d) =>
                `  - ${d.rule} [line ${d.line}]: ${d.message}\n` +
                `    fix: ${FIX_PLAN_RULE_ADVICE[d.rule] ?? FIX_PLAN_UNKNOWN_RULE_ADVICE}`,
            )
            .join("\n"),
        )
        .join("\n");
      const prompt =
        "You are fixing TypeScript audit findings in this file. " +
        "Return ONLY the complete updated file content in a single ```typescript fence. " +
        "Do not change unrelated code.\n\n" +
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
          if (e.file === report.file && e.status === "skipped") {
            e.note = "LLM returned empty/truncated output — manual review";
          }
        }
        continue;
      }
      work.set(report.file, next);
      for (const e of edits) {
        if (e.file === report.file && e.status === "skipped") {
          e.status = "applied";
          e.note = "applied via LLM (full-file rewrite)";
        }
      }
    }
    return true;
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    for (const e of edits) {
      if (e.status === "skipped") {
        e.note = `LLM call failed (${reason}) — manual review`;
      }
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

/**
 * `--fix` save-name suffix (save.md §4a):
 *   `--file src/cli/index.ts` → `ts-functions-fix_index`
 *   `--folder src/cli`        → `ts-functions-fix_src_cli`
 */
function fixSaveName(
  file: string | undefined,
  folder: string | undefined,
): string {
  if (file !== undefined) {
    const base = file.split(/[\\/]/).pop() ?? file;
    const stem = base.replace(/\.[^.]+$/, "");
    return `${TS_FIX_PLAN_BASE}_${stem}`;
  }
  const suffix = (folder ?? "").split(/[\\/]/).join("_");
  return suffix === "" ? TS_FIX_PLAN_BASE : `${TS_FIX_PLAN_BASE}_${suffix}`;
}

/** P1 — text rendering of a `FixApplyReport` (`--print` / `--save` .txt). */
function formatFixApplyText(report: FixApplyReport): string {
  const lines: string[] = [];
  lines.push(
    `[zhi ts-functions --fix] apply report — ${report.applied} applied, ${report.skipped} skipped`,
  );
  for (const e of report.edits) {
    const mark = e.status === "applied" ? "[ok] " : "[--] ";
    lines.push(`${mark}${e.file} · ${e.function} · ${e.rule} — ${e.note}`);
  }
  for (const c of report.changes) lines.push(`   • ${c}`);
  if (report.changes.length === 0) {
    lines.push("   • no source files modified (all skipped or unchanged)");
  }
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleAuditFunctions(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseAuditFunctionsArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ts-functions] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi ts-functions [--fix] [--print] [--json] [--save] [--folder <dir>] [--file <path>]`,
    );
    return ExitCode.USAGE;
  }

  // Mutual exclusion (docs/id/proposals/flags/file.md §2 #2, §4):
  // --file and --folder are not allowed together.
  if (flags.file !== undefined && flags.folder !== undefined) {
    console.error(
      "[zhi ts-functions] --file and --folder are mutually exclusive.\n" +
        "  Use one or the other.",
    );
    return ExitCode.USAGE;
  }

  // --- Resolve audit targets via --file (single-file) or --folder (subtree) ---
  let targets: string[];   // absolute paths to audit
  let projectRoot: string; // project root (for relative-path computation)

  if (flags.file !== undefined) {
    // --file path (docs/id/proposals/flags/file.md §5.3): direct single-file audit.
    const projectRootFound = findProjectRoot(process.cwd());
    if (projectRootFound === undefined) {
      console.error(
        "[zhi ts-functions] no project root found; --file requires a project root.",
      );
      return ExitCode.ENV_GUARD;
    }
    projectRoot = projectRootFound;
    const absFile = path.resolve(projectRoot, flags.file);
    let fileStat: import("node:fs").Stats;
    try {
      fileStat = fs.statSync(absFile);
    } catch {
      console.error(`[zhi ts-functions] file does not exist: ${flags.file}`);
      return ExitCode.ENV_GUARD;
    }
    if (!fileStat.isFile()) {
      console.error(`[zhi ts-functions] ${flags.file} is not a file`);
      return ExitCode.ENV_GUARD;
    }
    const relFile = path.relative(projectRoot, absFile);
    if (relFile.startsWith("..")) {
      console.error(`[zhi ts-functions] file is outside project root: ${flags.file}`);
      return ExitCode.ENV_GUARD;
    }
    targets = [absFile];
  } else if (flags.folder !== undefined) {
    // --folder path (§4a, Fix #9): auto-scan in-memory, audit only if scan succeeds.
    const projectRootFound = findProjectRoot(process.cwd());
    if (projectRootFound === undefined) {
      console.error(
        "[zhi ts-functions] no project root found; --folder requires a project root.",
      );
      return ExitCode.ENV_GUARD;
    }
    projectRoot = projectRootFound;
    try {
      const scanResult = await scanFiles({ ext: ["ts"], folder: flags.folder });
      targets = scanResult.map((rel) =>
        path.join(projectRoot, rel.split("/").join(path.sep)),
      );
      if (targets.length === 0) {
        console.error(
          `[zhi ts-functions] 0 files from --folder ${flags.folder} (nothing to audit).`,
        );
        return ExitCode.OK;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi ts-functions] ${message}`);
      // Folder-related scan failures are environment problems → ENV_GUARD (3).
      if (/not a directory|does not exist|no project root/.test(message)) {
        return ExitCode.ENV_GUARD;
      }
      return ExitCode.FAIL;
    }
  } else {
    // No --file and no --folder given: both are required (file.md §2 #10).
    console.error(
      "[zhi ts-functions] --file or --folder is required.\n" +
        "  Run: zhi ts-functions --file src/functions/commands/foo.ts\n" +
        "  or:  zhi ts-functions --folder src/functions\n" +
        "  or:  zhi ts-functions --folder   (default: src)",
    );
    return ExitCode.USAGE;
  }

  // Per-function granularity (§1): one AuditFileReport per file that has
  // at least one function declaration. Files without any function
  // declaration are dropped (auditFile returns null).
  const reports: AuditFileReport[] = [];
  for (const abs of targets) {
    let content: string;
    try {
      content = fs.readFileSync(abs, "utf8");
    } catch {
      // Unreadable file → contributes no report (failure-tolerant, §3).
      continue;
    }
    const rel = path.relative(projectRoot, abs).split(path.sep).join("/");
    const report = auditFile(rel, content);
    if (report !== null) reports.push(report);
  }

  const summary = buildSummary(reports);
  // Envelope `root`: the `--file` value when active, else `--folder` value
  // (docs/id/proposals/flags/file.md §5.4: root = flags.file, not flags.folder).
  // Both are defined here: earlier branches returned USAGE when neither was set.
  const envelopeRoot = (flags.file ?? flags.folder) as string;
  const output: TsFunctionsJsonOutput = {
    root: envelopeRoot,
    summary,
    reports,
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(output));
  } else if (flags.print) {
    process.stdout.write(formatAuditText(reports, summary));
  } else {
    // Text: one line per function (§1 Granularitas), grouped by file.
    for (const r of reports) {
      for (let i = 0; i < r.functions.length; i++) {
        const f = r.functions[i] as AuditFunctionFinding;
        console.log(formatFindingLine(r, f, i === 0));
      }
    }
    console.log("-".repeat(40));
    const total = countFunctions(reports);
    console.log(
      `  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.info} info`,
    );
    if (summary.error > 0) {
      console.log(
        `zhi ts-functions: ${summary.error} violation(s) found in ${total} functions across ${reports.length} files.`,
      );
    } else {
      console.log(
        summary.warn > 0
          ? `zhi ts-functions: no errors, ${summary.warn} warning(s) in ${total} functions across ${reports.length} files.`
          : `zhi ts-functions: all ${total} functions passed.`,
      );
    }
  }

  // `--fix` pipeline (§4b): apply deterministic rewriters + LLM pass,
  // then write back only the files that actually changed.
  let fixReport: FixApplyReport | undefined;
  if (flags.fix) {
    const root = findProjectRoot(process.cwd());
    if (root === undefined) {
      console.error("[zhi ts-functions] --fix requires a project root.");
      return ExitCode.ENV_GUARD;
    }
    const work = new Map<string, string>();
    const drafts: FixEditDraft[] = [];
    runDeterministicApply(reports, root, drafts, work);
    await runLlmApply(reports, root, work, drafts);
    const changes = commitWork(root, work);
    const frozenEdits = freezeEdits(drafts);
    const appliedCount = frozenEdits.filter((e) => e.status === "applied").length;
    const skippedCount = frozenEdits.length - appliedCount;
    fixReport = {
      command: "ts-functions --fix",
      generatedAt: new Date().toISOString(),
      root: (flags.file ?? flags.folder) as string,
      applied: appliedCount,
      skipped: skippedCount,
      edits: frozenEdits,
      changes,
    };
  }

  // Output: `--json` wins over `--print` (Fix #35). When `--fix` is active,
  // the report is the primary payload; the audit text is supplementary.
  if (flags.json) {
    console.log(
      JSON.stringify(flags.fix ? fixReport : output),
    );
  } else if (flags.print) {
    if (flags.fix && fixReport !== undefined) {
      process.stdout.write(formatFixApplyText(fixReport));
    } else {
      process.stdout.write(formatAuditText(reports, summary));
    }
  } else {
    // Default text output: audit findings one line per function (§1).
    for (const r of reports) {
      for (let i = 0; i < r.functions.length; i++) {
        const f = r.functions[i] as AuditFunctionFinding;
        console.log(formatFindingLine(r, f, i === 0));
      }
    }
    console.log("-".repeat(40));
    const total = countFunctions(reports);
    console.log(
      `  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.info} info`,
    );
    if (summary.error > 0) {
      console.log(
        `zhi ts-functions: ${summary.error} violation(s) found in ${total} functions across ${reports.length} files.`,
      );
    } else {
      console.log(
        summary.warn > 0
          ? `zhi ts-functions: no errors, ${summary.warn} warning(s) in ${total} functions across ${reports.length} files.`
          : `zhi ts-functions: all ${total} functions passed.`,
      );
    }
    if (flags.fix && fixReport !== undefined) {
      process.stdout.write(formatFixApplyText(fixReport));
    }
  }

  // `--save`: audit result (always) + fix report when `--fix` is active.
  if (flags.save) {
    let saved: string | undefined;
    try {
      const baseName =
        flags.file !== undefined
          ? auditFileSaveName(flags.file)
          : auditSaveName(flags.folder);
      const saveName = withAuditFormatExt(baseName, flags.json);
      saved = flags.json
        ? saveJsonFile(saveName, flags.fix ? (fixReport ?? output) : output)
        : saveTextFile(
            saveName,
            flags.fix && fixReport !== undefined
              ? formatAuditText(reports, summary) + formatFixApplyText(fixReport)
              : formatAuditText(reports, summary),
          );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi ts-functions] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi ts-functions] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi ts-functions] saved ${saved}`);
  }

  // `--fix` report also gets its own `.output/` file (ts-functions-fix_*).
  if (flags.fix && fixReport !== undefined) {
    const fixBase = fixSaveName(flags.file, flags.folder);
    const fixSaved = flags.json
      ? saveJsonFile(`${fixBase}.json`, fixReport)
      : saveTextFile(`${fixBase}.txt`, formatFixApplyText(fixReport));
    if (fixSaved === undefined) {
      console.error("[zhi ts-functions] --fix could not write report to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi ts-functions --fix] saved ${fixSaved}`);
  }

  // Exit code reflects findings only, not --print/--save (§2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
