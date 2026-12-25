/**
 * Handler for `zhi-cli create-command` — scaffold a new subcommand.
 * See docs/id/cli/proposals/commands/create-command.md for the full design.
 *
 * Creates three placeholder modules (functions/constants/types commands/),
 * registers the new name in the domain's base-name list + handler-export
 * record, creates a stub proposal doc, and adds a command-flag-matrix row.
 * Flag scaffolding belongs to `zhi-cli create-flag` (Fix #39, #46).
 */

import fs from "node:fs";
import path from "node:path";

import {
  COMMAND_BASE_NAMES,
} from "../../constants/shared/commands.js";
import {
  CREATE_COMMAND_BIN_TOKEN,
  CREATE_COMMAND_DOMAIN_TOKEN,
  CREATE_COMMAND_EXIT_CODE_PATH_TOKEN,
  CREATE_COMMAND_EXPORT_NAME_TOKEN,
  CREATE_COMMAND_NAME_TOKEN,
  CREATE_COMMAND_PROPOSAL_CONTENT,
  CREATE_COMMAND_PROPOSAL_PATH,
  CREATE_COMMAND_SCAFFOLD,
} from "../../constants/commands/create-command.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { resolverFlags } from "../shared/resolvers.js";
import { readDomains } from "../shared/domains.js";
import { DOMAINS } from "../../constants/shared/domains.js";
import type {
  CreateCommandFlags,
  CreateCommandJsonOutput,
} from "../../types/commands/create-command.js";

// ---------------------------------------------------------------------------
// Name validation (command.md §2 decision #1)
// ---------------------------------------------------------------------------

const NAME_RE = /^[a-z][a-z0-9-]{0,63}$/;

function toExportName(name: string): string {
  // "vcs-status" → "vcsStatus"; "foo-" → "foo" (trailing hyphen is valid in NAME_RE).
  const camel = name
    .replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase())
    .replace(/-+$/, "");
  return `${camel}Handle`;
}

function renderCommandScaffold(
  name: string,
  domain: string,
): Array<[string, string]> {
  const exitCodePath =
    domain === "cli"
      ? "../../constants/shared/exit-codes.js"
      : "../../../cli/constants/shared/exit-codes.js";
  const bin = domain === "cli" ? "zhi-cli" : "zhi-ai";
  const exportName = toExportName(name);
  return CREATE_COMMAND_SCAFFOLD.map((entry) => [
    entry.path
      .replaceAll(CREATE_COMMAND_DOMAIN_TOKEN, domain)
      .replaceAll(CREATE_COMMAND_NAME_TOKEN, name),
    entry.content
      .replaceAll(CREATE_COMMAND_DOMAIN_TOKEN, domain)
      .replaceAll(CREATE_COMMAND_NAME_TOKEN, name)
      .replaceAll(CREATE_COMMAND_EXPORT_NAME_TOKEN, exportName)
      .replaceAll(CREATE_COMMAND_EXIT_CODE_PATH_TOKEN, exitCodePath)
      .replaceAll(CREATE_COMMAND_BIN_TOKEN, bin),
  ]);
}

// ---------------------------------------------------------------------------
// File writes
// ---------------------------------------------------------------------------

