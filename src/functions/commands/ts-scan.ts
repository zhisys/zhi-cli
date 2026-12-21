/**
 * File scanner for `zhi ts-scan` — see docs/id/commands/ts/scan.md.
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
 * Scans `options.root` (default: CWD) and returns a sorted array of
 * relative file paths matching the requested extensions.
 *
 * With `options.folder` (docs/id/flags/folder.md): the scan is limited
 * to the subtree rooted at that folder, but every returned path is
 * re-based onto the **project root** (e.g. `src/functions/scan.ts`
 * instead of `scan.ts`). The folder itself is resolved relative to
 * CWD. Mutually exclusive with `options.root`.
 *
 * @throws Error with a recognisable message if the root/folder does not
 *         exist or is not a directory — callers map this to
 *         ExitCode.ENV_GUARD. Throws `--folder and --root are mutually
 *         exclusive` if both are given — callers map this to USAGE.
 * @throws Error `no project root found; --folder requires a project
 *         root` when `options.folder` is set but the project root cannot
 *         be determined from CWD.
 */
export async function scanFiles(options: ScanOptions): Promise<ScanResult> {
  // --- --folder / --root mutual exclusion (docs/id/flags/folder.md §5.2) ---
  if (options.folder !== undefined && options.root !== undefined) {
    throw new Error(
      "ts-scan: --folder and --root are mutually exclusive",
    );
  }

  // --- Resolve the scan root ---
  const folder = options.folder;
  const root = path.resolve(folder ?? options.root ?? process.cwd());

  let rootStat: fs.Stats;
  try {
    rootStat = fs.statSync(root);
  } catch {
    // folder-specific error messages (docs/id/flags/folder.md §5.2):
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
    throw new Error(`ts-scan: root does not exist or is not accessible: ${root}`);
  }
  if (!rootStat.isDirectory()) {
    if (folder !== undefined) {
      throw new Error(
        `ts-scan: folder is not a directory: ${root}`,
      );
    }
    throw new Error(`ts-scan: root is not a directory: ${root}`);
  }

  // Compute the path prefix used to re-base results onto the project root
  // when --folder is active (docs/id/flags/folder.md §5.3).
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
    // the DFS walk below (docs/id/commands/ts/scan.md §4 rule 2).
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
 * Handler for `zhi ts-scan` — see docs/id/commands/ts/scan.md.
 * `--folder` — see docs/id/flags/folder.md.
 * `--paths` — opt-out to path-list mode (default is detail symbol mode).
 */


/**
 * Parsed arguments specific to `zhi ts-scan`.
 * `--ext` was removed on 2026-12-22 (extension set `{ts,tsx,mts}` is
 * hardcoded in `DEFAULT_SCAN_EXTS`, docs/id/commands/ts/scan.md §2
 * decision #2–3); any `--ext` occurrence is an unknown flag → USAGE.
 * `--folder` is value-taking with a default (`src`) — see
 * docs/id/flags/folder.md §5.1.
 */
export interface ScanFileFlags {
  root: string | undefined;
  folder: string | undefined; // undefined = flag not given at all
  limit: number | undefined;
  print: boolean;
  save: boolean;
  paths: boolean; // --paths: opt-out to path-list mode (default = detail symbol)
  unknown: string[];
}

export function parseScanFileArgs(argv: readonly string[]): ScanFileFlags {
  const flags: ScanFileFlags = {
    root: undefined,
    folder: undefined,
    limit: undefined,
    print: false,
    save: false,
    paths: false,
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
      case "--save":
        flags.save = true;
        i += 1;
        break;
      case "--paths":
        flags.paths = true;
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
        // --folder is value-taking with a default (docs/id/flags/folder.md §5.1):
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
      case "--ext": {
        // --ext was removed on 2026-12-22 (extension set {ts,tsx,mts} is
        // hardcoded in DEFAULT_SCAN_EXTS, docs/id/commands/ts/scan.md §2).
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
      case "--root": {
        i += 1;
        const value = i < argv.length ? (argv[i] as string) : undefined;
        i += 1;
        if (value === undefined) {
          flags.unknown.push("--root");
        } else if (/[/\\]/.test(value)) {
          // --root is a legacy **flat** path (docs/id/commands/ts/scan.md
          // §2 #4 / §4 rule 7): it names a directory one level deep,
          // never a nested subtree. Any `/` or `\` in the value marks a
          // subtree — use --folder for that instead. (Trailing `/` is
          // equally rejected; keep it simple & consistent.)
          flags.unknown.push("--root");
          flags.unknown.push(value);
        } else {
          flags.root = value;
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

/**
 * Maps an error thrown by `scanFiles()` to the right exit code
 * (docs/id/flags/folder.md §5.2, §4 rules 6–7):
 * - mutual-exclusion / no-project-root errors → USAGE (2)
 * - folder does-not-exist / not-a-directory   → ENV_GUARD (3)
 * - anything else                             → FAIL (1)
 */
function mapScanError(message: string): ExitCode {
  if (/mutually exclusive|no project root found/.test(message)) {
    return ExitCode.USAGE;
  }
  if (/not a directory|does not exist/.test(message)) {
    return ExitCode.ENV_GUARD;
  }
  return ExitCode.FAIL;
}

/**
 * Builds the `.output/` file name for `--save` on `zhi ts-scan`
 * (docs/id/flags/save.md §4a):
 *   detail mode (default), no `--folder`/`--root` → `ts-scan.json`
 *   detail mode, `--folder src/functions`          → `ts-scan_src_functions.json`
 *   paths mode (`--paths`), no `--folder`/`--root` → `ts-scan-paths.json`
 *   paths mode, `--root <dir>`                      → `ts-scan.json`
 *                                                     (tanpa suffix — input
 *                                                     jalur lama `ts-functions`)
 *   paths mode, `--folder src/functions`            → `ts-scan-paths_src_functions.json`
 * Slash separators (`/` and `\`) become underscores.
 * (Update 2026-12-22: base name `scan-file` → `ts-scan`, mengikuti
 * rename command Fix #18 — nama file kini memakai nama command-nya,
 * bukan nama modul lama `scan-file.ts`.)
 */
function scanSaveName(
  mode: "detail" | "paths",
  folder: string | undefined,
  root: string | undefined,
): string {
  // `--root` is the legacy flat-path input for `zhi ts-functions`
  // (audit-targets.ts reads exactly `ts-scan.json`, no suffix) — the
  // folder suffix is intentionally NOT applied when only `--root` is
  // given, so `ts-scan --root <dir> --save` always lands in the one
  // file `ts-functions` (legacy path) expects.
  // `root` is unused in the computed name (legacy `--root` always
  // writes the suffix-free base, see JSDoc above); accepted for
  // call-site symmetry with `flags.root`/`flags.folder`.
  void root;
  const base = mode === "paths" ? "ts-scan-paths" : "ts-scan";
  if (folder === undefined) return `${base}.json`;
  const suffix = folder.split(/[\\/]/).join("_");
  return `${base}_${suffix}.json`;
}

export async function handleScanFile(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseScanFileArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi ts-scan] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi ts-scan [--root <path>] [--folder <dir>] [--limit <n>] [--paths] [--print] [--save]` +
        `\n  Note: --folder and --root are mutually exclusive (docs/id/flags/folder.md §4).`,
    );
    return ExitCode.USAGE;
  }

  // --folder / --root mutual exclusion (docs/id/flags/folder.md §5.2).
  // The default "src" counts as an active --folder, even without a value.
  if (flags.folder !== undefined && flags.root !== undefined) {
    console.error(
      "[zhi ts-scan] --folder and --root are mutually exclusive",
    );
    return ExitCode.USAGE;
  }

  const ext = [...DEFAULT_SCAN_EXTS];

  const options: ScanOptions = { ext };
  if (flags.root !== undefined) options.root = flags.root;
  if (flags.folder !== undefined) options.folder = flags.folder;
  if (flags.limit !== undefined) options.limit = flags.limit;

  let result: readonly string[];
  try {
    result = await scanFiles(options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[zhi ts-scan] ${message}`);
    return mapScanError(message);
  }

  // The folder (or root, or CWD) the scan actually ran against — used
  // to resolve file paths in symbol mode and to compute the envelope root.
  const scanBase = flags.folder ?? flags.root ?? process.cwd();

  // --- Detail symbol mode (default, §4.2) ---
  // `--paths` opts out to path-list mode; without it, detail symbol is default.
  if (!flags.paths) {
    // Re-scan without limit to get the true pre-truncation total when
    // --limit was given:
    const allFiles = await scanFiles({
      ext,
      ...(flags.root !== undefined ? { root: flags.root } : {}),
      ...(flags.folder !== undefined ? { folder: flags.folder } : {}),
    });
    const preLimitTotal = allFiles.length;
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

    if (flags.print) {
      console.log(JSON.stringify(output, null, 2));
    } else {
      // Text mode: one block per file
      for (const entry of files) {
        console.log(entry.path);
        if (entry.functions !== undefined) {
          for (const fn of entry.functions) {
            const marks = fnMarks(fn);
            const range = `[${fn.startLine}-${fn.endLine}]`;
            console.log(`  [fn]  ${marks}${padName(fn.name)}${range}`);
          }
        }
        if (entry.types !== undefined) {
          for (const ty of entry.types) {
            const marks = tyMarks(ty);
            const range = `[${ty.startLine}-${ty.endLine}]`;
            console.log(`  [ty]  ${marks}${padName(ty.name)}${range}`);
          }
        }
        if (entry.constants !== undefined) {
          for (const ct of entry.constants) {
            const marks = ctMarks(ct);
            const range = `[${ct.startLine}-${ct.endLine}]`;
            console.log(`  [ct]  ${marks}${padName(ct.name)}${range}`);
          }
        }
      }
    }

    if (flags.save) {
      let saved: string | undefined;
      try {
        saved = saveJsonFile(scanSaveName("detail", flags.folder, flags.root), output);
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

  // --- Path-list mode (opt-out via --paths, §4.1) ---
  if (result.length === 0 && !flags.save) {
    console.error("[zhi ts-scan] (no files matched)");
    return ExitCode.OK;
  }

  if (flags.print) {
    console.log(JSON.stringify([...result], null, 2));
  } else {
    for (const p of result) {
      console.log(p);
    }
  }

  if (flags.save) {
    let saved: string | undefined;
    try {
      saved = saveJsonFile(scanSaveName("paths", flags.folder, flags.root), [...result]);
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
      `[zhi ts-scan] saved ${saved} (${result.length} files` +
        `${result.length === 0 ? ", none matched" : ""})`,
    );
  }

  return ExitCode.OK;
}
