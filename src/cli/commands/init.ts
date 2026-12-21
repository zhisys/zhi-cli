/**
 * Handler for `zhi init` — per-project scaffolding.
 * See docs/id/commands/init.md for the full design.
 */

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { runInit } from "../../functions/commands/init.js";
import type { InitFlags, InitStep } from "../../types/commands/init.js";

/**
 * Parsed arguments specific to `zhi init`.
 * `--print` is subcommand-local (per print.md §3); anything else
 * (including `--save`) lands in `unknown` → USAGE.
 */
export function parseInitArgs(argv: readonly string[]): InitFlags {
  const flags: InitFlags = {
    print: false,
    unknown: [],
  };

  for (const arg of argv) {
    switch (arg) {
      case "--print":
        flags.print = true;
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

const STATUS_LABELS = new Map<InitStep["status"], string>([
  ["ok", "[ok]"],
  ["created", "[created]"],
  ["error", "[error]"],
]);

const LABEL_WIDTH = 9; // length of "[created]" + padding
const NAME_WIDTH = 18; // left column (step id)

function formatStepLine(step: InitStep): string {
  const label = (STATUS_LABELS.get(step.status) ?? "[?????]").padEnd(LABEL_WIDTH);
  const name = step.id.padEnd(NAME_WIDTH);
  return `  ${label} ${name} (${step.detail})`;
}

function summarize(steps: readonly InitStep[]): {
  ok: number;
  created: number;
  error: number;
} {
  const counts = { ok: 0, created: 0, error: 0 };
  for (const step of steps) {
    counts[step.status] += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleInit(argv: readonly string[]): Promise<ExitCode> {
  const flags = parseInitArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi init] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi init [--print]`,
    );
    return ExitCode.USAGE;
  }

  const steps = runInit();
  const summary = summarize(steps);

  if (flags.print) {
    console.log(JSON.stringify(steps, null, 2));
  } else {
    for (const step of steps) {
      console.log(formatStepLine(step));
    }
    console.log("-".repeat(40));
    console.log(
      `  ${summary.created} created · ${summary.ok} ok · ${summary.error} error`,
    );
    if (summary.error > 0) {
      console.log(`zhi init: ${summary.error} error(s), setup incomplete.`);
    } else {
      console.log("zhi init: done.");
    }
  }

  // Exit code reflects step results only, not the --print flag
  // (init.md §2 decision #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
