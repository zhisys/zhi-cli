/**
 * Handler for `zhi-cli create-flag` — scaffold a new flag.
 * See docs/id/cli/proposals/commands/create/flag.md for the full design.
 *
 * Creates three placeholder modules (functions/constants/types flags/),
 * a minimal proposal doc at `docs/id/<domain>/proposals/flags/<name>.md`
 * (keeps `zhi-cli health` `flag-1to1-*` green), and registers the flag in
 * the target domain's flags registry (`src/<domain>/constants/shared/flags.ts`)
 * and command↔flag matrix (`src/<domain>/constants/shared/command-flag-matrix.ts`).
 * Non-`cli` domains also register in the shared `cli` registry so the
 * shared `resolverFlags` parser (driven by `IMPLEMENTED_FLAGS`) recognizes
 * the flag and `AI_IMPLEMENTED_FLAGS` stays assignable to `ImplementedFlag`.
 */

import fs from "node:fs";
import path from "node:path";

import {
  IMPLEMENTED_FLAGS,
} from "../../constants/shared/flags.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { resolverFlags } from "../shared/resolvers.js";
import { DOMAINS } from "../flags/health.js";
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

function flagFnPlaceholder(flag: string, domain: string): string {
  return (
    `/**\n` +
    ` * ${flag} flag — see docs/id/${domain}/proposals/flags/${flag}.md.\n` +
    ` *\n` +
    ` * Reserved placeholder. Implementation currently lives in\n` +
    ` * src/${domain}/functions/flags/${flag}.ts. Split out into a dedicated\n` +
    ` * module when this flag needs its own behaviour beyond inline\n` +
    ` * handling.\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

function flagPlaceholder(
  flag: string,
  kind: "constants" | "types",
  domain: string,
): string {
  return (
    `/**\n` +
    ` * ${kind} module for the ${flag} flag — reserved placeholder\n` +
    ` * (docs/id/${domain}/proposals/src-structure.md §2).\n` +
    ` */\n\n` +
    `export {};\n`
  );
}

/**
 * Minimal proposal doc so `zhi-cli health` `flag-1to1-*` stays green after
 * scaffolding (same policy as `create-command`'s command doc stub —
 * docs/id/cli/proposals/commands/create/command.md §6): never overwrite a hand-edited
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
): { status: "created" | "skip" | "error"; detail: string } {
  const abs = path.join(root, relPath);
  const exists = fs.existsSync(abs);
  if (exists) {
    // File existence alone is the skip condition — never overwrite.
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
// Registry updates (flags.ts / commands.ts)
// ---------------------------------------------------------------------------

/**
 * Finds the index of the `}` that closes the object/block literal whose
 * opening `{` is at `openIdx` in `content`. Skips string literals
 * (`"`, `'`, `` ` ``) and `//` / `/* *\/` comments so braces inside them
 * never affect the depth count. Returns `-1` when unbalanced.
 */
function findObjectClose(content: string, openIdx: number): number {
  let depth = 0;
  let quote: string | undefined;
  let i = openIdx;
  while (i < content.length) {
    const ch = content[i] as string;
    if (quote !== undefined) {
      if (ch === "\\") {
        i += 2;
        continue;
      }
      if (ch === quote) quote = undefined;
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      i += 1;
      continue;
    }
    if (ch === "/" && content[i + 1] === "/") {
      const nl = content.indexOf("\n", i);
      i = nl === -1 ? content.length : nl + 1;
      continue;
    }
    if (ch === "/" && content[i + 1] === "*") {
      const end = content.indexOf("*/", i + 2);
      i = end === -1 ? content.length : end + 2;
      continue;
    }
    if (ch === "{") {
      depth += 1;
    } else if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
    i += 1;
  }
  return -1;
}

/**
 * On-disk path of the domain's command↔flag matrix module.
 * Mirrors `commandFlagMatrixRelPath` in `create-command.ts`.
 */
function matrixRelPath(domain: string): string | undefined {
  switch (domain) {
    case "cli":
      return "src/cli/constants/shared/command-flag-matrix.ts";
    case "ai":
      return "src/ai/constants/shared/command-flag-matrix.ts";
    default:
      return undefined;
  }
}

/**
 * Registers a newly scaffolded flag in every command row of the target
 * domain's `command-flag-matrix.ts` (domain.md §3.2): each row's
 * `flags: { … }` object gets a `<name>: { description: "<TODO>" }`
 * entry, unless that flag key is already present in the row.
 *
 * Text-based insertion (same policy as `create-command`'s
 * `updateMatrixRecord`): the matrix module is source data, not runtime
 * state, so it is edited in place with brace matching rather than
 * imported. Returns the relative path when the file changed, `undefined`
 * otherwise (missing file / flag already listed in every row).
 */
function updateMatrixFlag(
  root: string,
  flagName: string,
  domain: string,
): string | undefined {
  const rel = matrixRelPath(domain);
  if (rel === undefined) return undefined;
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }

  const key = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(flagName)
    ? flagName
    : JSON.stringify(flagName);
  const keyRe = new RegExp(
    `^[ \\t]*["']?${flagName.replace(/[-]/g, "\\-")}["']?:\\s*\\{`,
    "m",
  );

  const insertions: Array<{ index: number; text: string }> = [];
  const flagsRe = /^([ \t]*)flags: \{\s*$/gm;
  let match: RegExpExecArray | null;
  while ((match = flagsRe.exec(content)) !== null) {
    const openIdx = content.indexOf("{", match.index);
    const closeIdx = findObjectClose(content, openIdx);
    if (closeIdx === -1) continue;
    const block = content.slice(openIdx, closeIdx + 1);
    if (keyRe.test(block)) continue;

    // Indent for the new entry = indent of the last entry line in the
    // block, falling back to the `flags:` indent + 2 spaces when empty.
    let entryIndent = `${match[1] ?? ""}  `;
    const blockLines = block.split("\n");
    for (let i = blockLines.length - 1; i >= 0; i--) {
      const line = blockLines[i] ?? "";
      const trimmed = line.trim();
      if (trimmed.length === 0 || trimmed === "}" || trimmed === "},") continue;
      const indentMatch = line.match(/^(\s*)/);
      if (indentMatch !== null) {
        entryIndent = indentMatch[1] ?? entryIndent;
        break;
      }
    }

    const lineStart = content.lastIndexOf("\n", closeIdx) + 1;
    const entry =
      `${entryIndent}${key}: {\n` +
      `${entryIndent}  description: "<TODO>",\n` +
      `${entryIndent}},\n`;
    insertions.push({ index: lineStart, text: entry });
  }

  if (insertions.length === 0) return undefined;

  // Apply from the bottom up so earlier offsets stay valid.
  insertions.sort((a, b) => b.index - a.index);
  for (const ins of insertions) {
    content = content.slice(0, ins.index) + ins.text + content.slice(ins.index);
  }
  fs.writeFileSync(abs, content, "utf8");
  return rel;
}

/**
 * Reads the on-disk source of `src/constants/shared/flags.ts` and reports
 * whether `flagName` already appears in `IMPLEMENTED_FLAGS` (or a legacy
 * `COMING_FLAGS` block, should one exist). Used for the idempotency check
 * (flag.md §2 #2) because the compile-time imported arrays do not reflect
 * edits made by a previous `create-flag` run without a rebuild.
 */
/**
 * Resolves the on-disk flags registry path for a domain.
 *
 * The `cli` domain keeps its registry at `src/cli/constants/shared/flags.ts`
 * (with `IMPLEMENTED_FLAGS`). The `ai` domain keeps its
 * registry at `src/ai/constants/shared/flags.ts` (with `AI_IMPLEMENTED_FLAGS`
 * — the same array shape as `IMPLEMENTED_FLAGS`, so the insertion logic is
 * identical; only the array name differs).
 *
 * Returns `undefined` for a domain with no registry file yet — the
 * scaffolded placeholder modules are still created; only the registry
 * update is skipped.
 */
function flagsRegistryRelPath(domain: string): string | undefined {
  switch (domain) {
    case "cli":
      return "src/cli/constants/shared/flags.ts";
    case "ai":
      return "src/ai/constants/shared/flags.ts";
    default:
      return undefined;
  }
}

/**
 * The array literal name to look for inside the domain's flags registry
 * file. `cli` uses `IMPLEMENTED_FLAGS`; `ai` uses `AI_IMPLEMENTED_FLAGS`.
 */
function flagsArrayName(domain: string): string {
  switch (domain) {
    case "cli":
      return "IMPLEMENTED_FLAGS";
    case "ai":
      return "AI_IMPLEMENTED_FLAGS";
    default:
      return "IMPLEMENTED_FLAGS";
  }
}

function isFlagRegisteredOnDisk(
  root: string,
  flagName: string,
  domain: string,
): boolean {
  const rel = flagsRegistryRelPath(domain);
  if (rel === undefined) return false;
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return false;
  }
  // Check the implemented-flags array — look for the quoted entry on its
  // own line (test the whole line: `  "<name>",` or `"<name>"`).
  // `cli` declares `= [` (const); `ai` declares `: readonly …[] = [` (typed).
  const arrayName = flagsArrayName(domain);
  let implStart = content.indexOf(`export const ${arrayName} = [`);
  if (implStart === -1) implStart = content.indexOf(`export const ${arrayName}:`);
  if (implStart !== -1) {
    const implEnd = findArrayClose(content, implStart);
    if (implEnd !== -1) {
      const implBlock = content.slice(implStart, implEnd);
      const entry = JSON.stringify(flagName);
      for (const line of implBlock.split("\n")) {
        if (line.trim() === `${entry},` || line.trim() === entry) return true;
      }
    }
  }
  // Check COMING_FLAGS block (each entry: { flag: "<name>", ... }) —
  // only present in the `cli` registry.
  if (domain === "cli") {
    const comingStart = content.indexOf("export const COMING_FLAGS");
    if (comingStart !== -1) {
      const comingEnd = content.indexOf("];", comingStart);
      if (comingEnd !== -1) {
        const comingBlock = content.slice(comingStart, comingEnd);
        if (comingBlock.includes(`flag: ${JSON.stringify(flagName)}`)) return true;
      }
    }
  }
  return false;
}

/**
 * Finds the index of the `]` character that closes the array literal
 * starting at `arrStart` in `content`. Handles both
 * `] as const;` (used by the `cli` registry) and plain `];` (used by the
 * `ai` registry, whose arrays have explicit type annotations).
 */
function findArrayClose(content: string, arrStart: number): number {
  // Find the first `\n]` (possibly followed by ` as const;`) at or after
  // `arrStart`. Use a slice so the regex is not anchored at string start.
  const rest = content.slice(arrStart);
  const m = rest.match(/\n\](?: as const;)?/);
  if (m === null || m === undefined || m.index === undefined) return -1;
  return arrStart + m.index + 1; // +1 → points at `]`
}

