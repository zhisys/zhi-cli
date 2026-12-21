/**
 * Handler for `zhi audit:functions` — function quality audit.
 * See docs/id/commands/audit/functions.md for the full design.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/exit-codes.js";
import { saveJsonFile } from "../../functions/output-dir.js";
import { auditFunctions } from "../../functions/audit-rules.js";
import {
  AUDIT_FUNCTIONS_ROOT,
  resolveAuditTargets,
} from "../../functions/audit-targets.js";
import type {
  AuditFinding,
  AuditFunctionsFlags,
} from "../../types/audit.js";

/**
 * Parsed arguments specific to `zhi audit:functions`.
 * `--print` and `--save` are subcommand-local (print.md §3 / save.md §3);
 * anything else lands in `unknown`.
 */
export function parseAuditFunctionsArgs(
  argv: readonly string[],
): AuditFunctionsFlags {
  const flags: AuditFunctionsFlags = {
    print: false,
    save: false,
    unknown: [],
  };

  for (const arg of argv) {
    switch (arg) {
      case "--print":
        flags.print = true;
        break;
      case "--save":
        flags.save = true;
        break;
      default:
        flags.unknown.push(arg);
    }
  }

  return flags;
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const LABEL_WIDTH = 7; // length of "[warn]"/"[error]"/"[info]" + padding
const TARGET_WIDTH = 46; // "path · funcName" column

function formatFindingLine(finding: AuditFinding): string {
  const label = `[${finding.status}]`.padEnd(LABEL_WIDTH);
  const target = `${finding.file} · ${finding.func}`.padEnd(TARGET_WIDTH);
  const rules =
    finding.rules.length > 0 ? finding.rules.join(", ") : "no-rules-applied";
  return `  ${label} ${target} ${rules}`;
}

function summarize(findings: readonly AuditFinding[]): {
  ok: number;
  warn: number;
  error: number;
  info: number;
} {
  const counts = { ok: 0, warn: 0, error: 0, info: 0 };
  for (const f of findings) {
    counts[f.status] += 1;
  }
  return counts;
}

/** Distinct file count across per-function findings. */
function countFiles(findings: readonly AuditFinding[]): number {
  return new Set(findings.map((f) => f.file)).size;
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
        `\n  Usage: zhi audit:functions [--print] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const resolved = resolveAuditTargets();
  if (resolved.status === "missing") {
    console.error(
      "[zhi audit:functions] .output/scan-file.json not found.\n" +
        "  Run: zhi scan:file --ext ts --root src/functions --save\n" +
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
        "   run: zhi scan:file --ext ts --root src/functions --save)",
    );
    return ExitCode.FAIL;
  }

  if (resolved.targets.length === 0) {
    console.error(
      "[zhi audit:functions] 0 files from .output/scan-file.json (nothing to audit).",
    );
    return ExitCode.OK;
  }

  // Per-function granularity (§1): one finding per function declaration.
  // Files with no function declaration are dropped (no finding emitted).
  const findings: AuditFinding[] = [];
  let auditedFiles = 0;
  for (const abs of resolved.targets) {
    let content: string;
    try {
      content = fs.readFileSync(abs, "utf8");
    } catch {
      // Unreadable file → contributes no findings (failure-tolerant, §3).
      continue;
    }
    const rel =
      path.relative(resolved.projectRoot, abs).split(path.sep).join("/");
    const fileFindings = auditFunctions(rel, content);
    if (fileFindings.length > 0) auditedFiles += 1;
    findings.push(...fileFindings);
  }

  const summary = summarize(findings);

  if (flags.print) {
    console.log(JSON.stringify(findings, null, 2));
  } else {
    for (const f of findings) {
      console.log(formatFindingLine(f));
    }
    console.log("-".repeat(40));
    console.log(
      `  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.info} info`,
    );
    if (summary.error > 0) {
      console.log(
        `zhi audit:functions: ${summary.error} violation(s) found in ${findings.length} functions across ${countFiles(findings)} files.`,
      );
    } else {
      console.log(
        summary.warn > 0
          ? `zhi audit:functions: no errors, ${summary.warn} warning(s) in ${findings.length} functions across ${countFiles(findings)} files.`
          : `zhi audit:functions: all ${findings.length} functions passed.`,
      );
    }
    void auditedFiles;
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      saved = saveJsonFile("audit-functions.json", findings);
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
      `[zhi audit:functions] saved ${saved} (${findings.length} findings)`,
    );
  }

  // Exit code reflects findings only, not --print/--save (§2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
