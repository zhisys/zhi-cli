/**
 * Types for `zhi doctor --domain <domain>` — static structure verification of `src/`
 * against `docs/id/cli/proposals/src-structure.md`.
 * Type-only module: no runtime values.
 * See docs/id/cli/proposals/flags/health.md §5.
 */

/**
 * Result of a single health check.
 * - `ok`    — rule satisfied
 * - `warn`  — not ideal, but not a core violation
 * - `error` — rule violated (causes exit 1)
 * - `skip`  — not applicable / permanently not checked
 */
export type HealthStatus = "ok" | "warn" | "error" | "skip";

export interface HealthCheck {
  /** Stable slug, used by agents/CI for diffing results. */
  id: string;
  status: HealthStatus;
  /** Human-readable explanation (path, count, fix hint, …). */
  detail: string;
}

/** Parsed arguments for the `zhi doctor --domain <domain>` mode. */
export interface HealthFlags {
  readonly print: boolean;
  /** v2: `--json` — compact JSON alias of `--print` (Fix #34, json.md). */
  readonly json: boolean;
  readonly save: boolean;
  /**
   * Auto-repair mode (docs/id/cli/proposals/flags/fix.md): create placeholder
   * modules for missing `commands/`/`flags/` files declared in
   * `src/constants/shared/{commands,flags}.ts`.
   */
  readonly fix: boolean;
}
