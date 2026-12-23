/**
 * Single source of truth: which paths MUST be gitignored in zhi-cli.
 *
 * Keep this list in sync with `.gitignore` at the repo root.
 * If you add a new entry here, also add it to `.gitignore` (and vice versa).
 *
 * The shape of each entry (`GitignoreSpec`) lives in `src/types/gitignore.ts`
 * so that this module stays strictly "values only", per AGENTS.md.
 */

import type { GitignoreSpec } from "../../types/shared/gitignore.js";

/** Paths that MUST appear in `.gitignore` for zhi-cli to be safe to commit. */
export const GITIGNORE_MANDATORY: readonly GitignoreSpec[] = [
  {
    pattern: "node_modules/",
    reason: "Third-party dependencies — large, regenerable, and platform-specific binaries must not be committed.",
    severity: "mandatory",
  },
  {
    pattern: "dist/",
    reason: "Build output — regenerable from source via `npm run build`; committing it causes CRLF/stale-artifact noise.",
    severity: "mandatory",
  },
  {
    pattern: ".output/",
    reason: "Scratch directory for generated/preview artifacts per AGENTS.md — never imported or bundled, must stay out of version control.",
    severity: "mandatory",
  },
  {
    pattern: ".zhi/",
    reason: "Per-project runtime state (command history in `log.json` per docs/id/cli/proposals/commands/log.md) — private by design, must never be committed.",
    severity: "mandatory",
  },
  {
    pattern: ".env",
    reason: "Secrets — committing environment variables risks leaking credentials into the public repo.",
    severity: "mandatory",
  },
  {
    pattern: ".zhi.json",
    reason: "Per-project zhi manifest — committed metadata (docs/id/cli/proposals/commands/init.md §2 decision #11): it describes the project for cross-machine sync/doctor, so it must be versioned. Only the .zhi/ runtime-state dir is gitignored.",
    severity: "mandatory",
  },
];

/** Hygiene entries — safe to omit in a minimal setup, but expected in practice. */
export const GITIGNORE_RECOMMENDED: readonly GitignoreSpec[] = [
  {
    pattern: ".env.*",
    reason: "Per-environment secret overrides (.env.local, .env.production, …).",
    severity: "recommended",
  },
  {
    pattern: "*.log",
    reason: "Log files grow without bound and contain no information not already reproducible.",
    severity: "recommended",
  },
];

/** Flat set of all mandatory + recommended glob patterns, for quick membership checks. */
export const ALL_GITIGNORE_PATTERNS: ReadonlySet<string> = new Set(
  [...GITIGNORE_MANDATORY, ...GITIGNORE_RECOMMENDED].map(
    (spec) => spec.pattern,
  ),
);
