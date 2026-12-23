/**
 * Scaffolding steps for `zhi-cli init` — see docs/id/cli/proposals/commands/init.md §3.
 *
 * Each step is a small function returning one `InitStep`. Steps are
 * isolated so a single failure never blocks the others (§3: additive &
 * failure-tolerant). All filesystem I/O is confined to this module; the
 * `makeDefaultManifest()` builder is pure (no I/O) so it is trivially
 * testable.
 *
 * Determinism rule (init.md §2 decision #12): re-running `zhi-cli init` on
 * the same project must produce byte-identical files — no timestamp,
 * no run-id, no field that varies between runs. `managedFiles` stays
 * empty until a future `zhi-cli sync` command fills it in.
 */

import fs from "node:fs";
import path from "node:path";

import { ExitCode } from "../../constants/shared/exit-codes.js";
import {
  GITIGNORE_MANDATORY,
  GITIGNORE_RECOMMENDED,
} from "../../constants/shared/gitignore-entries.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { resolverFlags } from "../shared/resolvers.js";
import type { InitFlags, InitStep } from "../../types/commands/init.js";
import type { ZhiManifest, ZhiProjectKind } from "../../types/shared/manifest.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeStep(
  id: string,
  status: InitStep["status"],
  detail: string,
): InitStep {
  return { id, status, detail };
}

function fileExists(root: string, segment: string): boolean {
  try {
    return fs.existsSync(path.join(root, segment));
  } catch {
    return false;
  }
}

