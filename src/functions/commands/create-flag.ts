/**
 * Handler for `zhi create-flag` — scaffold a new flag.
 * See docs/id/proposals/commands/create/flag.md for the full design.
 *
 * Creates three placeholder modules (functions/constants/types flags/),
 * a minimal proposal doc at `docs/id/proposals/flags/<name>.md` (keeps
 * `zhi health` `flag-1to1-*` green), registers the flag in
 * IMPLEMENTED_FLAGS (src/constants/shared/flags.ts), and — when
 * `--command <cmd>` is given — adds `{ flag: "<name>" }` to that
 * command's COMMAND_FLAG_MATRIX row.
 */

import fs from "node:fs";
import path from "node:path";

import {
  COMMAND_BASE_NAMES,
} from "../../constants/shared/commands.js";
import {
  COMING_FLAGS,
  IMPLEMENTED_FLAGS,
  REMOVED_FLAGS,
} from "../../constants/shared/flags.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import type {
  CreateFlagFlags,
  CreateFlagJsonOutput,
} from "../../types/commands/create-flag.js";

// ---------------------------------------------------------------------------
// Name validation (flag.md §2 decision #1)
// ---------------------------------------------------------------------------

const NAME_RE = /^[a-z][a-z0-9-]{0,63}$/;

// ---------------------------------------------------------------------------
// Placeholder templates
// ---------------------------------------------------------------------------

