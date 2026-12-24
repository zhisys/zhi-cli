/**
 * Types for the `help` flag of `zhi-ai` — see
 * docs/id/ai/proposals/flags/help.md.
 * Type-only module: no runtime values.
 */

/**
 * Parsed arguments of `zhi-ai help ...`:
 * - `action` — optional action name (`help init`)
 * - `flags` — flag names without leading dashes (`help --folder`,
 *   `help init --save`)
 */
export interface AiHelpRequest {
  readonly action?: string;
  readonly flags: readonly string[];
}
