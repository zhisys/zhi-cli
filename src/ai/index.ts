#!/usr/bin/env node
/**
 * zhi-ai — CLI entry point (domain `@zhisystem/zhi-ai`).
 *
 * Usage:
 *   zhi-ai <init|test> [flags]
 *
 *   zhi-ai init [--folder <dir>] [--print] [--json] [--save]
 *   zhi-ai test [--print] [--json] [--save]
 *
 * Dispatch strategy:
 *   1. First positional arg = action name (`init` or `test`).
 *   2. Everything after the action is handed to its handler untouched.
 *
 * Proposal: docs/id/ai/proposals/commands/{init,test}.md
 */

import process from "node:process";
import { ExitCode } from "../cli/constants/shared/exit-codes.js";
import { handleAiInit, parseAiInitArgs } from "./functions/commands/init.js";
import { handleAiTest, parseAiTestArgs } from "./functions/commands/test.js";

// ---------------------------------------------------------------------------
// Exit code helper
// ---------------------------------------------------------------------------

/**
 * Maps a raw ExitCode to the process exit code.
 * (Same contract as `zhi-cli`: 0=OK, 1=FAIL, 2=USAGE, 3=ENV_GUARD.)
 */
function toProcessExit(code: ExitCode): number {
  return code;
}

// ---------------------------------------------------------------------------
// Help
// ---------------------------------------------------------------------------

function printHelp(action?: string): void {
  const lines: string[] = [
    "zhi-ai — Zhi AI Domain CLI (@zhisystem/zhi-ai)",
    "",
    "Usage:",
    "  zhi-ai <action> [flags]",
    "",
    "Actions:",
  ];
  if (action === undefined) {
    lines.push("  init    Prepare repo for AI consumption (deterministic, no LLM call)");
    lines.push("  test    Validate AI-ready environment + run 1 LLM echo check");
    lines.push("  help    Show this help");
    lines.push("");
    lines.push("Flags:");
    lines.push("  init:  [--folder <dir>] [--print] [--json] [--save]");
    lines.push("  test:  [--print] [--json] [--save]");
  } else if (action === "init") {
    lines.push("zhi-ai init [--folder <dir>] [--print] [--json] [--save]");
    lines.push("");
    lines.push("Prepare the repo for AI consumption (deterministic, no LLM call).");
    lines.push("");
    lines.push("Flags:");
    lines.push("  --folder <dir>  Limit snapshot to subtree (default: src)");
    lines.push("  --print         LLM-focused P1 text output to stdout");
    lines.push("  --json          Compact JSON output (--json wins over --print)");
    lines.push("  --save          Save result to .output/");
  } else if (action === "test") {
    lines.push("zhi-ai test [--print] [--json] [--save]");
    lines.push("");
    lines.push("Run 5 deterministic checks + 1 LLM echo call (skip when no AI_API_KEY).");
    lines.push("");
    lines.push("Flags:");
    lines.push("  --print         LLM-focused P1 text output to stdout");
    lines.push("  --json          Compact JSON output (--json wins over --print)");
    lines.push("  --save          Save result to .output/");
  } else {
    lines.push(`No help found for action "${action}".`);
  }
  console.log(lines.join("\n"));
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

async function main(): Promise<number> {
  const rawArgs = process.argv.slice(2);

  // First positional = action name; everything after it → handler args.
  const actionIndex = rawArgs.findIndex((arg) => !arg.startsWith("-"));
  const action: string | undefined =
    actionIndex === -1 ? undefined : rawArgs[actionIndex];
  const actionArgs = actionIndex === -1 ? [] : rawArgs.slice(actionIndex + 1);

  switch (action) {
    case undefined:
    case "help":
    case "--help":
    case "-h": {
      printHelp(action === "help" ? undefined : undefined);
      return 0;
    }
    case "version":
    case "--version": {
      console.log("zhi-ai (development build)");
      return 0;
    }
    case "init": {
      const parsed = parseAiInitArgs(actionArgs);
      if (parsed.unknown.length > 0) {
        console.error(
          `[zhi-ai] Unknown option(s): ${parsed.unknown.join(", ")}` +
            `\n  Usage: zhi-ai init [--folder <dir>] [--print] [--json] [--save]`,
        );
        return toProcessExit(ExitCode.USAGE);
      }
      return toProcessExit(
        await handleAiInit(parsed.folder, parsed.print, parsed.json, parsed.save),
      );
    }
    case "test": {
      const parsed = parseAiTestArgs(actionArgs);
      if (parsed.unknown.length > 0) {
        console.error(
          `[zhi-ai] Unknown option(s): ${parsed.unknown.join(", ")}` +
            `\n  Usage: zhi-ai test [--print] [--json] [--save]`,
        );
        return toProcessExit(ExitCode.USAGE);
      }
      return toProcessExit(
        await handleAiTest(parsed.print, parsed.json, parsed.save),
      );
    }
    default: {
      console.error(`[zhi-ai] Unknown action: "${action}"`);
      console.error(`  Usage: zhi-ai <init|test> [flags]`);
      return toProcessExit(ExitCode.USAGE);
    }
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error("[zhi-ai] Unexpected error:", err);
    process.exitCode = ExitCode.FAIL;
  });
