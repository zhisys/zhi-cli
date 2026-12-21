/**
 * Handler for `zhi scan:file` — see docs/id/commands/scan/file.md.
 */

import { ExitCode } from "../../constants/exit-codes.js";
import { DEFAULT_SCAN_EXTS } from "../../constants/scan.js";
import { scanFiles } from "../../functions/scan.js";
import { saveJsonFile } from "../../functions/output-dir.js";
import type { ScanOptions } from "../../types/scan.js";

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
  unknown: string[];
}

export function parseScanFileArgs(argv: readonly string[]): ScanFileFlags {
  const flags: ScanFileFlags = {
    ext: [],
    root: undefined,
    limit: undefined,
    print: false,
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
      case "--save":
        flags.save = true;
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

export async function handleScanFile(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseScanFileArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi scan:file] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi scan:file [--ext <ext>]... [--root <path>] [--limit <n>] [--print] [--save]`,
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
