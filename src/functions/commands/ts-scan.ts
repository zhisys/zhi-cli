/**
 * File scanner for `zhi ts-scan` — see docs/id/proposals/commands/ts/scan.md.
 *
 * Iterative DFS (no recursion), prunes ignored directories, matches
 * extensions case-insensitively, returns alphabetically-sorted relative
 * paths.
 *
 * `--symbols` mode (§4.2) additionally reads file contents and extracts
 * top-level function / type / constant declarations via regex (v1, not
 * AST — §7); `extractSymbols()` below implements that.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER, SCAN_IGNORED_DIR_NAMES } from "../../constants/commands/ts-scan.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import type {
  ScanOptions,
  ScanResult,
  ScannedConstant,
  ScannedFileSymbols,
  ScannedFunction,
  ScannedType,
  ScanFileJsonOutput,
} from "../../types/commands/ts-scan.js";

/**
 * Scans the scan base (`options.folder`, or CWD) and returns a sorted
 * array of relative file paths matching the requested extensions.
 *
 * With `options.folder` (docs/id/proposals/flags/folder.md): the scan is limited
 * to the subtree rooted at that folder, but every returned path is
 * re-based onto the **project root** (e.g. `src/functions/scan.ts`
 * instead of `scan.ts`). The folder itself is resolved relative to
 * CWD.
 *
 * @throws Error with a recognisable message if the folder does not
 *         exist or is not a directory — callers map this to
 *         ExitCode.ENV_GUARD.
 * @throws Error `no project root found; --folder requires a project
 *         root` when `options.folder` is set but the project root cannot
 *         be determined from CWD.
 */
export async function scanFiles(options: ScanOptions): Promise<ScanResult> {
  // --- Resolve the scan root ---
  const folder = options.folder;
  const root = path.resolve(folder ?? process.cwd());

  let rootStat: fs.Stats;
  try {
    rootStat = fs.statSync(root);
  } catch {
    // folder-specific error messages (docs/id/proposals/flags/folder.md §5.2):
    if (folder !== undefined) {
      const projectRoot = findProjectRoot(process.cwd());
      if (projectRoot === undefined) {
        throw new Error(
          "ts-scan: no project root found; --folder requires a project root",
        );
      }
      const relFolder = path.relative(projectRoot, root);
      throw new Error(
        `ts-scan: folder does not exist or is not a directory: ${
          relFolder === "" ? "." : relFolder
        }`,
      );
    }
    throw new Error(
      `ts-scan: scan base does not exist or is not accessible: ${root}`,
    );
  }
  if (!rootStat.isDirectory()) {
    if (folder !== undefined) {
      throw new Error(
        `ts-scan: folder is not a directory: ${root}`,
      );
    }
    throw new Error(`ts-scan: scan base is not a directory: ${root}`);
  }

  // Compute the path prefix used to re-base results onto the project root
  // when --folder is active (docs/id/proposals/flags/folder.md §5.3).
  // For --root / CWD, `folder === undefined` → prefix stays undefined →
  // legacy behaviour (results relative to the scan root, no prefix).
  let folderPrefix: string | undefined;
  if (folder !== undefined) {
    const projectRoot = findProjectRoot(process.cwd());
    if (projectRoot === undefined) {
      throw new Error(
        "ts-scan: no project root found; --folder requires a project root",
      );
    }
    // Normalize backslashes (Windows) → forward slashes so the prefix
    // composes correctly with the posix-join path segments produced by
    // the DFS walk below (docs/id/proposals/commands/ts/scan.md §4 rule 2).
    folderPrefix = path.relative(projectRoot, root).split(path.sep).join("/"); // e.g. "src" or "src/functions"
    // A result path "." (i.e. the folder itself, which is a directory and
    // therefore never pushed onto the stack) is not reachable in practice;
    // guard defensively.
    if (folderPrefix === "") {
      // folder resolves to the project root itself — no prefix needed.
      folderPrefix = undefined;
    }
  }

  const extSet = new Set(options.ext.map((e) => e.toLowerCase()));

  const results: string[] = [];
  // Iterative DFS — avoids stack overflow on deeply nested trees.
  const stack: string[] = ["."];

  while (stack.length > 0) {
    const current = stack.pop();
    if (current === undefined) continue;

    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(path.join(root, current), { withFileTypes: true });
    } catch {
      // Unreadable directory — skip silently, keep scanning the rest.
      continue;
    }

    for (const entry of entries) {
      if (entry.isDirectory()) {
        // Prune ignored directories by name (at any depth).
        if (SCAN_IGNORED_DIR_NAMES.has(entry.name.toLowerCase())) continue;
        const childPath =
          current === "." ? entry.name : path.posix.join(current, entry.name);
        stack.push(childPath);
      } else if (entry.isFile()) {
        const lowerName = entry.name.toLowerCase();
        const dotIndex = lowerName.lastIndexOf(".");
        if (dotIndex === -1) continue; // no extension
        const fileExt = lowerName.slice(dotIndex + 1);
        if (!extSet.has(fileExt)) continue;
        const relativePath =
          current === "." ? entry.name : path.posix.join(current, entry.name);
        // Re-base onto the project root when --folder is active:
        // "scan.ts" → "src/functions/scan.ts" (folderPrefix = "src/functions").
        results.push(
          folderPrefix !== undefined
            ? path.posix.join(folderPrefix, relativePath)
            : relativePath,
        );
      }
      // Symlinks: entry.isSymbolicLink() is true but isDirectory()/isFile()
      // may still resolve; per proposal §4 rule 5, we only follow symlinks
      // that point to regular files (isFile() follows the link), and skip
      // directory symlinks (isDirectory() on a link-to-dir is true but we
      // deliberately do NOT push it back onto the stack).
    }
  }

  results.sort(); // locale-independent byte-order sort (deterministic, see §4 rule 1)

  if (options.limit !== undefined) {
    return results.slice(0, options.limit);
  }
  return results;
}