/**
 * Inserts `flagName` into the domain's flags registry file if not already
 * registered (flag.md §3.2). The array name depends on the domain:
 * `IMPLEMENTED_FLAGS` for `cli` (declared with `as const`),
 * `AI_IMPLEMENTED_FLAGS` for `ai` (declared with an explicit type annotation,
 * no `as const` — plain `];` closing).
 */
function updateFlagsTs(
  root: string,
  flagName: string,
  domain: string,
): string | undefined {
  const rel = flagsRegistryRelPath(domain);
  if (rel === undefined) return undefined;
  const abs = path.join(root, rel);
  let content: string;
  try {
    content = fs.readFileSync(abs, "utf8");
  } catch {
    return undefined;
  }
  const arrayName = flagsArrayName(domain);
  // Find the array start. `cli` uses `= [` (const assertion);
  // `ai` uses `: readonly FlagBaseName[] = [` (typed).
  let arrStart = content.indexOf(`export const ${arrayName} = [`);
  if (arrStart === -1) {
    arrStart = content.indexOf(`export const ${arrayName}:`);
  }
  if (arrStart === -1) throw new Error(`${arrayName} array not found`);
  const implEnd = findArrayClose(content, arrStart);
  if (implEnd === -1) throw new Error(`${arrayName} closing not found`);
  const implBlock = content.slice(arrStart, implEnd);
  const entry = JSON.stringify(flagName);
  const alreadyRegistered = implBlock
    .split("\n")
    .some((line) => line.trim() === `${entry},` || line.trim() === entry);
  if (alreadyRegistered) {
    return undefined; // already registered — no change
  }
  // Insert just before the closing bracket, matching the indent of the
  // last non-empty element line.
  const lines = implBlock.split("\n");
  let indent = "  ";
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i] ?? "";
    if (line.trim().length === 0) continue;
    const match = line.match(/^(\s*)/);
    indent = match?.[1] ?? "  ";
    break;
  }
  const updated =
    content.slice(0, implEnd) +
    `${indent}${JSON.stringify(flagName)},\n` +
    content.slice(implEnd);
  fs.writeFileSync(abs, updated, "utf8");
  return rel;
}

