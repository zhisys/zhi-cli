/**
 * Gitignore spec type — one source of truth for which paths MUST be gitignored.
 * Type-only module: no runtime values.
 */

export interface GitignoreSpec {
  /** Glob pattern as it appears in `.gitignore`. */
  pattern: string;
  /** Human-readable reason this path must never be committed. */
  reason: string;
  /**
   * `mandatory` = the repo is broken or leaks private data without this entry.
   * `recommended` = good hygiene, but the repo still functions without it.
   */
  severity: "mandatory" | "recommended";
}