// ---------------------------------------------------------------------------
// Symbol mode (`--symbols`, §4.2) — regex-based extraction, v1 (not AST)
// ---------------------------------------------------------------------------

/** Max length of `inferredType` annotation text worth keeping (§4.2). */
const MAX_INFERRED_TYPE_LEN = 40;

/**
 * Walks from `startLine` (1-based) counting braces; returns the line of
 * the closing `}` that ends this symbol's own block. Best-effort, same
 * approach as `findFunctionEnd()` in `audit-rules.ts` (§4.2 Aturan v1):
 * string-literal braces are not fully tracked.
 */
function findBlockEnd(lines: string[], startLine: number): number {
  let depth = 0;
  let started = false;
  // startLine is 1-based; lines is 0-based → use startLine - 1 as index.
  for (let i = startLine - 1; i < lines.length; i++) {
    let text = lines[i] ?? "";
    // Strip string literals (single, double, template) and line
    // comments so braces inside them don't affect the walk — same
    // approach as `findFunctionEnd()` in `audit-rules.ts`.
    const stripped: string[] = [];
    let inStr: string | null = null;
    for (let j = 0; j < text.length; j++) {
      const c = text.charAt(j);
      if (inStr !== null) {
        if (c === inStr && text.charAt(j - 1) !== "\\") inStr = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        inStr = c;
      } else if (c === "/" && text.charAt(j + 1) === "/") {
        stripped.push(text.slice(0, j));
        break;
      } else {
        stripped.push(c);
      }
    }
    for (const c of stripped.join("")) {
      if (c === "{") {
        depth += 1;
        started = true;
      } else if (c === "}") {
        depth -= 1;
        if (started && depth === 0) return i + 1;
      }
    }
  }
  return lines.length;
}

/**
 * Walks from `startLine` (1-based) to the end of the top-level
 * expression containing the declaration (for statement-form symbols
 * like arrow constants, type aliases, or unannotated constants whose
 * `endLine` may differ from the brace-walk result). Best-effort:
 * counts `;` at depth 0 outside of braces/brackets/parens; single-line
 * declarations always return `startLine` (see §4.2: "Untuk declaration
 * satu baris, `endLine === startLine`").
 */
