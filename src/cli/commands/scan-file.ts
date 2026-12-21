/**
 * Handler for `zhi scan:file` — see docs/id/commands/scan/file.md.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/exit-codes.js";
import { DEFAULT_SCAN_EXTS } from "../../constants/scan.js";
import { extractSymbols, scanFiles } from "../../functions/scan.js";
import { findProjectRoot } from "../../functions/ensure-zhi-dir.js";
import { saveJsonFile } from "../../functions/output-dir.js";
import type {
  ScanFileJsonOutput,
  ScannedConstant,
  ScannedFileSymbols,
  ScannedFunction,
  ScannedType,
  ScanOptions,
} from "../../types/scan.js";

/**
 * Parsed arguments specific to `zhi scan:file`.
 * `--ext` is repeatable; any occurrence *replaces* the default set
 * (not additive) — see proposal §2 decision #3.
 */
export interface ScanFileFlags {
  ext: string[]; // empty array = use DEFAULT_SCAN_EXTS
  root: string | undefined;
  limit: number | undefined;
  print: boolean;
  save: boolean;
  symbols: boolean;
  unknown: string[];
}

export function parseScanFileArgs(argv: readonly string[]): ScanFileFlags {
  const flags: ScanFileFlags = {
    ext: [],
    root: undefined,
    limit: undefined,
    print: false,
    save: false,
    symbols: false,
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
      case "--symbols":
        flags.symbols = true;
        i += 1;
        break;
      case "--ext": {
        i += 1;
        const value = i < argv.length ? (argv[i] as string) : undefined;
        i += 1;
        if (value === undefined || value === "" || value.includes("/")) {
          flags.unknown.push("--ext");
          if (value !== undefined) flags.unknown.push(value);
        } else {
          flags.ext.push(value.replace(/^\./, "")); // strip leading dot if given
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

function validateExtValue(value: string | undefined): value is string {
  return value !== undefined && value !== "" && !value.includes("/");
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

export async function handleScanFile(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseScanFileArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi scan:file] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi scan:file [--ext <ext>]... [--root <path>] [--limit <n>] [--print] [--save] [--symbols]`,
    );
    return ExitCode.USAGE;
  }

  const ext = flags.ext.length > 0 ? flags.ext : [...DEFAULT_SCAN_EXTS];

  const options: ScanOptions = { ext };
  if (flags.root !== undefined) options.root = flags.root;
  if (flags.limit !== undefined) options.limit = flags.limit;

  let result: readonly string[];
  try {
    result = await scanFiles(options);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/not a directory|does not exist/.test(message)) {
      console.error(`[zhi scan:file] ${message}`);
      return ExitCode.ENV_GUARD;
    }
    console.error(`[zhi scan:file] ${message}`);
    return ExitCode.FAIL;
  }

  // --- Symbol mode (§4.2) ---
  if (flags.symbols) {
    const resolvedRoot = path.resolve(flags.root ?? process.cwd());
    // Re-scan without limit to get the true pre-truncation total when
    // --limit was given:
    const allFiles = await scanFiles({
      ext,
      ...(flags.root !== undefined ? { root: flags.root } : {}),
    });
    const preLimitTotal = allFiles.length;
    const truncated =
      flags.limit !== undefined && preLimitTotal > flags.limit;

    const files: ScannedFileSymbols[] = [];
    for (const rel of result) {
      const abs = path.join(resolvedRoot, rel);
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
    // root is inside it (same convention as `path` in ScannedFileSymbols).
    const projectRoot = findProjectRoot(process.cwd());
    let envelopeRoot = resolvedRoot;
    if (projectRoot !== undefined && resolvedRoot.startsWith(projectRoot + path.sep)) {
      envelopeRoot = path.relative(projectRoot, resolvedRoot);
    } else if (projectRoot !== undefined && resolvedRoot === projectRoot) {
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
        saved = saveJsonFile("scan-file-symbols.json", output);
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

  // --- Path-list mode (default) ---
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
      saved = saveJsonFile("scan-file.json", [...result]);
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
