/**
 * Handler for `zhi create-command` — scaffold a new subcommand.
 * See docs/id/proposals/commands/create/command.md for the full design.
 *
 * Creates three placeholder modules (functions/constants/types commands/),
 * registers the new name in COMMAND_BASE_NAMES + COMMAND_HANDLER_EXPORTS,
 * adds a COMMAND_FLAG_MATRIX row, and scaffolds any new flags requested
 * on the command line (same behaviour as `zhi create-flag`, flag.md §5).
 */

import fs from "node:fs";
import path from "node:path";

import {
  COMMAND_BASE_NAMES,
} from "../../constants/shared/commands.js";
import {
  IMPLEMENTED_FLAGS,
  REMOVED_FLAGS,
} from "../../constants/shared/flags.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import type {
  CreateCommandFlags,
  CreateCommandJsonOutput,
} from "../../types/commands/create-command.js";

// ---------------------------------------------------------------------------
// Name validation (command.md §2 decision #1)
// ---------------------------------------------------------------------------

const NAME_RE = /^[a-z][a-z0-9-]{0,63}$/;

function toExportName(name: string): string {
  // "vcs-status" → "vcsStatus" ; "test" → "test"
  const camel = name.replace(/-([a-z0-9])/g, (_, c: string) =>
    c.toUpperCase(),
  );
  return `${camel}Handle`;
}

// ---------------------------------------------------------------------------
// Placeholder templates
// ---------------------------------------------------------------------------

function commandFnPlaceholder(name: string): string {
  return (
    `/**\n` +
    ` * ${name} — see docs/id/proposals/commands/${name}.md.\n` +
    ` *\n` +
    ` * Reserved placeholder. Implementation currently lives in\n` +
    ` * src/functions/commands/${name}.ts. Split out into a dedicated\n` +
    ` * module when this command needs its own behaviour beyond\n` +
    ` * inline handling.\n` +
    ` */\n\n` +
    `import { ExitCode } from "../../constants/shared/exit-codes.js";\n\n` +
    `export async function ${toExportName(name)}(\n` +
    `  argv: readonly string[],\n` +
    `): Promise<ExitCode> {\n` +
    `  return ExitCode.OK;\n` +
    `}\n`
  );
}

