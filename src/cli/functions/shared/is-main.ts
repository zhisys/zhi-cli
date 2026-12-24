/**
 * True when this module is the process entry point (not imported as a
 * library). Compares real paths so symlinked bin shims still match.
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

export function isDirectRun(importMetaUrl: string): boolean {
  const entry = process.argv[1];
  if (entry === undefined) return false;
  try {
    return (
      fs.realpathSync(path.resolve(entry)) ===
      fs.realpathSync(fileURLToPath(importMetaUrl))
    );
  } catch {
    return false;
  }
}
