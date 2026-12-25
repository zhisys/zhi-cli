/**
 * Registered domains under `src/<domain>/`.
 *
 * `zhi-cli create-domain --name <name>` appends the new name to this array on
 * disk (`src/cli/constants/shared/domains.ts`). `DOMAINS` is the single source
 * of truth consumed by health checks, `doctor`, and the domain-aware scaffold
 * commands.
 */
export const DOMAINS: string[] = ["cli", "ai", "wa"];

/** Project-relative path of the module that stores `DOMAINS`. */
export const DOMAINS_REGISTRY_PATH: string =
  "src/cli/constants/shared/domains.ts";