function writeFile(
  root: string,
  relPath: string,
  content: string,
): { status: "created" | "skip" | "error"; detail: string } {
  const abs = path.join(root, relPath);
  const exists = fs.existsSync(abs);
  if (exists) {
    // Same skip semantics as `zhi-cli health --fix` (fix.md §7): file
    // existence alone is the skip condition — never overwrite.
    return { status: "skip", detail: `${relPath} already exists` };
  }
  try {
    const dir = path.dirname(abs);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    return { status: "created", detail: relPath };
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
// Registry updates (commands.ts / command-handler-exports.ts)
// ---------------------------------------------------------------------------

/**
 * Resolves the on-disk commands registry path for a domain.
 *
 * `cli` → `src/cli/constants/shared/commands.ts`
 * (array: `COMMAND_BASE_NAMES`; handler exports live in
 * `command-handler-exports.ts`, see `handlerExportsRelPath`).
 * `ai`  → `src/ai/constants/shared/commands.ts`
 * (array: `AI_COMMAND_BASE_NAMES`; handler exports live in
 * `command-handler-exports.ts`, see `handlerExportsRelPath`). The
 * command↔flag matrix is NOT here — it lives in `command-flag-matrix.ts`
 * for both domains.
 *
 * Returns `undefined` for a domain with no registry file — the scaffolded
 * placeholder modules are still created; only the registry update is skipped.
 */
function commandsRegistryRelPath(domain: string): string | undefined {
  switch (domain) {
    case "cli":
      return "src/cli/constants/shared/commands.ts";
    case "ai":
      return "src/ai/constants/shared/commands.ts";
    default:
      return undefined;
  }
}

/** Array-literal name for the domain's command base-name list. */
function commandBaseNamesArray(domain: string): string {
  return domain === "ai" ? "AI_COMMAND_BASE_NAMES" : "COMMAND_BASE_NAMES";
}

/**
 * Whether `name` already appears in the domain's on-disk command
 * base-name array (`src/{domain}/constants/shared/commands.ts`).
 * The on-disk registry is the source of truth (a previous scaffold run
 * may have edited it without a rebuild), same policy as
 * `isFlagRegisteredOnDisk` in `create-flag.ts`.
 */
function isCommandRegisteredOnDisk(
  root: string,
  name: string,
  domain: string,
): boolean {
  const rel = commandsRegistryRelPath(domain);
  if (rel === undefined) return false;
  let content: string;
  try {
    content = fs.readFileSync(path.join(root, rel), "utf8");
  } catch {
    return false;
  }
  const baseArr = commandBaseNamesArray(domain);
  const arrStart = content.indexOf(`export const ${baseArr} = [`);
  if (arrStart === -1) return false;
  const arrEnd = content.indexOf("] as const;", arrStart);
  if (arrEnd === -1) return false;
  const block = content.slice(arrStart, arrEnd);
  const entry = JSON.stringify(name);
  return block
    .split("\n")
    .some((line) => line.trim() === `${entry},` || line.trim() === entry);
}

/** Array-literal name for the domain's handler-export record. */
function handlerExportsRecord(domain: string): string {
  return domain === "ai"
    ? "AI_COMMAND_HANDLER_EXPORTS"
    : "COMMAND_HANDLER_EXPORTS";
}

/**
 * On-disk path of the domain's handler-export record module.
 *
 * Both domains keep the handler-export record in its own
 * `command-handler-exports.ts` module — split out of `commands.ts` so
 * the base-name list and the export-name lookup evolve independently.
 */
function handlerExportsRelPath(domain: string): string | undefined {
  switch (domain) {
    case "cli":
      return "src/cli/constants/shared/command-handler-exports.ts";
    case "ai":
      return "src/ai/constants/shared/command-handler-exports.ts";
    default:
      return undefined;
  }
}

/** Array-literal name for the domain's command↔flag matrix. */
function commandFlagMatrixArray(domain: string): string {
  return domain === "ai" ? "AI_COMMAND_FLAG_MATRIX" : "COMMAND_FLAG_MATRIX";
}

/**
 * On-disk path of the domain's command↔flag matrix module.
 *
 * Both domains keep their matrix in a dedicated `command-flag-matrix.ts`
 * (a `Record<…BaseName, Omit<CommandFlagCombination, "command">>`):
 * `src/cli/constants/shared/command-flag-matrix.ts` and
 * `src/ai/constants/shared/command-flag-matrix.ts`.
 */
function commandFlagMatrixRelPath(domain: string): string | undefined {
  switch (domain) {
    case "cli":
      return "src/cli/constants/shared/command-flag-matrix.ts";
    case "ai":
      return "src/ai/constants/shared/command-flag-matrix.ts";
    default:
      return undefined;
  }
}

/** Inserts a new command row into the domain's matrix record module. */
function updateMatrixRecord(
  root: string,
  name: string,
  flags: readonly string[],
  domain: string,
): string | undefined {
  const rel = commandFlagMatrixRelPath(domain);
  if (rel === undefined) return undefined;
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }
  if (content.includes(`"${name}": {`)) return undefined;

  const entryFor = (f: string): string =>
    `      ${JSON.stringify(f)}: {\n` +
    `        description: "<TODO>",\n` +
    `      },`;
  const flagKeys =
    flags.length > 0
      ? flags
      : ["print", "json", "save"];
  const row =
    `  ${JSON.stringify(name)}: {\n` +
    `    description: "<TODO>",\n` +
    `    flags: {\n` +
    `${flagKeys.map(entryFor).join("\n")}\n` +
    `    },\n` +
    `  },\n`;

  const matrixArr = commandFlagMatrixArray(domain);
  const matrixStart = content.indexOf(`export const ${matrixArr}`);
  if (matrixStart === -1) throw new Error(`${matrixArr} not found`);
  const matrixEnd = content.lastIndexOf("};");
  if (matrixEnd === -1 || matrixEnd < matrixStart) {
    throw new Error(`${matrixArr} closing brace not found`);
  }
  content =
    content.slice(0, matrixEnd) +
    row +
    content.slice(matrixEnd);
  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

function updateCommandsTs(
  root: string,
  name: string,
  flags: readonly string[],
  domain: string,
): string[] {
  const rel = commandsRegistryRelPath(domain);
  if (rel === undefined) return [];
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return [];
  }
  const updatedRels: string[] = [];

  const baseArr = commandBaseNamesArray(domain);
  const exportsRec = handlerExportsRecord(domain);

  // 1. Base-name array — insert the base name just before the closing
  //    `] as const;`, matching the indentation of the last non-empty element.
  if (!new RegExp(`^\\s*${JSON.stringify(name)},?\\s*$`, "m").test(content)) {
    const arrStart = content.indexOf(`export const ${baseArr} = [`);
    if (arrStart === -1) throw new Error(`${baseArr} array not found`);
    const arrEnd = content.indexOf("] as const;", arrStart);
    if (arrEnd === -1) throw new Error(`${baseArr} closing not found`);
    const indent = findIndent(content, arrStart, arrEnd);
    content =
      content.slice(0, arrEnd) +
      `${indent}${JSON.stringify(name)},\n` +
      content.slice(arrEnd);
  }

  // 2. Handler-export record — insert the handler export just before
  //    the closing `};`, matching the indentation of the last entry.
  //    Lives in `handlerExportsRelPath(domain)` (its own module for
  //    both domains, Fix #45).
  const exportName = toExportName(name);
  const exportsRel = handlerExportsRelPath(domain);
  if (
    exportName !== undefined &&
    exportsRel !== undefined &&
    !content.includes(`: "${exportName}"`)
  ) {
    const exportsAbs = path.join(root, exportsRel);
    const exportsIsSameFile = exportsRel === rel;
    let exportsContent = exportsIsSameFile
      ? content
      : fs.readFileSync(exportsAbs, "utf8");
    const recStart = exportsContent.indexOf(`export const ${exportsRec}:`);
    if (recStart === -1) throw new Error(`${exportsRec} not found`);
    const recEnd = exportsContent.indexOf("};", recStart);
    if (recEnd === -1) throw new Error(`${exportsRec} closing brace not found`);
    const indent = findIndent(exportsContent, recStart, recEnd);
    exportsContent =
      exportsContent.slice(0, recEnd) +
      `${indent}${JSON.stringify(name)}: "${exportName}",\n` +
      exportsContent.slice(recEnd);
    if (exportsIsSameFile) {
      content = exportsContent;
    } else {
      fs.writeFileSync(exportsAbs, exportsContent, "utf8");
      updatedRels.push(exportsRel);
    }
  }

  // 3. Command↔flag matrix — lives in its own module for BOTH domains
  //    (`command-flag-matrix.ts`, a `Record<…BaseName, …>`), so it is
  //    updated separately by `updateMatrixRecord`.

  fs.writeFileSync(abs, content, "utf8");
  updatedRels.unshift(rel);
  return updatedRels;
}


// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parses `zhi-cli create-command [flags]` via the shared `resolverFlags`
 * data-driven parser (Fix #39; `--name` is a value flag per `name.md`).
 *
 * The old positional-arg form (`zhi create-command <name>`) is no longer
 * accepted — bare positionals land in `unknown[]` → USAGE (2).
 * `--name <n>` is required; missing → USAGE at the handler level.
 */
export function parseCreateCommandArgs(argv: readonly string[]): CreateCommandFlags {
  const parsed = resolverFlags(argv);
  return {
    name: parsed.values.name,
    domain: parsed.values.domain,
    print: parsed.bool.print,
    json: parsed.bool.json,
    save: parsed.bool.save,
    unknown: [...parsed.unknown],
  };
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
  lines.push(`zhi-cli create-command "${name}": done.`);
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
        `\n  Usage: zhi-cli create-command --name <n> --domain <d> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  // --name required (name.md §2 #3, #5: value-taking, no default → USAGE)
  const name = flags.name;
  if (name === undefined) {
    console.error(
      `[zhi create-command] Missing required flag: --name <n>\n` +
        `  Usage: zhi-cli create-command --name <n> --domain <d> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (!NAME_RE.test(name)) {
    console.error(
      `[zhi create-command] Invalid --name "${name}" — ` +
        `must match ${NAME_RE.source} (kebab-case, 1–64 chars, starts with a letter)`,
    );
    return ExitCode.USAGE;
  }

  // --domain required (domain.md §2 #2, #3: value-taking, no default → USAGE)
  const domain = flags.domain;
  if (domain === undefined) {
    console.error(
      `[zhi create-command] Missing required flag: --domain <d>\n` +
        `  Usage: zhi-cli create-command --name <n> --domain <d> [--print] [--json] [--save]\n` +
        `  Valid domains: ${DOMAINS.join(", ")}`,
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

  // --domain: membership against the on-disk `DOMAINS` registry (a domain
  // added by `create-domain` is visible without rebuilding).
  const domains = readDomains(root);
  if (!domains.includes(domain)) {
    console.error(
      `[zhi create-command] Invalid --domain "${domain}" — ` +
        `must be one of: ${domains.join(", ")}`,
    );
    return ExitCode.USAGE;
  }

  // Already registered in the target domain's command base-name list?
  // Checked on disk (the on-disk registry is the source of truth, same
  // policy as `create-flag`) plus the compile-time `cli` list.
  if (
    (domain === "cli" &&
      (COMMAND_BASE_NAMES as readonly string[]).includes(name)) ||
    isCommandRegisteredOnDisk(root, name, domain)
  ) {
    const arr = commandBaseNamesArray(domain);
    console.error(
      `[zhi create-command] Command "${name}" is already registered in ${arr} — nothing to scaffold.`,
    );
    return ExitCode.FAIL;
  }

  const created: string[] = [];
  const skipped: string[] = [];
  const updated: string[] = [];
  let error: string | undefined;

  // 1. Three command placeholders — error if they already exist
  //    (proposal §2 #9: an existing target file → exit 1).
  // Registry updates target the scaffolded domain's own files:
  // `src/{domain}/constants/shared/commands.ts` (base names + handler
  // exports) and `src/{domain}/constants/shared/command-flag-matrix.ts`.
  const files = renderCommandScaffold(name, domain);
  // Pre-check every target before writing anything so a failure never
  // leaves a partial scaffold behind.
  const existing = files.find(([rel]) => fs.existsSync(path.join(root, rel)));
  if (existing !== undefined) {
    error = `${existing[0]} already exists`;
  }
  if (error === undefined) {
    for (const [rel, content] of files) {
      const result = writeFile(root, rel, content);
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
    const docRel = CREATE_COMMAND_PROPOSAL_PATH
      .replaceAll(CREATE_COMMAND_DOMAIN_TOKEN, domain)
      .replaceAll(CREATE_COMMAND_NAME_TOKEN, name);
    const docContent = CREATE_COMMAND_PROPOSAL_CONTENT
      .replaceAll(CREATE_COMMAND_DOMAIN_TOKEN, domain)
      .replaceAll(CREATE_COMMAND_NAME_TOKEN, name)
      .replaceAll(CREATE_COMMAND_BIN_TOKEN, domain === "cli" ? "zhi-cli" : "zhi-ai");
    const result = writeFile(root, docRel, docContent);
    if (result.status === "error") {
      error = result.detail;
    } else if (result.status === "created") {
      created.push(docRel);
    } else {
      skipped.push(docRel);
    }
  }

  // 3. Update the domain's base-name list (+ its handler-exports module).
  if (error === undefined) {
    for (const rel of updateCommandsTs(root, name, [], domain)) {
      updated.push(rel);
    }
  }

  // 3b. Update the domain's command↔flag matrix module (`command-flag-matrix.ts`).
  if (error === undefined) {
    const rel = updateMatrixRecord(root, name, [], domain);
    if (rel !== undefined) updated.push(rel);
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
    console.log(`zhi-cli create-command "${name}": done.`);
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
