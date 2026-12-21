/**
 * File scanner for `zhi scan:file` — see docs/id/commands/scan/file.md.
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

import { SCAN_IGNORED_DIR_NAMES } from "../../constants/commands/scan-file.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import type {
  ScanOptions,
  ScanResult,
  ScannedConstant,
  ScannedFileSymbols,
  ScannedFunction,
  ScannedType,
} from "../../types/commands/scan-file.js";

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
      "scan:file: --folder and --root are mutually exclusive",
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
          "scan:file: no project root found; --folder requires a project root",
        );
      }
      const relFolder = path.relative(projectRoot, root);
      throw new Error(
        `scan:file: folder does not exist or is not a directory: ${
          relFolder === "" ? "." : relFolder
        }`,
      );
    }
    throw new Error(`scan:file: root does not exist or is not accessible: ${root}`);
  }
  if (!rootStat.isDirectory()) {
    if (folder !== undefined) {
      throw new Error(
        `scan:file: folder is not a directory: ${root}`,
      );
    }
    throw new Error(`scan:file: root is not a directory: ${root}`);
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
        "scan:file: no project root found; --folder requires a project root",
      );
    }
    // Normalize backslashes (Windows) → forward slashes so the prefix
    // composes correctly with the posix-join path segments produced by
    // the DFS walk below (docs/id/commands/scan/file.md §4 rule 2).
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
