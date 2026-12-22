/**
 * Handler for `zhi ts-functions` — function quality audit.
 * See docs/id/proposals/commands/ts/functions.md for the full design.
 * `--folder` — see §4a (Fix #9).
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { DEFAULT_SCAN_FOLDER } from "../../constants/commands/ts-scan.js";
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
} from "../../types/commands/ts-functions.js";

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

  return { print, json, save, folder, file, unknown };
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
// Handler
// ---------------------------------------------------------------------------

export async function handleAuditFunctions(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseAuditFunctionsArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ts-functions] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi ts-functions [--print] [--json] [--save] [--folder <dir>] [--file <path>]`,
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

  if (flags.save) {
    let saved: string | undefined;
    try {
      const baseName =
        flags.file !== undefined
          ? auditFileSaveName(flags.file)
          : auditSaveName(flags.folder);
      const saveName = withAuditFormatExt(baseName, flags.json);
      saved = flags.json
        ? saveJsonFile(saveName, output)
        : saveTextFile(saveName, formatAuditText(reports, summary));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi ts-functions] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi ts-functions] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(
      `[zhi ts-functions] saved ${saved} (${reports.length} reports)`,
    );
  }

  // Exit code reflects findings only, not --print/--save (§2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
