#!/usr/bin/env node
/**
 * Post-build guard for @zhisystem/zhi-cli.
 *
 * Verifies:
 *  1. dist/cli/index.js exists and is non-empty
 *  2. dist/cli/index.js starts with a shebang line
 *  3. No .cjs or .cts files exist anywhere under dist/
 *
 * Exits 0 on success, 1 on any failure.
 */

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";

const root = process.cwd();
const distDir = path.join(root, "dist");
const entry = path.join(distDir, "cli", "index.js");

let failed = false;

function fail(msg) {
  failed = true;
  console.error(`[postbuild-check] FAIL: ${msg}`);
}

// 1. Entry file exists and is non-empty
if (!existsSync(entry)) {
  fail(`entry file not found: ${path.relative(root, entry)}`);
} else {
  const stat = statSync(entry);
  if (stat.size === 0) {
    fail(`entry file is empty: ${path.relative(root, entry)}`);
  } else {
    // 2. Shebang check
    const firstLine = readFileSync(entry, "utf8").split("\n")[0] ?? "";
    if (!firstLine.startsWith("#!")) {
      fail(`entry file missing shebang line (got: ${firstLine.slice(0, 30)})`);
    } else {
      console.log(
        `[postbuild-check] OK: entry ${path.relative(root, entry)} (${stat.size} bytes, shebang present)`,
      );
    }
  }
}

// 3. No .cjs / .cts files under dist/
function walkCjs(dir) {
  if (!existsSync(dir)) return;
  for (const item of readdirSync(dir)) {
    const full = path.join(dir, item);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkCjs(full);
    } else if (item.endsWith(".cjs") || item.endsWith(".cts")) {
      fail(`forbidden file type found: ${path.relative(root, full)}`);
    }
  }
}
if (existsSync(distDir)) {
  walkCjs(distDir);
} else {
  fail("dist/ directory not found");
}

if (failed) {
  process.exit(1);
} else {
  console.log("[postbuild-check] All checks passed.");
}