function flagFnPlaceholder(flag: string): string {
  return (
    `/**\n` +
    ` * ${flag} flag — see docs/id/proposals/flags/${flag}.md.\n` +
    ` *\n` +
    ` * Reserved placeholder. Implementation currently lives in\n` +
    ` * src/functions/flags/${flag}.ts. Split out into a dedicated\n` +
    ` * module when this flag needs its own behaviour beyond inline\n` +
    ` * handling.\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

function flagPlaceholder(flag: string, kind: "constants" | "types"): string {
  return (
    `/**\n` +
    ` * ${kind} module for the ${flag} flag — reserved placeholder\n` +
    ` * (docs/id/proposals/src-structure.md §2).\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

/**
 * Minimal proposal doc so `zhi health` `flag-1to1-*` stays green after
 * scaffolding (same policy as `create-command`'s command doc stub —
 * docs/id/proposals/commands/create/command.md §6): never overwrite a hand-edited
 * doc.
 */
function flagDocPlaceholder(flag: string): string {
  return (
    `# Proposal: \`--${flag}\`\n` +
    `\n` +
    `> Status: **PROPOSAL** — belum diimplementasikan.\n`
  );
}

// ---------------------------------------------------------------------------
// File writes
// ---------------------------------------------------------------------------

function writeFile(
  root: string,
  relPath: string,
  content: string,
  force: boolean,
): { status: "created" | "skip" | "error"; detail: string } {
  const abs = path.join(root, relPath);
  const exists = fs.existsSync(abs);
  if (exists && !force) {
    // File existence alone is the skip condition — never overwrite
    // without --force.
    return { status: "skip", detail: `${relPath} already exists` };
  }
  try {
    const dir = path.dirname(abs);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    // With --force over an existing file, the write is an intentional
    // override → report as "created" (flag.md §2 #9: --force overrides).
    return { status: "created", detail: relPath };
  } catch (err) {
    return {
      status: "error",
      detail: `could not write ${relPath}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Registry updates (flags.ts / commands.ts)
// ---------------------------------------------------------------------------

/**
 * Reads the on-disk source of `src/constants/shared/flags.ts` and reports
 * whether `flagName` already appears in `IMPLEMENTED_FLAGS` or
 * `COMING_FLAGS`. Used for the idempotency check (flag.md §2 #2) because
 * the compile-time imported arrays do not reflect edits made by a
 * previous `create-flag` run without a rebuild.
 */
function isFlagRegisteredOnDisk(
  root: string,
  flagName: string,
): boolean {
  const abs = path.join(root, "src", "constants", "shared", "flags.ts");
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return false;
  }
  // Check IMPLEMENTED_FLAGS block — look for the quoted entry on its own
  // line (a `\b` after the closing quote never matches, so test the whole
  // line instead: `  "<name>",` or `"<name>"`).
  const implStart = content.indexOf("export const IMPLEMENTED_FLAGS = [");
  if (implStart !== -1) {
    const implEnd = content.indexOf("] as const;", implStart);
    if (implEnd !== -1) {
      const implBlock = content.slice(implStart, implEnd);
      const lines = implBlock.split("\n");
      const entry = JSON.stringify(flagName);
      for (const line of lines) {
        if (line.trim() === `${entry},` || line.trim() === entry) return true;
      }
    }
  }
  // Check COMING_FLAGS block (each entry: { flag: "<name>", ... }).
  const comingStart = content.indexOf("export const COMING_FLAGS");
  if (comingStart !== -1) {
    const comingEnd = content.indexOf("];", comingStart);
    if (comingEnd !== -1) {
      const comingBlock = content.slice(comingStart, comingEnd);
      if (comingBlock.includes(`flag: ${JSON.stringify(flagName)}`)) return true;
    }
  }
  return false;
}

/**
 * Inserts `flagName` into `IMPLEMENTED_FLAGS` in flags.ts if not already
 * registered (flag.md §3.2).
 */
function updateFlagsTs(root: string, flagName: string): string | undefined {
  const rel = "src/constants/shared/flags.ts";
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }
  const implStart = content.indexOf("export const IMPLEMENTED_FLAGS = [");
  if (implStart === -1) throw new Error("IMPLEMENTED_FLAGS array not found");
  const implEnd = content.indexOf("] as const;", implStart);
  if (implEnd === -1) throw new Error("IMPLEMENTED_FLAGS closing not found");
  const implBlock = content.slice(implStart, implEnd);
  const entry = JSON.stringify(flagName);
  const alreadyRegistered = implBlock
    .split("\n")
    .some((line) => line.trim() === `${entry},` || line.trim() === entry);
  if (alreadyRegistered) {
    return undefined; // already registered — no change
  }
  // Insert just before the closing `] as const;`, matching the indent of
  // the last non-empty element line.
  const lines = implBlock.split("\n");
  let indent = "  ";
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (line.trim().length === 0) continue;
    const match = line.match(/^(\s*)/);
    indent = match?.[1] ?? "  ";
    break;
  }
  content =
    content.slice(0, implEnd) +
    `${indent}${JSON.stringify(flagName)},\n` +
    content.slice(implEnd);
  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

/**
 * Adds `{ flag: "<name>" }` to the `<command>` row of COMMAND_FLAG_MATRIX
 * in commands.ts (flag.md §3.3 / §4). The command must already exist in
 * the matrix — caller validates against COMMAND_BASE_NAMES.
 */
function updateCommandsTs(
  root: string,
  flagName: string,
  command: string,
): string | undefined {
  const rel = "src/constants/shared/commands.ts";
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }

  const rowStart = content.indexOf(`command: ${JSON.stringify(command)},`);
  if (rowStart === -1) {
    throw new Error(`COMMAND_FLAG_MATRIX row for "${command}" not found`);
  }
  // Locate this row's `flags: [ ... ]` block — the duplicate check and the
  // insertion must stay scoped to it, not scan to the end of the file.
  const flagsBlockStart = content.indexOf("flags: [", rowStart);
  if (flagsBlockStart === -1) {
    throw new Error(`COMMAND_FLAG_MATRIX row for "${command}" has no flags block`);
  }
  const flagsBlockEnd = content.indexOf("\n    ],", flagsBlockStart);
  if (flagsBlockEnd === -1) {
    throw new Error(`COMMAND_FLAG_MATRIX flags block for "${command}" not closed`);
  }
  const flagsBlock = content.slice(flagsBlockStart, flagsBlockEnd);
  if (flagsBlock.includes(`{ flag: ${JSON.stringify(flagName)} }`)) {
    return undefined; // flag already on this row — no change
  }
  // Insert as the last entry inside the flags array, before its closing
  // `],`.
  const insertAt = flagsBlockEnd;
  content =
    content.slice(0, insertAt) +
    `\n      { flag: ${JSON.stringify(flagName)} },` +
    content.slice(insertAt);
  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

export function parseCreateFlagArgs(argv: readonly string[]): CreateFlagFlags {
  const flags: CreateFlagFlags = {
    name: undefined,
    command: undefined,
    print: false,
    json: false,
    save: false,
    force: false,
    unknown: [],
  };

  let positionalSet = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === undefined) continue;
    if (arg === "--print") { flags.print = true; continue; }
    if (arg === "--json")  { flags.json = true; continue; }
    if (arg === "--save")  { flags.save = true; continue; }
    if (arg === "--force") { flags.force = true; continue; }
    if (arg === "--command") {
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("-")) {
        flags.unknown.push("--command");
        continue;
      }
      flags.command = value;
      i++;
      continue;
    }
    if (!arg.startsWith("-") && !positionalSet) {
      flags.name = arg;
      positionalSet = true;
      continue;
    }
    flags.unknown.push(arg);
  }
  return flags;
}

// ---------------------------------------------------------------------------
// Text output
// ---------------------------------------------------------------------------

/** P1 — LLM-focused text rendering of scaffolding results (`--print` stdout & `--save` .txt). */
function formatCreateFlagText(
  name: string,
  created: readonly string[],
  skipped: readonly string[],
  updated: readonly string[],
): string {
  const lines: string[] = [];
  for (const f of created) lines.push(`  [created] ${f}`);
  for (const f of skipped) lines.push(`  [skip]    ${f}`);
  for (const f of updated) lines.push(`  [updated] ${f}`);
  lines.push("-".repeat(40));
  lines.push(`  ${created.length} created · ${skipped.length} skipped · ${updated.length} updated`);
  lines.push(`zhi create-flag "${name}": done.`);
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleCreateFlag(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseCreateFlagArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi create-flag] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi create-flag <name> [--command <cmd>] [--force] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const name = flags.name;
  if (name === undefined) {
    console.error(
      `[zhi create-flag] Missing required argument: <name>\n` +
        `  Usage: zhi create-flag <name> [--command <cmd>] [--force] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (!NAME_RE.test(name)) {
    console.error(
      `[zhi create-flag] Invalid flag name "${name}" — ` +
        `must match ${NAME_RE.source} (kebab-case, 1–64 chars, starts with a letter)`,
    );
    return ExitCode.USAGE;
  }

  // Flag already removed? (flag.md §5: REMOVED_FLAGS → exit 2)
  if ((REMOVED_FLAGS as readonly string[]).includes(name)) {
    console.error(
      `[zhi create-flag] Flag "--${name}" is in REMOVED_FLAGS — do not reuse.`,
    );
    return ExitCode.USAGE;
  }

  // --command target must already be a known base name (flag.md §4).
  if (
    flags.command !== undefined &&
    !(COMMAND_BASE_NAMES as readonly string[]).includes(flags.command)
  ) {
    console.error(
      `[zhi create-flag] Unknown command "${flags.command}" — ` +
        `must be a base name from COMMAND_BASE_NAMES.`,
    );
    return ExitCode.USAGE;
  }

  const root = findProjectRoot();
  if (root === undefined) {
    console.error(
      `[zhi create-flag] No project root found (no .git/ or package.json up the tree)`,
    );
    return ExitCode.FAIL;
  }

  // Idempotency check (flag.md §2 #2 / §5): the on-disk registry is the
  // source of truth, because a previous run may have edited flags.ts
  // without a rebuild. Checked BEFORE any file write — a second run of
  // the same command exits 0 without touching anything. With --force the
  // check is skipped so placeholder files are re-written (flag.md §2 #9:
  // "--force — override bila file placeholder sudah ada", DoD #6).
  const registered =
    (IMPLEMENTED_FLAGS as readonly string[]).includes(name) ||
    (COMING_FLAGS as readonly { flag: string }[]).some((entry) => entry.flag === name) ||
    isFlagRegisteredOnDisk(root, name);
  if (registered && !flags.force) {
    console.log(
      `flag "${name}" is already registered in IMPLEMENTED_FLAGS/COMING_FLAGS — nothing to do`,
    );
    return ExitCode.OK;
  }

  const created: string[] = [];
  const skipped: string[] = [];
  const updated: string[] = [];
  let error: string | undefined;

  // 1. Three flag placeholders + proposal doc. Without --force, an existing
  //    placeholder file is SKIPPED (same policy as create-command &
  //    health --fix); with --force it is overridden (flag.md §2 #9:
  //    "--force — override bila file placeholder sudah ada").
  const files: Array<[string, string]> = [
    ["src/functions/flags/" + name + ".ts",  flagFnPlaceholder(name)],
    ["src/constants/flags/" + name + ".ts",   flagPlaceholder(name, "constants")],
    ["src/types/flags/" + name + ".ts",       flagPlaceholder(name, "types")],
    ["docs/id/proposals/flags/" + name + ".md",         flagDocPlaceholder(name)],
  ];
  for (const [rel, content] of files) {
    const result = writeFile(root, rel, content, flags.force);
    if (result.status === "error") {
      if (error === undefined) error = result.detail;
      break;
    }
    if (result.status === "created") created.push(rel);
    if (result.status === "skip")   skipped.push(rel);
  }

  // 2. Update shared/flags.ts
  if (error === undefined) {
    const rel = updateFlagsTs(root, name);
    if (rel !== undefined) updated.push(rel);
  }

  // 3. (optional) Update COMMAND_FLAG_MATRIX in shared/commands.ts
  if (error === undefined && flags.command !== undefined) {
    const rel = updateCommandsTs(root, name, flags.command);
    if (rel !== undefined) updated.push(rel);
  }

  if (error !== undefined) {
    console.error(`[zhi create-flag] ${error}`);
    return ExitCode.FAIL;
  }

  const output: CreateFlagJsonOutput = {
    flag: name,
    created,
    updated,
    skipped: created.length === 0 && updated.length === 0,
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(output));
  } else if (flags.print) {
    process.stdout.write(formatCreateFlagText(name, created, skipped, updated));
  } else {
    for (const f of created)  console.log(`  [created] ${f}`);
    for (const f of skipped) console.log(`  [skip]    ${f}`);
    for (const f of updated) console.log(`  [updated] ${f}`);
    console.log("-".repeat(40));
    console.log(
      `  ${created.length} created · ${skipped.length} skipped · ${updated.length} updated`,
    );
    console.log(`zhi create-flag "${name}": done.`);
  }

  if (flags.save) {
    const saved = flags.json
      ? saveJsonFile("create-flag.json", output)
      : saveTextFile("create-flag.txt", formatCreateFlagText(name, created, skipped, updated));
    if (saved === undefined) {
      console.error("[zhi create-flag] no project root; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi create-flag] saved ${saved}`);
  }

  return ExitCode.OK;
}
