/**
 * Handler for `zhi audit:functions` — function quality audit.
 * See docs/id/commands/audit/functions.md for the full design.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/exit-codes.js";
import { DEFAULT_SCAN_FOLDER } from "../../constants/scan.js";
import { findProjectRoot } from "../../functions/ensure-zhi-dir.js";
import { saveJsonFile } from "../../functions/output-dir.js";
import { auditFile } from "../../functions/audit-rules.js";
import {
  AUDIT_FUNCTIONS_ROOT,
  resolveAuditTargets,
} from "../../functions/audit-targets.js";
import { scanFiles } from "../../functions/scan.js";
import type {
  AuditFileReport,
  AuditFunctionFinding,
  AuditStatus,
  AuditFunctionsFlags,
} from "../../types/audit.js";

/**
 * Parsed arguments specific to `zhi audit:functions`.
 * `--print` and `--save` are subcommand-local (print.md §3 / save.md §3);
 * `--folder` auto-scans a subtree before auditing (§4a, Fix #9);
 * anything else lands in `unknown`.
 */
export function parseAuditFunctionsArgs(
  argv: readonly string[],
): AuditFunctionsFlags {
  const flags: AuditFunctionsFlags = {
    print: false,
    save: false,
    folder: undefined,
    unknown: [],
  };

  let i = 0;
  while (i < argv.length) {
    const arg = argv[i] as string;
    switch (arg) {
      case "--print":
        flags.print = true;
        i += 1;
        break;
      case "--save":
        flags.save = true;
        i += 1;
        break;
      case "--folder": {
        // --folder is value-taking with a default (§4a / folder.md §5.1):
        //   --folder          → DEFAULT_SCAN_FOLDER ("src")
        //   --folder <path>   → <path>
        //   --folder ""       → USAGE: explicit empty value is not valid
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          flags.folder = DEFAULT_SCAN_FOLDER;
          i += 1;
        } else if (next === "") {
          flags.unknown.push("--folder");
          flags.unknown.push(next);
          i += 2;
        } else {
          flags.folder = next;
          i += 2;
        }
        break;
      }
      default:
        flags.unknown.push(arg);
        i += 1;
    }
  }

  return flags;
}

/**
 * Builds the `.output/` file name for `--save`, appending a `--folder`
 * suffix when active (docs/id/flags/save.md §4a):
 *   `--folder src/functions` → `audit-functions_src_functions.json`
 *   `--folder` (default)     → `audit-functions_src.json`
 * No `--folder`              → `audit-functions.json` (legacy, unchanged).
 * Slash separators (both `/` and `\` for Windows) become underscores.
 */
