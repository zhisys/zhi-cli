/**
 * Shared types for the help generator (`functions/shared/help.ts`) — used
 * by both `zhi-cli` and `zhi-ai` help flag modules.
 *
 * Type-only module: no runtime values.
 */

import type { CommandFlagMatrix } from "./command-flag.js";

/**
 * Domain-specific help configuration passed to the master generators.
 *
 * All fields are optional; omitted fields fall back to the `zhi-cli`
 * defaults (`COMMAND_FLAG_MATRIX`, `VALUE_FLAGS`, the built-in rows of
 * `zhi-cli`). `zhi-ai` passes its own matrix + labels so one formatter
 * serves both domains.
 */
export interface HelpDomainOptions<
  TCommand extends string = string,
  TFlag extends string = string,
> {
  /** Binary name shown in usage lines (`zhi-cli`, `zhi-ai`). */
  readonly binary?: string;
  /** First line of the global help. */
  readonly title?: string;
  /** Plural label for matrix rows (`Commands`, `Actions`). */
  readonly rowLabel?: string;
  /** Singular noun used in usage/messages (`command`, `action`). */
  readonly rowNoun?: string;
  /** Suffix after `[` in usage lines (`options` for zhi-cli, `flags` for zhi-ai). */
  readonly optionsLabel?: string;
  /** Command↔flag matrix to read; defaults to `COMMAND_FLAG_MATRIX`. */
  readonly matrix?: CommandFlagMatrix<TCommand, TFlag>;
  /** Flags that take a value (placeholder lookup); defaults to `VALUE_FLAGS`. */
  readonly valueFlags?: readonly TFlag[];
  /** Placeholder per value flag; defaults to the `zhi-cli` map. */
  readonly valuePlaceholders?: Readonly<Record<string, string>>;
  /** Built-in rows shown in the global help (name, description). */
  readonly builtins?: readonly (readonly [string, string])[];
}
