/**
 * Types for the `help` flag — see docs/id/cli/proposals/flags/help.md.
 * Type-only module: no runtime values.
 */

/**
 * Parsed arguments of `zhi-cli help ...`:
 * - `command` — optional command name (`help ts-scan`)
 * - `flags` — flag names without leading dashes (`help --folder`,
 *   `help ts-scan --file`)
 */
export interface HelpRequest {
  readonly command?: string;
  readonly flags: readonly string[];
}