// ---------------------------------------------------------------------------
// Parser
// ---------------------------------------------------------------------------

/**
 * Parses `zhi-cli create-flag [flags]` via the shared `resolverFlags`
 * data-driven parser (Fix #39; `--name` is a value flag per `name.md`).
 *
 * The old positional-arg form (`zhi create-flag <name>`) is no longer
 * accepted — bare positionals land in `unknown[]` → USAGE (2).
 * `--name <n>` is required; missing → USAGE at the handler level.
 */
export function parseCreateFlagArgs(argv: readonly string[]): CreateFlagFlags {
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
  lines.push(`zhi-cli create-flag "${name}": done.`);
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
        `\n  Usage: zhi-cli create-flag --name <n> --domain <d> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  // --name required (name.md §2 #3, #5: value-taking, no default → USAGE)
  const name = flags.name;
  if (name === undefined) {
    console.error(
      `[zhi create-flag] Missing required flag: --name <n>\n` +
        `  Usage: zhi-cli create-flag --name <n> --domain <d> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (!NAME_RE.test(name)) {
    console.error(
      `[zhi create-flag] Invalid --name "${name}" — ` +
        `must match ${NAME_RE.source} (kebab-case, 1–64 chars, starts with a letter)`,
    );
    return ExitCode.USAGE;
  }

  // --domain required (domain.md §2 #2, #3: value-taking, no default → USAGE)
  const domain = flags.domain;
  if (domain === undefined) {
    console.error(
      `[zhi create-flag] Missing required flag: --domain <d>\n` +
        `  Usage: zhi-cli create-flag --name <n> --domain <d> [--print] [--json] [--save]\n` +
        `  Valid domains: ${DOMAINS.join(", ")}`,
    );
    return ExitCode.USAGE;
  }

  // --domain: membership against DOMAINS (domain.md §2 #8).
  if (!(DOMAINS as readonly string[]).includes(domain)) {
    console.error(
      `[zhi create-flag] Invalid --domain "${domain}" — ` +
        `must be one of: ${DOMAINS.join(", ")}`,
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
  // the same command exits 0 without touching anything.
  const registered =
    (domain === "cli" &&
      (IMPLEMENTED_FLAGS as readonly string[]).includes(name)) ||
    isFlagRegisteredOnDisk(root, name, domain);
  if (registered) {
    const arr = flagsArrayName(domain);
    console.log(
      `flag "${name}" is already registered in ${arr} — nothing to do`,
    );
    return ExitCode.OK;
  }

  const created: string[] = [];
  const skipped: string[] = [];
  const updated: string[] = [];
  let error: string | undefined;

  // 1. Three flag placeholders + proposal doc. An existing placeholder
  //    file is SKIPPED (same policy as create-command & health --fix).
  // Registry update targets the scaffolded domain's own
  // `src/{domain}/constants/shared/flags.ts` (`IMPLEMENTED_FLAGS` for
  // `cli`, `AI_IMPLEMENTED_FLAGS` for `ai`).
  const files: Array<[string, string]> = [
    [`src/${domain}/functions/flags/${name}.ts`,  flagFnPlaceholder(name, domain)],
    [`src/${domain}/constants/flags/${name}.ts`,   flagPlaceholder(name, "constants", domain)],
    [`src/${domain}/types/flags/${name}.ts`,       flagPlaceholder(name, "types", domain)],
    [`docs/id/${domain}/proposals/flags/${name}.md`, flagDocPlaceholder(name)],
  ];
  for (const [rel, content] of files) {
    const result = writeFile(root, rel, content);
    if (result.status === "error") {
      if (error === undefined) error = result.detail;
      break;
    }
    if (result.status === "created") created.push(rel);
    if (result.status === "skip")   skipped.push(rel);
  }

  // 2. Update the target domain's flags registry. For a non-`cli` domain
  //    also register in `src/cli/constants/shared/flags.ts`: both CLIs
  //    parse args via the shared `resolverFlags()` driven by the cli
  //    `IMPLEMENTED_FLAGS`/`VALUE_FLAGS`, and the domain registry
  //    (`AI_IMPLEMENTED_FLAGS: readonly ImplementedFlag[]`) is typed as
  //    the cli union — an entry only in the domain file would fail
  //    typecheck and be rejected as `unknown` by `zhi-ai`.
  if (error === undefined) {
    const rel = updateFlagsTs(root, name, domain);
    if (rel !== undefined) updated.push(rel);
    if (domain !== "cli") {
      const sharedRel = updateFlagsTs(root, name, "cli");
      if (sharedRel !== undefined) updated.push(sharedRel);
    }
  }

  // 2b. Register the new flag in the target domain's command↔flag matrix
  //     (`src/{domain}/constants/shared/command-flag-matrix.ts`): every
  //     command row gets the flag entry with a `<TODO>` description for
  //     the user to fill in (same placeholder policy as
  //     `create-command`'s `updateMatrixRecord`).
  if (error === undefined) {
    const rel = updateMatrixFlag(root, name, domain);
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
    console.log(`zhi-cli create-flag "${name}": done.`);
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
