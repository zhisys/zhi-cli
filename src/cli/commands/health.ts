/**
 * Handler for `zhi health` — static structure compliance of `src/`
 * against docs/id/src-structure.md.
 * See docs/id/commands/health.md for the full design.
 */

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { runFix, runHealthChecks } from "../../functions/commands/health.js";
import { saveJsonFile } from "../../functions/flags/save.js";
import type { HealthCheck, HealthFlags } from "../../types/commands/health.js";

/**
 * Parsed arguments specific to `zhi health`.
 * `--print`, `--save`, and `--fix` are subcommand-local (per print.md §3 /
 * save.md §3 / fix.md §2); anything else lands in `unknown`.
 */
export function parseHealthArgs(argv: readonly string[]): HealthFlags {
  const flags: HealthFlags = {
    print: false,
    save: false,
    fix: false,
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
      case "--fix":
        flags.fix = true;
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

const STATUS_LABELS = new Map<HealthCheck["status"], string>([
  ["ok", "[ok]"],
  ["warn", "[warn]"],
  ["error", "[error]"],
  ["skip", "[skip]"],
]);

const LABEL_WIDTH = 7; // length of "[warn]"/"[error]"/"[skip]" + padding
const NAME_WIDTH = 22; // left column (check id — longer than doctor's)

function formatCheckLine(check: HealthCheck): string {
  const label = (STATUS_LABELS.get(check.status) ?? "[????]").padEnd(LABEL_WIDTH);
  const name = check.id.padEnd(NAME_WIDTH);
  return `  ${label} ${name} ${check.detail}`;
}

function summarize(checks: readonly HealthCheck[]): {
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

export async function handleHealth(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseHealthArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi health] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi health [--print] [--save] [--fix]`,
    );
    return ExitCode.USAGE;
  }

  let checks = runHealthChecks();
  if (flags.fix) {
    // --fix runs after the checks so its results are merged into the
    // same HealthCheck[] report (fix.md §2 decision #6, §5 step 4).
    checks = checks.concat(runFix());
  }
  const summary = summarize(checks);

  if (flags.print) {
    console.log(JSON.stringify(checks, null, 2));
  } else {
    for (const check of checks) {
      console.log(formatCheckLine(check));
    }
    console.log("-".repeat(40));
    console.log(
      `  ${summary.ok} ok · ${summary.warn} warn · ${summary.error} error · ${summary.skip} skip`,
    );
    if (summary.error > 0) {
      console.log(
        `zhi health: ${summary.error} rule(s) violated — run with --print for details.`,
      );
    } else if (summary.warn > 0) {
      console.log(
        `zhi health: ${summary.warn} warning(s), structure is compliant.`,
      );
    } else {
      console.log("zhi health: all rules satisfied.");
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      saved = saveJsonFile("health.json", checks);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi health] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error(
        "[zhi health] no project root found; nothing saved to .output/",
      );
      return ExitCode.FAIL;
    }
    console.error(`[zhi health] saved ${saved} (${checks.length} checks)`);
  }

  // Exit code reflects only check results, not --print/--save
  // (health.md §2 decision #4).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
