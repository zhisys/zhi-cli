/**
 * Handler for `zhi scan:file` — see docs/id/commands/ts/scan.md.
 * `--folder` — see docs/id/flags/folder.md.
 * `--paths` — opt-out to path-list mode (default is detail symbol mode).
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import { DEFAULT_SCAN_EXTS, DEFAULT_SCAN_FOLDER } from "../../constants/commands/scan-file.js";
import { extractSymbols, scanFiles } from "../../functions/commands/scan-file.js";
import { findProjectRoot } from "../../functions/shared/ensure-zhi-dir.js";
import { saveJsonFile } from "../../functions/flags/save.js";
import type {
  ScanFileJsonOutput,
  ScannedConstant,
  ScannedFileSymbols,
  ScannedFunction,
  ScannedType,
  ScanOptions,
} from "../../types/commands/scan-file.js";

/**
 * Parsed arguments specific to `zhi scan:file`.
 * `--ext` was removed on 2026-12-22 (extension set `{ts,tsx,mjs}` is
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
        // --ext was removed on 2026-12-22 (extension set {ts,tsx,mjs} is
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
 * Builds the `.output/` file name for `--save` on `zhi scan:file`
 * (docs/id/flags/save.md §4a):
 *   detail mode (default), no `--folder`       → `scan-file.json`
 *   detail mode, `--folder src/functions`       → `scan-file_src_functions.json`
 *   paths mode (`--paths`), no `--folder`       → `scan-file-paths.json`
 *   paths mode, `--folder src/functions`        → `scan-file-paths_src_functions.json`
 * Slash separators (`/` and `\`) become underscores.
 */
function scanSaveName(mode: "detail" | "paths", folder: string | undefined): string {
  const base = mode === "paths" ? "scan-file-paths" : "scan-file";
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
      `[zhi scan:file] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi scan:file [--root <path>] [--folder <dir>] [--limit <n>] [--paths] [--print] [--save]` +
        `\n  Note: --folder and --root are mutually exclusive (docs/id/flags/folder.md §4).`,
    );
    return ExitCode.USAGE;
  }

  // --folder / --root mutual exclusion (docs/id/flags/folder.md §5.2).
  // The default "src" counts as an active --folder, even without a value.
  if (flags.folder !== undefined && flags.root !== undefined) {
    console.error(
      "[zhi scan:file] --folder and --root are mutually exclusive",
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
    console.error(`[zhi scan:file] ${message}`);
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
      console.error("[zhi scan:file] (no files matched)");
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
        saved = saveJsonFile(scanSaveName("detail", flags.folder), output);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[zhi scan:file] could not save to .output/: ${message}`);
        return ExitCode.FAIL;
      }
      if (saved === undefined) {
        console.error("[zhi scan:file] no project root found; nothing saved to .output/");
        return ExitCode.FAIL;
      }
      console.error(
        `[zhi scan:file] saved ${saved} (${preLimitTotal} files, ${files.length} with symbols)`,
      );
    }

    return ExitCode.OK;
  }

  // --- Path-list mode (opt-out via --paths, §4.1) ---
  if (result.length === 0 && !flags.save) {
    console.error("[zhi scan:file] (no files matched)");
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
      saved = saveJsonFile(scanSaveName("paths", flags.folder), [...result]);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[zhi scan:file] could not save to .output/: ${message}`);
      return ExitCode.FAIL;
    }
    if (saved === undefined) {
      console.error("[zhi scan:file] no project root found; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(
      `[zhi scan:file] saved ${saved} (${result.length} files` +
        `${result.length === 0 ? ", none matched" : ""})`,
    );
  }

  return ExitCode.OK;
}