function auditSaveName(folder: string | undefined): string {
  if (folder === undefined) return "audit-functions.json";
  const suffix = folder.split(/[\\/]/).join("_");
  return `audit-functions_${suffix}.json`;
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const LABEL_WIDTH = 7; // length of "[warn]"/"[error]"/"[info]" + padding
const TARGET_WIDTH = 52; // "path · funcName" column

/**
 * One text line per **function** (§1 Granularitas). Rule slugs come from
 * this function's `details`; when none triggered, the file's
 * `moduleDetails` slugs are shown (file-level rules surface on the first
 * function only — here we surface them on every function of the file to
 * avoid a misleading "no-rules-applied" on later functions).
 */
function formatFindingLine(
  report: AuditFileReport,
  finding: AuditFunctionFinding,
  isFirstFunctionOfReport: boolean,
): string {
  const label = `[${finding.status}]`.padEnd(LABEL_WIDTH);
  const target = `${report.file} · ${finding.func}`.padEnd(TARGET_WIDTH);
  const slugs = new Set(
    finding.details.map((d) => d.rule),
  );
  if (isFirstFunctionOfReport) {
    for (const d of report.moduleDetails) slugs.add(d.rule);
  }
  const rules =
    slugs.size > 0
      ? [...slugs].join(", ")
      : "no-rules-applied";
  return `  ${label} ${target} ${rules}`;
}

function summarizeStatuses(
  reports: readonly AuditFileReport[],
): { ok: number; warn: number; error: number; info: number } {
  const counts: Record<AuditStatus, number> = {
    ok: 0,
    warn: 0,
    error: 0,
    info: 0,
  };
  // Per-function units are what's counted in the summary line (§1).
  for (const r of reports) {
    for (const f of r.functions) {
      counts[f.status] += 1;
    }
  }
  return counts;
}

/** Total function count across reports. */
function countFunctions(reports: readonly AuditFileReport[]): number {
  return reports.reduce((n, r) => n + r.functions.length, 0);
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
      `[zhi audit:functions] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi audit:functions [--print] [--save] [--folder <dir>]`,
    );
    return ExitCode.USAGE;
  }

  // --- Resolve audit targets: --folder path (§4a) or legacy .output path ---
  // §4a: when --folder is given, run scanFiles() in-memory and use its
  // results directly — no .output/scan-file.json prerequisite.
  let targets: string[];   // absolute paths to audit
  let projectRoot: string; // project root (for relative-path computation)

  if (flags.folder !== undefined) {
    // --folder path (§4a, Fix #9): auto-scan, audit only if scan succeeds.
    const projectRootFound = findProjectRoot(process.cwd());
    if (projectRootFound === undefined) {
      console.error(
        "[zhi audit:functions] no project root found; --folder requires a project root.",
      );
      return ExitCode.ENV_GUARD;
    }
    projectRoot = projectRootFound;
    try {
      const scanResult = await scanFiles({
        ext: ["ts"],
        folder: flags.folder,
      });
      targets = scanResult.map((rel) =>
        path.join(projectRoot, rel.split("/").join(path.sep)),
      );
      if (targets.length === 0) {
        console.error(
          `[zhi audit:functions] 0 files from --folder ${flags.folder} (nothing to audit).`,
        );
        return ExitCode.OK;
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi audit:functions] ${message}`);
      // ENV_GUARD for folder-related errors, FAIL otherwise.
      if (/not a directory|does not exist|mutually exclusive|no project root/.test(message)) {
        return ExitCode.ENV_GUARD;
      }
      return ExitCode.FAIL;
    }
  } else {
    // Legacy path: read .output/scan-file.json (resolveAuditTargets, §4).
    const resolved = resolveAuditTargets();
    if (resolved.status === "missing") {
      console.error(
        "[zhi audit:functions] .output/scan-file.json not found.\n" +
          "  Run: zhi scan:file --ext ts --root src/functions --save\n" +
          "  or use: zhi audit:functions --folder src/functions\n" +
          "zhi audit:functions: cannot start — missing input data.",
      );
      return ExitCode.FAIL;
    }
    if (resolved.status === "invalid") {
      console.error(
        "[zhi audit:functions] .output/scan-file.json tidak sesuai harapan.\n" +
          `  Ditemukan path bersubsisi: ${resolved.offending
            .map((s) => `"${s}"`)
            .join(", ")}\n` +
          "  (expected flat file names from --root src/functions;\n" +
          "   run: zhi scan:file --ext ts --root src/functions --save\n" +
          "   or use: zhi audit:functions --folder src/functions)",
      );
      return ExitCode.FAIL;
    }
    projectRoot = resolved.projectRoot;
    targets = resolved.targets;
    if (targets.length === 0) {
      console.error(
        "[zhi audit:functions] 0 files from .output/scan-file.json (nothing to audit).",
      );
      return ExitCode.OK;
    }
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

  const summary = summarizeStatuses(reports);

  if (flags.print) {
    console.log(JSON.stringify(reports, null, 2));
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
        `zhi audit:functions: ${summary.error} violation(s) found in ${total} functions across ${reports.length} files.`,
      );
    } else {
      console.log(
        summary.warn > 0
          ? `zhi audit:functions: no errors, ${summary.warn} warning(s) in ${total} functions across ${reports.length} files.`
          : `zhi audit:functions: all ${total} functions passed.`,
      );
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      saved = saveJsonFile(auditSaveName(flags.folder), reports);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi audit:functions] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi audit:functions] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(
      `[zhi audit:functions] saved ${saved} (${reports.length} reports)`,
    );
  }

  // Exit code reflects findings only, not --print/--save (§2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