function findExpressionEnd(lines: string[], startLine: number): number {
  let depth = 0; // braces
  let brackets = 0;
  let parens = 0;
  // startLine is 1-based; lines is 0-based → use startLine - 1 as index.
  for (let i = startLine - 1; i < lines.length; i++) {
    const text = (lines[i] ?? "").replace(/\/\/.*$/, "");
    let inString: string | null = null;
    for (let j = 0; j < text.length; j++) {
      const c = text.charAt(j);
      if (inString !== null) {
        if (c === inString && text.charAt(j - 1) !== "\\") inString = null;
        continue;
      }
      if (c === '"' || c === "'" || c === "`") {
        inString = c;
      } else if (c === "{") {
        depth += 1;
      } else if (c === "}") {
        depth -= 1;
      } else if (c === "[" || c === "(") {
        brackets += 1;
      } else if (c === "]" || c === ")") {
        brackets -= 1;
      } else if (c === ";" && depth === 0 && brackets === 0 && parens === 0) {
        return i + 1;
      }
    }
  }
  // Fall back to brace-walk result for unclosed blocks.
  return findBlockEnd(lines, startLine);
}

/**
 * Extracts top-level (column-0) function / type / constant declarations
 * from a single source file (see §4.2 "Aturan v1"). Nested declarations
 * in function bodies are not captured — consistent with
 * `extractFunctions()` in `audit-rules.ts` (Fix #5), but *broader*:
 * arrow constants are also recognised and land in `functions[]` with
 * `isArrow: true`.
 *
 * `relPath` is stored on the returned object's `path` field.
 * Returns `null` when the file has no detectable symbols (§4.2: such
 * files are omitted from `files[]`).
 */