function dirExists(root: string, segment: string): boolean {
  try {
    const stat = fs.statSync(path.join(root, segment));
    return stat.isDirectory();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Step 1 — `.zhi.json` manifest (init.md §3.1)
// ---------------------------------------------------------------------------

/**
 * Builds the default v1 manifest. Pure — no I/O, no timestamps.
 * Fields left out (`name`, `template`, `sync.lastSyncedAt`,
 * `managedFiles`) are absent from the JSON, never `undefined`
 * (exactOptionalPropertyTypes — see init.md §3.1 aturan).
 */
export function makeDefaultManifest(kind: ZhiProjectKind): ZhiManifest {
  return {
    schemaVersion: 1,
    kind,
    sync: { enabled: false, ignore: [] },
    managedFiles: {},
  };
}

const MANIFEST_KIND: ZhiProjectKind = "cli";

function initManifest(root: string): InitStep {
  const manifestPath = path.join(root, ".zhi.json");
  if (fileExists(root, ".zhi.json")) {
    return makeStep("manifest", "ok", ".zhi.json present (not modified)");
  }
  const manifest = makeDefaultManifest(MANIFEST_KIND);
  try {
    fs.writeFileSync(
      manifestPath,
      JSON.stringify(manifest, null, 2) + "\n",
      "utf8",
    );
  } catch (err) {
    return makeStep(
      "manifest",
      "error",
      `could not write .zhi.json: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return makeStep("manifest", "created", `wrote .zhi.json (schema v1, kind=${MANIFEST_KIND})`);
}

// ---------------------------------------------------------------------------
// Step 2 — `.zhi/` runtime state dir (init.md §3.2)
// ---------------------------------------------------------------------------

function initZhiDir(root: string): InitStep {
  if (dirExists(root, ".zhi")) {
    return makeStep("zhi-dir", "ok", ".zhi/ present");
  }
  try {
    fs.mkdirSync(path.join(root, ".zhi"), { recursive: true });
  } catch (err) {
    return makeStep(
      "zhi-dir",
      "error",
      `could not create .zhi/: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return makeStep("zhi-dir", "created", "mkdir .zhi/");
}

// ---------------------------------------------------------------------------
// Step 3 — `.gitignore` managed block (init.md §3.3)
// ---------------------------------------------------------------------------

const GITIGNORE_BLOCK_HEADER = "# zhi-cli managed entries (zhi-cli init)";

/** Every pattern zhi wants in `.gitignore`, in file order. */
const ALL_GITIGNORE_PATTERNS: readonly string[] = [
  ...GITIGNORE_MANDATORY.map((spec) => spec.pattern),
  ...GITIGNORE_RECOMMENDED.map((spec) => spec.pattern),
];

/**
 * Computes the zhi block that should be (re)written: header + every
 * pattern. For *new* files this is the whole content. For existing
 * files only the missing patterns are appended inside the block — the
 * user's lines outside the block are never moved or deleted
 * (init.md §3.3: "tidak menyentuh isi user di luar blok").
 */
function buildZhiBlock(missing: readonly string[]): string {
  const lines = [GITIGNORE_BLOCK_HEADER, ...missing];
  return lines.join("\n") + "\n";
}

function initGitignore(root: string): InitStep {
  const gitignorePath = path.join(root, ".gitignore");

  let existing: string | undefined;
  try {
    if (fs.existsSync(gitignorePath)) {
      existing = fs.readFileSync(gitignorePath, "utf8");
    }
  } catch (err) {
    return makeStep(
      "gitignore",
      "error",
      `could not read .gitignore: ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  if (existing === undefined) {
    // No file yet — create with the full zhi block, mandatory first,
    // recommended after, separated by one blank line.
    const content =
      `${GITIGNORE_BLOCK_HEADER}\n` +
      `${GITIGNORE_MANDATORY.map((s) => s.pattern).join("\n")}\n\n` +
      `${GITIGNORE_RECOMMENDED.map((s) => s.pattern).join("\n")}\n`;
    try {
      fs.writeFileSync(gitignorePath, content, "utf8");
    } catch (err) {
      return makeStep(
        "gitignore",
        "error",
        `could not create .gitignore: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return makeStep("gitignore", "created", "created .gitignore with zhi block");
  }

  const present = new Set(existing.split("\n").map((l) => l.trim()).filter(Boolean));
  const missing = ALL_GITIGNORE_PATTERNS.filter((p) => !present.has(p));
  if (missing.length === 0) {
    return makeStep("gitignore", "ok", "all zhi patterns present");
  }

  // Insert the missing patterns into the zhi block (or create the block
  // at the top when it doesn't exist yet). Lines outside the block are
  // untouched, so `git diff` shows only the added lines.
  let updated: string;
  const marker = GITIGNORE_BLOCK_HEADER;
  if (existing.includes(marker)) {
    const insertAt = insertIndexForBlock(existing, marker);
    updated =
      existing.slice(0, insertAt) +
      missing.map((p) => p + "\n").join("") +
      existing.slice(insertAt);
  } else {
    // No block yet — prepend it, keeping a blank line before the user's
    // original content.
    const suffix = existing.startsWith("\n") ? "" : "\n";
    updated = buildZhiBlock(missing) + suffix + existing;
  }

  try {
    fs.writeFileSync(gitignorePath, updated, "utf8");
  } catch (err) {
    return makeStep(
      "gitignore",
      "error",
      `could not update .gitignore: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return makeStep(
    "gitignore",
    "created",
    `inserted ${missing.length} missing pattern(s) into zhi block`,
  );
}

/**
 * Returns the index at which new patterns should be inserted so they
 * land at the end of the existing zhi block (before user lines that
 * follow it). Walks past the header, then past every line that is
 * either a zhi pattern (present in `ALL_GITIGNORE_PATTERNS`) or blank,
 * stopping at the first user line.
 */
function insertIndexForBlock(content: string, marker: string): number {
  const start = content.indexOf(marker);
  if (start === -1) return 0;
  const lineStart = content.indexOf("\n", start) === -1 ? content.length : content.indexOf("\n", start) + 1;
  // Scan line by line from the start of the header's next line.
  let cursor = lineStart;
  const lines = content.split("\n");
  let offset = lineStart;
  for (const line of lines) {
    const lineLen = line.length + 1; // +1 for the newline
    const trimmed = line.trim();
    if (trimmed === GITIGNORE_BLOCK_HEADER) {
      offset += lineLen;
      continue; // skip header, look at next line
    }
    if (ALL_GITIGNORE_PATTERNS.includes(trimmed) || trimmed === "") {
      // Part of the zhi block (or blank separator inside it) — keep going
      offset += lineLen;
      continue;
    }
    // First non-zhi, non-blank line after the header region: user content.
    // Insert here.
    return offset;
  }
  // Header was the last thing in the file (or no lines followed it):
  // insert at the very end.
  return content.length;
}

// ---------------------------------------------------------------------------
// Step 4 — `CHANGELOG_FIXES.md` (init.md §3.4)
// ---------------------------------------------------------------------------

const CHANGELOG_SCAFFOLD = `# CHANGELOG_FIXES — Catatan Perbaikan

<!-- ENTRI BARU DI BAWAH BARIS INI -->

## Format
- \`### Fix #N — Judul Singkat: Gejala + Akar\`
- Tabel per entri: Tanggal · File · Masalah · Akar · Fix · Verifikasi · Pelajaran · Log Keyword · Deploy
- Entri terbaru di ATAS (di bawah anchor).
`;

function initChangelog(root: string): InitStep {
  if (fileExists(root, "CHANGELOG_FIXES.md")) {
    return makeStep("changelog", "ok", "CHANGELOG_FIXES.md present (not modified)");
  }
  try {
    fs.writeFileSync(
      path.join(root, "CHANGELOG_FIXES.md"),
      CHANGELOG_SCAFFOLD,
      "utf8",
    );
  } catch (err) {
    return makeStep(
      "changelog",
      "error",
      `could not create CHANGELOG_FIXES.md: ${err instanceof Error ? err.message : String(err)}`,
    );
  }
  return makeStep("changelog", "created", "scaffolded CHANGELOG_FIXES.md with anchor");
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Runs all four init steps against the project root. Steps are
 * additive & failure-tolerant: one `error` never stops the others
 * (init.md §3). Returns `undefined`-free results — when no project
 * root can be detected at all, every step reports `error`.
 */
export function runInit(cwd: string = process.cwd()): InitStep[] {
  const root = findProjectRoot(cwd);
  if (root === undefined) {
    const detail = "no project root found (no .git/ or package.json up the tree)";
    return [
      makeStep("manifest", "error", detail),
      makeStep("zhi-dir", "error", detail),
      makeStep("gitignore", "error", detail),
      makeStep("changelog", "error", detail),
    ];
  }

  const steps: Array<() => InitStep> = [
    () => initManifest(root),
    () => initZhiDir(root),
    () => initGitignore(root),
    () => initChangelog(root),
  ];

  const results: InitStep[] = [];
  for (const step of steps) {
    try {
      results.push(step());
    } catch (err) {
      // A step that throws is treated as `error` — never block others.
      results.push(
        makeStep("unknown-step", "error", `a step threw: ${err instanceof Error ? err.message : String(err)}`),
      );
    }
  }
  return results;
}



// ==========================================================================

/**
 * Handler for `zhi-cli init` — per-project scaffolding.
 * See docs/id/cli/proposals/commands/init.md for the full design.
 */


/**
 * Parsed arguments specific to `zhi-cli init` (migrated to `resolverFlags`).
 * `--print` is subcommand-local (per print.md §3); anything else
 * (including `--save`) lands in `unknown` → USAGE.
 */
/**
 * Parsed arguments specific to `zhi-cli init` (migrated to `resolverFlags`).
 * `--print` is subcommand-local (per print.md §3); anything else
 * (including `--save`) lands in `unknown` → USAGE (2).
 */
export function parseInitArgs(argv: readonly string[]): InitFlags {
  const parsed = resolverFlags(argv);
  return {
    print: parsed.bool.print,
    json:  parsed.bool.json,
  };
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

const STATUS_LABELS = new Map<InitStep["status"], string>([
  ["ok", "[ok]"],
  ["created", "[created]"],
  ["error", "[error]"],
]);

const LABEL_WIDTH = 9; // length of "[created]" + padding
const NAME_WIDTH = 18; // left column (step id)

function formatStepLine(step: InitStep): string {
  const label = (STATUS_LABELS.get(step.status) ?? "[?????]").padEnd(LABEL_WIDTH);
  const name = step.id.padEnd(NAME_WIDTH);
  return `  ${label} ${name} (${step.detail})`;
}

/** P1 — LLM-focused text rendering of steps (`--print` stdout & `--save` .txt). */
function formatInitText(steps: readonly InitStep[]): string {
  const lines = steps.map(formatStepLine);
  const counts = summarize(steps);
  lines.push("-".repeat(40));
  lines.push(`  ${counts.created} created · ${counts.ok} ok · ${counts.error} error`);
  if (counts.error > 0) {
    lines.push(`zhi-cli init: ${counts.error} error(s), setup incomplete.`);
  } else {
    lines.push("zhi-cli init: done.");
  }
  return lines.join("\n") + "\n";
}

function summarize(steps: readonly InitStep[]): {
  ok: number;
  created: number;
  error: number;
} {
  const counts = { ok: 0, created: 0, error: 0 };
  for (const step of steps) {
    counts[step.status] += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------
// Handler
// ---------------------------------------------------------------------------

export async function handleInit(argv: readonly string[]): Promise<ExitCode> {
  const parsed = resolverFlags(argv);

  if (parsed.unknown.length > 0) {
    console.error(
      `[zhi init] Unknown option(s): ${parsed.unknown.join(", ")}` +
        `\n  Usage: zhi-cli init [--print] [--json]`,
    );
    return ExitCode.USAGE;
  }

  const flags: InitFlags = {
    print: parsed.bool.print,
    json:  parsed.bool.json,
  };

  const steps = runInit();
  const summary = summarize(steps);

  // v3 (Fix #35): `--print` = LLM-focused text (P1); `--json` = compact JSON.
  // Combined `--print --json` → JSON wins (explicit format flag).
  if (flags.json) {
    console.log(JSON.stringify(steps));
  } else if (flags.print) {
    process.stdout.write(formatInitText(steps));
  } else {
    for (const step of steps) {
      console.log(formatStepLine(step));
    }
    console.log("-".repeat(40));
    console.log(
      `  ${summary.created} created · ${summary.ok} ok · ${summary.error} error`,
    );
    if (summary.error > 0) {
      console.log(`zhi-cli init: ${summary.error} error(s), setup incomplete.`);
    } else {
      console.log("zhi-cli init: done.");
    }
  }

  // Exit code reflects step results only, not the --print flag
  // (init.md §2 decision #6).
  return summary.error > 0 ? ExitCode.FAIL : ExitCode.OK;
}
