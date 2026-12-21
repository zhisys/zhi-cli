/**
 * Handler for `zhi doctor` — environment diagnostics.
 * See docs/id/commands/doctor.md for the full design.
 */

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { runDoctorChecks } from "../../functions/commands/doctor-checks.js";
import { saveJsonFile } from "../../functions/shared/output-dir.js";
import type { DoctorCheck, DoctorFlags } from "../../types/commands/doctor.js";

/**
 * Parsed arguments specific to `zhi doctor`.
 * `--print` and `--save` are subcommand-local (per print.md §3 / save.md §3);
 * anything else lands in `unknown`.
 */
export function parseDoctorArgs(argv: readonly string[]): DoctorFlags {
  const flags: DoctorFlags = {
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

const STATUS_LABELS = new Map<DoctorCheck["status"], string>([
  ["ok", "[ok]"],
  ["warn", "[warn]"],
  ["error", "[error]"],
  ["skip", "[skip]"],
]);

const LABEL_WIDTH = 7; // length of "[warn]"/"[error]"/"[skip]" + padding
const NAME_WIDTH = 16; // left column (check id)

function formatCheckLine(check: DoctorCheck): string {
  const label = (STATUS_LABELS.get(check.status) ?? "[????]").padEnd(LABEL_WIDTH);
  const name = check.id.padEnd(NAME_WIDTH);
  return `  ${label} ${name} ${check.detail}`;
}

function summarize(checks: readonly DoctorCheck[]): {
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

export async function handleDoctor(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseDoctorArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi doctor] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi doctor [--print] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const checks = runDoctorChecks();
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
      console.log(`zhi doctor: ${summary.error} error(s) found, environment is NOT healthy.`);
    } else if (summary.warn > 0) {
      console.log(`zhi doctor: ${summary.warn} warning(s), environment is usable.`);
    } else {
      console.log("zhi doctor: all checks passed, environment is healthy.");
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      saved = saveJsonFile("doctor.json", checks);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi doctor] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi doctor] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi doctor] saved ${saved} (${checks.length} checks)`);
  }

  // Exit code reflects only check results, not --print/--save (doctor.md §2 #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