function placeholder(name: string, kind: "constants" | "types"): string {
  return (
    `/**\n` +
    ` * ${kind} module for ${name} — reserved placeholder\n` +
    ` * (docs/id/proposals/src-structure.md §2).\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

function flagFnPlaceholder(flag: string): string {
  return (
    `/**\n` +
    ` * ${flag} flag — see docs/id/proposals/flags/${flag}.md.\n` +
    ` *\n` +
    ` * Reserved placeholder. Implementation currently lives in\n` +
    ` * src/functions/flags/${flag}.ts.\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

/**
 * Minimal (near-empty) proposal docs. `zhi health` requires a
 * `docs/id/proposals/flags/<name>.md` for every flag module (flag-1to1-*),
 * so a new flag gets this stub; the user fills in the real proposal.
 */
function flagDocPlaceholder(flag: string): string {
  return `# Proposal: \`--${flag}\`\n\n> Status: **PROPOSAL** — belum diimplementasikan.\n`;
}

function commandDocPlaceholder(name: string): string {
  return `# Proposal: \`zhi ${name}\`\n\n> Status: **PROPOSAL** — belum diimplementasikan.\n`;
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
    // Same skip semantics as `zhi health --fix` (fix.md §7): file
    // existence alone is the skip condition — never overwrite.
    return { status: "skip", detail: `${relPath} already exists` };
  }
  try {
    const dir = path.dirname(abs);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    return { status: exists ? "skip" : "created", detail: relPath };
  } catch (err) {
    return {
      status: "error",
      detail: `could not write ${relPath}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Finds the indentation of the last non-empty line between `start` and
 * `end` in `content` (used to match array/object literal formatting).
 */
function findIndent(content: string, start: number, end: number): string {
  const segment = content.slice(start, end);
  const lines = segment.split("\n");
  // Walk backwards to find the last non-empty line, then return its indent.
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (line.trim().length === 0) continue;
    const match = line.match(/^(\s*)/);
    return match?.[1] ?? "  ";
  }
  return "  ";
}

// ---------------------------------------------------------------------------
// Registry updates (commands.ts / flags.ts)
// ---------------------------------------------------------------------------

/**
 * Inserts `entry` into the array literal `COMMAND_BASE_NAMES` in
 * commands.ts, before the closing `] as const;`.
 */
function updateCommandsTs(root: string, name: string, flags: readonly string[]): string | undefined {
  const rel = "src/constants/shared/commands.ts";
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }

  // 1. COMMAND_BASE_NAMES — insert the base name just before the closing
  //    `] as const;`, matching the indentation of the last non-empty element.
  if (!new RegExp(`^\s*${JSON.stringify(name)},?\s*$`, "m").test(content)) {
    const arrStart = content.indexOf("export const COMMAND_BASE_NAMES = [");
    if (arrStart === -1) throw new Error("COMMAND_BASE_NAMES array not found");
    const arrEnd = content.indexOf("] as const;", arrStart);
    if (arrEnd === -1) throw new Error("COMMAND_BASE_NAMES closing not found");
    const indent = findIndent(content, arrStart, arrEnd);
    content =
      content.slice(0, arrEnd) +
      `${indent}${JSON.stringify(name)},\n` +
      content.slice(arrEnd);
  }

  // 2. COMMAND_HANDLER_EXPORTS — insert the handler export just before
  //    the closing `};`, matching the indentation of the last entry.
  const exportName = toExportName(name);
  if (exportName !== undefined && !content.includes(`: "${exportName}"`)) {
    const recStart = content.indexOf("export const COMMAND_HANDLER_EXPORTS:");
    if (recStart === -1) throw new Error("COMMAND_HANDLER_EXPORTS not found");
    const recEnd = content.indexOf("};", recStart);
    if (recEnd === -1) throw new Error("COMMAND_HANDLER_EXPORTS closing brace not found");
    const indent = findIndent(content, recStart, recEnd);
    content =
      content.slice(0, recEnd) +
      `${indent}${JSON.stringify(name)}: "${exportName}",\n` +
      content.slice(recEnd);
  }

  // 3. COMMAND_FLAG_MATRIX — add a row before the closing `] as const;`.
  if (!content.includes(`command: "${name}"`)) {
    const flagsEntries =
      flags.length > 0
        ? flags.map((f) => `      { flag: "${f}" },`).join("\n")
        : `      { flag: "print" },\n      { flag: "json" },\n      { flag: "save" },`;
    const row =
      `  {\n` +
      `    command: "${name}",\n` +
      `    description: "<TODO>",\n` +
      `    flags: [\n` +
      `${flagsEntries}\n` +
      `    ],\n` +
      `  },\n`;
    // Find the last `},` before `] as const;`
    const matrixEnd = content.lastIndexOf("] as const;");
    if (matrixEnd === -1) throw new Error("COMMAND_FLAG_MATRIX closing not found");
    const lastRowEnd = content.lastIndexOf("},", matrixEnd);
    if (lastRowEnd === -1) throw new Error("no existing matrix row found");
    content =
      content.slice(0, lastRowEnd + 2) +
      "\n" +
      row +
      content.slice(lastRowEnd + 2);
  }

  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

/**
 * Inserts `name` into `IMPLEMENTED_FLAGS` in flags.ts if not already
 * registered.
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
  // Check if the flag is already registered anywhere in IMPLEMENTED_FLAGS.
  const implBlock = content
    .slice(
      content.indexOf("export const IMPLEMENTED_FLAGS = ["),
      content.indexOf("] as const;", content.indexOf("export const IMPLEMENTED_FLAGS = [")),
    );
  if (new RegExp(`"${flagName}"\\b`).test(implBlock)) {
    return undefined; // already registered — no change
  }
  // Insert just before `] as const;` with matching indent.
  const arrStart = content.indexOf("export const IMPLEMENTED_FLAGS = [");
  const arrEnd = content.indexOf("] as const;", arrStart);
  const indent = findIndent(content, arrStart, arrEnd);
  content =
    content.slice(0, arrEnd) +
    `${indent}${JSON.stringify(flagName)},\n` +
    content.slice(arrEnd);
  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

export function parseCreateCommandArgs(argv: readonly string[]): CreateCommandFlags {
  const flags: CreateCommandFlags = {
    name: undefined,
    print: false,
    json: false,
    save: false,
    force: false,
    extraFlags: [],
    unknown: [],
  };

  let positionalSet = false;
  for (const arg of argv) {
    if (arg === "--print") { flags.print = true; continue; }
    if (arg === "--json")  { flags.json = true; continue; }
    if (arg === "--save")  { flags.save = true; continue; }
    if (arg === "--force") { flags.force = true; continue; }
    if (arg.startsWith("--") && !arg.startsWith("--print") && !arg.startsWith("--save") && !arg.startsWith("--force") && !arg.startsWith("--json")) {
      // --<flag> passed as an optional flag to attach to the command matrix
      const flagName = arg.slice(2);
      flags.extraFlags.push(flagName);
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
function formatCreateCommandText(
  name: string,
  created: readonly string[],
  skipped: readonly string[],
  updated: readonly string[],
): string {
  const lines: string[] = [];
  for (const f of created) lines.push(`  [created] ${f}`);
  for (const f of skipped) lines.push(`  [skip]    ${f}`);
  for (const f of updated) lines.push(`  [updated] ${f}`);
  if (created.length === 0 && updated.length === 0) {
    lines.push("  [skip]  nothing to do (files already present)");
  } else {
    lines.push("-".repeat(40));
    lines.push(`  ${created.length} created · ${skipped.length} skipped · ${updated.length} updated`);
  }
  lines.push(`zhi create-command "${name}": done.`);
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleCreateCommand(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseCreateCommandArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi create-command] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi create-command <name> [--force] [--print] [--json] [--save] [--<flag>…]`,
    );
    return ExitCode.USAGE;
  }

  const name = flags.name;
  if (name === undefined) {
    console.error(
      `[zhi create-command] Missing required argument: <name>\n` +
        `  Usage: zhi create-command <name> [--force] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (!NAME_RE.test(name)) {
    console.error(
      `[zhi create-command] Invalid name "${name}" — ` +
        `must match ${NAME_RE.source} (kebab-case, 1–64 chars, starts with a letter)`,
    );
    return ExitCode.USAGE;
  }

  // Already registered?
  if ((COMMAND_BASE_NAMES as readonly string[]).includes(name)) {
    console.error(
      `[zhi create-command] Command "${name}" is already registered in COMMAND_BASE_NAMES — nothing to scaffold.`,
    );
    return ExitCode.FAIL;
  }

  // Check REMOVED_FLAGS
  const removedHit = flags.extraFlags.filter((f) =>
    (REMOVED_FLAGS as readonly string[]).includes(f),
  );
  if (removedHit.length > 0) {
    console.error(
      `[zhi create-command] Flag(s) ${removedHit.map((f) => `--${f}`).join(", ")} ` +
        `are in REMOVED_FLAGS — do not reuse.`,
    );
    return ExitCode.USAGE;
  }

  const root = findProjectRoot();
  if (root === undefined) {
    console.error(
      `[zhi create-command] No project root found (no .git/ or package.json up the tree)`,
    );
    return ExitCode.FAIL;
  }

  // Determine which new flags need scaffolding
  const newFlags = flags.extraFlags.filter(
    (f) => !(IMPLEMENTED_FLAGS as readonly string[]).includes(f),
  );

  const created: string[] = [];
  const skipped: string[] = [];
  const updated: string[] = [];
  let error: string | undefined;

  // 1. Three command placeholders — error if they already exist
  //    without --force (proposal §2 #9: "tanpa --force → exit 1").
  const files: Array<[string, string]> = [
    ["src/functions/commands/" + name + ".ts", commandFnPlaceholder(name)],
    ["src/constants/commands/" + name + ".ts", placeholder(name, "constants")],
    ["src/types/commands/" + name + ".ts",     placeholder(name, "types")],
  ];
  for (const [rel, content] of files) {
    const abs = path.join(root, rel);
    if (fs.existsSync(abs) && !flags.force) {
      error = `${rel} already exists (use --force to override)`;
      break;
    }
    const result = writeFile(root, rel, content, flags.force);
    if (result.status === "error") {
      if (error === undefined) error = result.detail;
      break;
    }
    if (result.status === "created") created.push(rel);
    if (result.status === "skip")   skipped.push(rel);
  }

  // 2. Flag placeholders for any new flags — skip if pre-existing
  //    (placeholder files created by health --fix or prior runs are fine).
  for (const flag of newFlags) {
    if (error !== undefined) break;
    const flagFiles: Array<[string, string]> = [
      ["src/functions/flags/" + flag + ".ts",   flagFnPlaceholder(flag)],
      ["src/constants/flags/" + flag + ".ts",   placeholder(flag, "constants")],
      ["src/types/flags/" + flag + ".ts",       placeholder(flag, "types")],
      ["docs/id/proposals/flags/" + flag + ".md",        flagDocPlaceholder(flag)],
    ];
    for (const [rel, content] of flagFiles) {
      const result = writeFile(root, rel, content, flags.force);
      if (result.status === "error") {
        if (error === undefined) error = result.detail;
        break;
      }
      if (result.status === "created") created.push(rel);
      if (result.status === "skip")   skipped.push(rel);
    }
  }

  // 3. Proposal doc for the new command — skip if the user already
  //    wrote one (never overwrite a hand-edited doc).
  if (error === undefined) {
    const docRel = "docs/id/proposals/commands/" + name + ".md";
    const result = writeFile(root, docRel, commandDocPlaceholder(name), flags.force);
    if (result.status === "error") {
      error = result.detail;
    } else if (result.status === "created") {
      created.push(docRel);
    } else {
      skipped.push(docRel);
    }
  }

  // 3. Update shared/commands.ts
  if (error === undefined) {
    const rel = updateCommandsTs(root, name, newFlags);
    if (rel !== undefined) updated.push(rel);
  }

  // 4. Update shared/flags.ts for new flags
  if (error === undefined) {
    for (const flag of newFlags) {
      const rel = updateFlagsTs(root, flag);
      if (rel !== undefined && !updated.includes(rel)) updated.push(rel);
    }
  }

  // Output — include skip counts in the summary
  if (error !== undefined) {
    console.error(`[zhi create-command] ${error}`);
    return ExitCode.FAIL;
  }

  const output: CreateCommandJsonOutput = {
    command: name,
    created,
    updated,
    flags: flags.extraFlags,
  };

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(output));
  } else if (flags.print) {
    process.stdout.write(formatCreateCommandText(name, created, skipped, updated));
  } else {
    for (const f of created)  console.log(`  [created] ${f}`);
    for (const f of skipped)  console.log(`  [skip]    ${f}`);
    for (const f of updated)  console.log(`  [updated] ${f}`);
    if (created.length === 0 && updated.length === 0) {
      console.log("  [skip]  nothing to do (files already present)");
    } else {
      console.log("-".repeat(40));
      console.log(
        `  ${created.length} created · ${skipped.length} skipped · ${updated.length} updated`,
      );
    }
    console.log(`zhi create-command "${name}": done.`);
  }

  if (flags.save) {
    const saved = flags.json
      ? saveJsonFile("create-command.json", output)
      : saveTextFile("create-command.txt", formatCreateCommandText(name, created, skipped, updated));
    if (saved === undefined) {
      console.error("[zhi create-command] no project root; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi create-command] saved ${saved}`);
  }

  return ExitCode.OK;
}