export function extractSymbols(
  content: string,
  relPath: string,
): ScannedFileSymbols | null {
  const lines = content.split("\n");
  const functions: ScannedFunction[] = [];
  const types: ScannedType[] = [];
  const constants: ScannedConstant[] = [];

  // Names already captured as arrow constants, so the plain-const pass
  // below can skip them (avoids double-counting in `functions[]` +
  // `constants[]`).
  const arrowNames = new Set<string>();

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx] ?? "";
    const startLine = idx + 1; // 1-based
    const isExported = line.startsWith("export");

    // --- Function declarations: `function nama(` /
    //     `export async function nama(` (§4.2 rule a) ---
    const fnMatch =
      /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/.exec(line);
    if (fnMatch !== null) {
      const endLine = findBlockEnd(lines, startLine);
      functions.push({
        name: fnMatch[1] as string,
        startLine,
        endLine,
        ...(isExported ? { exported: true as const } : {}),
        ...(/\basync\s/.test(line) ? { isAsync: true as const } : {}),
      });
      continue;
    }

    // --- Arrow-function constants: `const f = (…) => …` /
    //     `const f = async (…) => …` (§4.2 rule b, top-level, column-0).
    //     The annotation group is deliberately omitted: `async` before
    //     `(…)` would otherwise be swallowed as a type annotation.
    const arrowMatch =
      /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?\(.*\)\s*=>/.exec(
        line,
      );
    if (arrowMatch !== null) {
      const name = arrowMatch[1] as string;
      arrowNames.add(name);
      const endLine = findExpressionEnd(lines, startLine);
      functions.push({
        name,
        startLine,
        endLine,
        isArrow: true,
        ...(isExported ? { exported: true as const } : {}),
        ...(/\basync\b/.test(line) ? { isAsync: true as const } : {}),
      });
      continue;
    }

    // --- Type aliases & interfaces: `type X = …` /
    //     `interface X { … }` (§4.2 rules c & d) ---
    const typeMatch =
      /^(?:export\s+)?(?:type|interface)\s+([A-Za-z_$][\w$]*)/.exec(line);
    if (typeMatch !== null) {
      const name = typeMatch[1] as string;
      const kind: "type" | "interface" =
        /^(?:export\s+)?interface\s/.test(line) ? "interface" : "type";
      const endLine =
        kind === "interface"
          ? findBlockEnd(lines, startLine)
          : findExpressionEnd(lines, startLine);
      types.push({
        name,
        kind,
        startLine,
        endLine,
        ...(isExported ? { exported: true as const } : {}),
      });
      continue;
    }

    // --- Plain constants: `const NAMA[: annotation] = value`
    //     (value is NOT an arrow function — those are captured above).
    //     Annotation character class includes word chars, generics
    //     (<>, [], ()), union/intersection (&|), commas (for
    //     Map<string, number>), dots (for Map<string> namespace),
    //     spaces (between words), and quotes (for string literals).
    //     The trailing `*?` is lazy so the match stops at the first
    //     unambiguous `=` sign rather than running past it.
    const constMatch =
      /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*(?::\s*([A-Za-z_$][\w$<>.&()\[\],:"' ]*?))?\s*=/
        .exec(line);
    if (constMatch !== null) {
      const name = constMatch[1] as string;
      if (arrowNames.has(name)) continue; // already in functions[]
      const annotation = constMatch[2] ?? undefined;
      const endLine = findExpressionEnd(lines, startLine);
      const c: ScannedConstant = {
        name,
        startLine,
        endLine,
        ...(isExported ? { exported: true as const } : {}),
        ...(
          annotation !== undefined &&
          annotation.trim().length <= MAX_INFERRED_TYPE_LEN
            ? { inferredType: annotation.trim() }
            : {}
        ),
      };
      constants.push(c);
      continue;
    }
  }

  const hasSymbols =
    functions.length > 0 || types.length > 0 || constants.length > 0;
  if (!hasSymbols) {
    return null; // §4.2: files with 0 symbols are omitted from `files[]`
  }
  const result: ScannedFileSymbols = {
    path: relPath,
    ...(functions.length > 0 ? { functions } : {}),
    ...(types.length > 0 ? { types } : {}),
    ...(constants.length > 0 ? { constants } : {}),
  };
  return result;
}



// ==========================================================================

/**
 * Handler for `zhi ts-scan` — see docs/id/proposals/commands/ts/scan.md.
 * `--folder` — see docs/id/proposals/flags/folder.md.
 * `--root` & `--paths` were removed 2026-12-22 (Fix #23, non-standard
 * flags): both now land in `unknown` → USAGE (2). Detail symbol mode is
 * always the output mode.
 */


/**
 * Parsed arguments specific to `zhi ts-scan`.
 * `--ext` was removed on 2026-12-22 (extension set `{ts,tsx,mts}` is
 * hardcoded in `DEFAULT_SCAN_EXTS`, docs/id/proposals/commands/ts/scan.md §2
 * decision #2–3); any `--ext` occurrence is an unknown flag → USAGE.
 * `--root` & `--paths` were removed 2026-12-22 (Fix #23) — legacy
 * flags, now both land in `unknown` → USAGE (2).
 * `--folder` is value-taking with a default (`src`) — see
 * docs/id/proposals/flags/folder.md §5.1.
 */
export interface ScanFileFlags {
  folder: string | undefined; // undefined = flag not given at all
  /** Single-file scan target (docs/id/proposals/flags/file.md). Mutually exclusive with `folder`. */
  file: string | undefined;
  limit: number | undefined;
  print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  json: boolean;
  save: boolean;
  unknown: string[];
}

export function parseScanFileArgs(argv: readonly string[]): ScanFileFlags {
  const flags: ScanFileFlags = {
    folder: undefined,
    file: undefined,
    limit: undefined,
    print: false,
    json: false,
    save: false,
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
      case "--json":
        flags.json = true;
        i += 1;
        break;
      case "--save":
        flags.save = true;
        i += 1;
        break;
      case "--symbols": {
        // --symbols was removed in 2026-12-22 (detail symbol is now default).
        // Treat as unknown → USAGE (2).
        flags.unknown.push("--symbols");
        i += 1;
        break;
      }
      case "--folder": {
        // --folder is value-taking with a default (docs/id/proposals/flags/folder.md §5.1):
        //   --folder          → DEFAULT_SCAN_FOLDER ("src")
        //   --folder <path>   → <path>
        //   --folder ""       → USAGE: explicit empty value is not valid
        //   (flag not present) → folder stays undefined, legacy behaviour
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
      case "--file": {
        // --file <path>: single-file scan target (docs/id/proposals/flags/file.md).
        //   --file <path>  → <path> (must exist as a file; validated in handler)
        //   --file ""      → USAGE: explicit empty value is not valid
        //   --file (no value) → USAGE: missing value
        const next = i + 1 < argv.length ? (argv[i + 1] as string) : undefined;
        if (next === undefined || next.startsWith("-")) {
          flags.unknown.push("--file");
          i += 1;
        } else if (next === "") {
          flags.unknown.push("--file");
          flags.unknown.push(next);
          i += 2;
        } else {
          flags.file = next;
          i += 2;
        }
        break;
      }
      case "--ext": {
        // --ext was removed on 2026-12-22 (extension set {ts,tsx,mts} is
        // hardcoded in DEFAULT_SCAN_EXTS, docs/id/proposals/commands/ts/scan.md §2).
        // Consume its value (if any) and flag both as unknown → USAGE (2).
        i += 1;
        const value = i < argv.length ? (argv[i] as string) : undefined;
        if (value !== undefined && !value.startsWith("-")) {
          i += 1;
        }
        flags.unknown.push("--ext");
        if (value !== undefined && !value.startsWith("-")) {
          flags.unknown.push(value);
        }
        break;
      }
      case "--limit": {
        i += 1;
        const value = i < argv.length ? (argv[i] as string) : undefined;
        i += 1;
        const parsed = value === undefined ? Number.NaN : Number(value);
        if (Number.isNaN(parsed) || !Number.isInteger(parsed) || parsed < 1) {
          flags.unknown.push("--limit");
          if (value !== undefined) flags.unknown.push(value);
        } else {
          flags.limit = parsed;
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

// ---------------------------------------------------------------------------
// Text-mode helpers for `--symbols` (§4.2 format)
// ---------------------------------------------------------------------------

/** Column width used to right-align symbol names in text mode. */
const TEXT_NAME_WIDTH = 32;

function padName(name: string): string {
  return name.padEnd(TEXT_NAME_WIDTH);
}

function fnMarks(fn: ScannedFunction): string {
  let s = "";
  if (fn.exported !== undefined) s += "*";
  if (fn.isAsync !== undefined) s += "~";
  if (fn.isArrow !== undefined) s += "=>";
  return s + "  ";
}

function tyMarks(ty: ScannedType): string {
  let s = "";
  if (ty.exported !== undefined) s += "*";
  return s + "  ";
}

function ctMarks(ct: ScannedConstant): string {
  let s = "";
  if (ct.exported !== undefined) s += "*";
  return s + "  ";
}

/** P1 — LLM-focused text rendering of one scanned file block. */
function formatScannedFileLines(entry: ScannedFileSymbols): string[] {
  const lines: string[] = [entry.path];
  for (const fn of entry.functions ?? []) {
    lines.push(`  [fn]  ${fnMarks(fn)}${padName(fn.name)}[${fn.startLine}-${fn.endLine}]`);
  }
  for (const ty of entry.types ?? []) {
    lines.push(`  [ty]  ${tyMarks(ty)}${padName(ty.name)}[${ty.startLine}-${ty.endLine}]`);
  }
  for (const ct of entry.constants ?? []) {
    lines.push(`  [ct]  ${ctMarks(ct)}${padName(ct.name)}[${ct.startLine}-${ct.endLine}]`);
  }
  return lines;
}

/** P1 — LLM-focused text rendering of all scanned files (`--print` stdout & `--save` .txt). */
function formatScanText(files: readonly ScannedFileSymbols[]): string {
  const lines: string[] = [];
  for (const entry of files) {
    lines.push(...formatScannedFileLines(entry));
  }
  return lines.join("\n") + "\n";
}

/**
 * `.output/` file name for `--save`: `--json` → `.json`, otherwise `.txt`
 * (Fix #35: the format flag decides the extension).
 */
function withFormatExt(name: string, json: boolean): string {
  return name.replace(/\.txt$/, json ? ".json" : ".txt");
}

/**
 * Maps an error thrown by `scanFiles()` to the right exit code
 * (docs/id/proposals/flags/folder.md §5.2, §4 rules 6–7):
 * - no-project-root errors        → USAGE (2)
 * - folder does-not-exist / not-a-directory → ENV_GUARD (3)
 * - anything else                → FAIL (1)
 */
function mapScanError(message: string): ExitCode {
  if (/no project root found/.test(message)) {
    return ExitCode.USAGE;
  }
  if (/not a directory|does not exist/.test(message)) {
    return ExitCode.ENV_GUARD;
  }
  return ExitCode.FAIL;
}

/**
 * Builds the `.output/` file name for `--save` on `zhi ts-scan`
 * (docs/id/proposals/flags/save.md §4a):
 *   no `--folder`               → `ts-scan.txt`
 *   `--folder src/functions`   → `ts-scan_src_functions.txt`
 * Slash separators (`/` and `\`) become underscores.
 * (Update 2026-12-22: base name `scan-file` → `ts-scan`, mengikuti
 * rename command Fix #18 — nama file kini memakai nama command-nya,
 * bukan nama modul lama `scan-file.ts`.)
 */
function scanSaveName(folder: string | undefined): string {
  if (folder === undefined) return "ts-scan.txt";
  const suffix = folder.split(/[\\/]/).join("_");
  return `ts-scan_${suffix}.txt`;
}

/**
 * `--save` file name when `--file <path>` is active
 * (docs/id/proposals/flags/file.md §9): suffix from the file's basename.
 *   `--file src/functions/commands/ts-scan.ts` → `ts-scan_ts-scan.txt`
 */
function scanFileSaveName(file: string): string {
  const base = file.split(/[\\/]/).pop() ?? file;
  const stem = base.replace(/\.[^.]+$/, "");
  return `ts-scan_${stem}.txt`;
}

export async function handleScanFile(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseScanFileArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ts-scan] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi ts-scan [--folder <dir>] [--file <path>] [--limit <n>] [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  // Mutual exclusion (docs/id/proposals/flags/file.md §2 #2):
  // --file and --folder cannot be given together.
  if (flags.file !== undefined && flags.folder !== undefined) {
    console.error(
      "[zhi ts-scan] --file and --folder are mutually exclusive.\n" +
        "  Use one or the other.",
    );
    return ExitCode.USAGE;
  }

  const ext = [...DEFAULT_SCAN_EXTS];

  let result: readonly string[];
  let preLimitTotal: number;
  let envelopeRoot: string;

  if (flags.file !== undefined) {
    // --file path (docs/id/proposals/flags/file.md §5.3): single-file scan.
    const projectRootFound = findProjectRoot(process.cwd());
    if (projectRootFound === undefined) {
      console.error("[zhi ts-scan] no project root found; --file requires a project root.");
      return ExitCode.ENV_GUARD;
    }
    const absFile = path.resolve(projectRootFound, flags.file);
    let fileStat: import("node:fs").Stats;
    try {
      fileStat = fs.statSync(absFile);
    } catch {
      console.error(`[zhi ts-scan] file does not exist: ${flags.file}`);
      return ExitCode.ENV_GUARD;
    }
    if (!fileStat.isFile()) {
      console.error(`[zhi ts-scan] ${flags.file} is not a file`);
      return ExitCode.ENV_GUARD;
    }
    const relFile = path.relative(projectRootFound, absFile).split(path.sep).join("/");
    if (relFile.startsWith("..")) {
      console.error(`[zhi ts-scan] file is outside project root: ${flags.file}`);
      return ExitCode.ENV_GUARD;
    }

    let content: string;
    try {
      content = fs.readFileSync(absFile, "utf8");
    } catch {
      console.error(`[zhi ts-scan] could not read file: ${flags.file}`);
      return ExitCode.ENV_GUARD;
    }
    const symbols = extractSymbols(content, relFile);
    result = [relFile];
    preLimitTotal = 1;
    envelopeRoot = relFile;

    // Direct single-file path — bypass the generic scan loop below.
    const truncated = flags.limit !== undefined && preLimitTotal > flags.limit;
    const files: ScannedFileSymbols[] = symbols !== null ? [symbols] : [];
    const output: ScanFileJsonOutput = {
      root: envelopeRoot,
      ext: ext as readonly string[],
      total: preLimitTotal,
      truncated,
      files,
    };

    // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
    // Combined `--print --json` → JSON wins (explicit format flag).
    if (flags.json) {
      console.log(JSON.stringify(output));
    } else if (flags.print) {
      if (files.length > 0) {
        process.stdout.write(formatScanText(files));
      } else {
        console.error(`[zhi ts-scan] (no symbols in ${flags.file})`);
      }
    } else {
      if (files.length > 0) {
        console.log(formatScannedFileLines(files[0] as ScannedFileSymbols).join("\n"));
      } else {
        console.error(`[zhi ts-scan] (no symbols in ${flags.file})`);
      }
    }

    if (flags.save) {
      let saved: string | undefined;
      try {
        const saveName = withFormatExt(scanFileSaveName(flags.file), flags.json);
        saved = flags.json
          ? saveJsonFile(saveName, output)
          : saveTextFile(saveName, formatScanText(files));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[zhi ts-scan] could not save to .output/: ${message}`);
        return ExitCode.FAIL;
      }
      if (saved === undefined) {
        console.error("[zhi ts-scan] no project root found; nothing saved to .output/");
        return ExitCode.FAIL;
      }
      console.error(`[zhi ts-scan] saved ${saved} (${files.length} file with symbols)`);
    }

    return ExitCode.OK;
  }

  // --- --folder / default (no --file) path ---
  const options: ScanOptions = { ext };
  if (flags.folder !== undefined) options.folder = flags.folder;
  if (flags.limit !== undefined) options.limit = flags.limit;

  try {
    result = await scanFiles(options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[zhi ts-scan] ${message}`);
    return mapScanError(message);
  }

  preLimitTotal = result.length;
  // The folder (or CWD) the scan actually ran against — used to resolve
  // file paths in symbol mode and to compute the envelope root.
  const scanBase = flags.folder ?? process.cwd();

  // --- Detail symbol mode (default & only mode, §4.2) ---
  {
    // Re-scan without limit to get the true pre-truncation total when
    // --limit was given:
    const allFiles = await scanFiles({
      ext,
      ...(flags.folder !== undefined ? { folder: flags.folder } : {}),
    });
    preLimitTotal = allFiles.length;
    const truncated =
      flags.limit !== undefined && preLimitTotal > flags.limit;

    const files: ScannedFileSymbols[] = [];
    for (const rel of result) {
      // In --folder mode, `rel` is relative to the project root, not to
      // the scan folder — resolve it against project root instead.
      const abs =
        flags.folder !== undefined
          ? path.join(findProjectRoot(process.cwd()) ?? process.cwd(), rel)
          : path.join(path.resolve(scanBase), rel);
      let content: string;
      try {
        content = fs.readFileSync(abs, "utf8");
      } catch {
        continue; // unreadable file — skip silently
      }
      const symbols = extractSymbols(content, rel);
      if (symbols !== null) files.push(symbols);
    }

    // `root` in the envelope: relative to project root when the scan
    // base is inside it (same convention as `path` in ScannedFileSymbols).
    const projectRoot = findProjectRoot(process.cwd());
    const resolvedBase = path.resolve(scanBase);
    let envelopeRoot = resolvedBase;
    if (projectRoot !== undefined && resolvedBase.startsWith(projectRoot + path.sep)) {
      // Normalize backslashes (Windows) → forward slashes so the envelope
      // root matches the forward-slash convention of `files[].path`.
      envelopeRoot = path.relative(projectRoot, resolvedBase).split(path.sep).join("/");
    } else if (projectRoot !== undefined && resolvedBase === projectRoot) {
      envelopeRoot = ".";
    }

    const output: ScanFileJsonOutput = {
      root: envelopeRoot,
      ext: ext as readonly string[],
      total: preLimitTotal,
      truncated,
      files,
    };

    if (result.length === 0 && !flags.save) {
      console.error("[zhi ts-scan] (no files matched)");
      return ExitCode.OK;
    }

    // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
    // Combined `--print --json` → JSON wins (explicit format flag).
    if (flags.json) {
      console.log(JSON.stringify(output));
    } else if (flags.print) {
      process.stdout.write(formatScanText(files));
    } else {
      // Text mode: one block per file
      for (const entry of files) {
        console.log(formatScannedFileLines(entry).join("\n"));
      }
    }

    if (flags.save) {
      let saved: string | undefined;
      try {
        const baseName =
          flags.file !== undefined
            ? scanFileSaveName(flags.file)
            : scanSaveName(flags.folder);
        const saveName = withFormatExt(baseName, flags.json);
        saved = flags.json
          ? saveJsonFile(saveName, output)
          : saveTextFile(saveName, formatScanText(files));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[zhi ts-scan] could not save to .output/: ${message}`);
        return ExitCode.FAIL;
      }
      if (saved === undefined) {
        console.error("[zhi ts-scan] no project root found; nothing saved to .output/");
        return ExitCode.FAIL;
      }
      console.error(
        `[zhi ts-scan] saved ${saved} (${preLimitTotal} files, ${files.length} with symbols)`,
      );
    }

    return ExitCode.OK;
  }
}
