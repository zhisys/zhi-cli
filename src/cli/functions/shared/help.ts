/**
 * Master help generator — shared by BOTH domains:
 * - `zhi-cli`: `src/cli/functions/flags/help.ts` (defaults: `COMMAND_FLAG_MATRIX`)
 * - `zhi-ai`:  `src/ai/functions/flags/help.ts` (passes `AI_COMMAND_FLAG_MATRIX`)
 *
 * Every line is derived from the domain's command↔flag matrix, so adding or
 * removing a command/flag there is enough to keep help in sync. No formatting
 * lives in a domain `flags/help.ts` — those modules only detect the flag,
 * print, and skip the action.
 *
 * Entry points:
 * - `generateCommandHelp(command?, options?)` — global or per-command help
 * - `generateFlagHelp(flag, command?, options?)` — one flag, domain-wide or
 *   scoped to one command
 *
 * Proposal: docs/id/cli/proposals/flags/help.md (master),
 * docs/id/ai/proposals/flags/help.md (zhi-ai).
 */

import { COMMAND_FLAG_MATRIX } from "../../constants/shared/command-flag-matrix.js";
import { VALUE_FLAGS } from "../../constants/shared/flags.js";
import type {
  CommandFlagEntry,
  CommandFlagMatrix,
  RequiredFlagGroups,
} from "../../types/shared/command-flag.js";
import type { HelpDomainOptions } from "../../types/shared/help.js";

/** One matrix row (command → flags), used by the formatter. */
interface MatrixRow {
  readonly description: string;
  readonly flags: Partial<
    Record<string, Omit<CommandFlagEntry<string>, "flag"> | undefined>
  >;
}

/** Plain string-keyed matrix map (for unknown-name lookups). */
type MatrixMap = Readonly<Record<string, MatrixRow | undefined>>;

/** One flag entry as rendered by the help formatter. */
type FlagEntry = Omit<CommandFlagEntry<string>, "flag">;

/** Values applied when an option is omitted (all defaults = `zhi-cli`). */
interface ResolvedOptions {
  readonly binary: string;
  readonly title: string;
  readonly rowLabel: string;
  readonly rowNoun: string;
  readonly optionsLabel: string;
  readonly matrix: MatrixMap;
  readonly valueFlags: readonly string[];
  readonly valuePlaceholders: Readonly<Record<string, string>>;
  readonly builtins: readonly (readonly [string, string])[];
}

/** Minimum column width for command/action names in listings. */
const ROW_COLUMN_MIN = 14;

/** Placeholder shown after a value-taking flag (`--folder <dir>`). */
const VALUE_PLACEHOLDERS: Readonly<Record<string, string>> = {
  file: "<path>",
  folder: "<dir>",
  limit: "<n>",
  name: "<name>",
  domain: "<domain>",
};

/** Built-in rows of the `zhi-cli` global help. */
const CLI_BUILTINS: readonly (readonly [string, string])[] = [
  ["(none)", "Show this help"],
  ["help", "Show help (global, one command, or one flag)"],
  ["version", "Show version"],
];

/**
 * Fills in defaults (the `zhi-cli` matrix) for omitted domain options.
 *
 * @param options - optional domain overrides
 * @returns fully resolved help configuration
 */
function resolveOptions(
  options: HelpDomainOptions | undefined,
): ResolvedOptions {
  return {
    binary: options?.binary ?? "zhi-cli",
    title: options?.title ?? "zhi-cli — Zhi System CLI",
    rowLabel: options?.rowLabel ?? "Commands",
    rowNoun: options?.rowNoun ?? "command",
    optionsLabel: options?.optionsLabel ?? "options",
    matrix: (options?.matrix ?? COMMAND_FLAG_MATRIX) as MatrixMap,
    valueFlags: options?.valueFlags ?? VALUE_FLAGS,
    valuePlaceholders: options?.valuePlaceholders ?? VALUE_PLACEHOLDERS,
    builtins: options?.builtins ?? CLI_BUILTINS,
  };
}

/**
 * Returns the placeholder for a value-taking flag, or `undefined` for a
 * boolean flag.
 *
 * @param flag - flag name (with or without leading `--`)
 * @param cfg - resolved domain options
 * @returns placeholder such as `"<dir>"`, or `undefined`
 */
function valuePlaceholder(
  flag: string,
  cfg: ResolvedOptions,
): string | undefined {
  if (!cfg.valueFlags.includes(flag)) return undefined;
  return cfg.valuePlaceholders[flag];
}

/**
 * Builds the `--flag <value>` label for a flag.
 *
 * @param flag - flag name (with or without leading `--`)
 * @param cfg - resolved domain options
 * @returns label, e.g. `"--folder <dir>"` or `"--print"`
 */
function flagLabel(flag: string, cfg: ResolvedOptions): string {
  const name = flag.trim().replace(/^--?/, "");
  const placeholder = valuePlaceholder(name, cfg);
  return placeholder === undefined ? `--${name}` : `--${name} ${placeholder}`;
}

/**
 * Renders `requiredFlags` (OR-of-groups) as `--a | --b + --c`.
 *
 * @param groups - requirement groups from the matrix
 * @returns human-readable requirement expression
 */
function formatRequiredGroups(
  groups: RequiredFlagGroups<string>,
): string {
  return groups
    .map((group) => group.map((flag) => `--${flag}`).join(" + "))
    .join(" | ");
}

/**
 * Renders the constraints (`requiredFlags`, `valueIn`, `comingFlag`) and
 * the rejection `note` of one matrix entry.
 *
 * @param entry - one flag entry from the matrix
 * @returns description plus annotations
 */
function formatFlagDetail(entry: FlagEntry): string {
  const description = entry.description.trim();
  const constraints: string[] = [];
  if (entry.requiredFlags !== undefined && entry.requiredFlags.length > 0) {
    constraints.push(`requires ${formatRequiredGroups(entry.requiredFlags)}`);
  }
  if (entry.valueIn !== undefined) {
    constraints.push(`must be inside --${entry.valueIn}`);
  }
  if (entry.comingFlag !== undefined) {
    constraints.push(`coming: ${entry.comingFlag}`);
  }

  let text = description;
  if (constraints.length > 0) {
    text =
      text === ""
        ? `(${constraints.join("; ")})`
        : `${text} (${constraints.join("; ")})`;
  }
  if (entry.note !== undefined) {
    text = text === "" ? entry.note : `${text} — ${entry.note}`;
  }
  return text;
}

/**
 * Formats one flag row, aligned to `labelWidth`.
 *
 * @param flag - flag base name
 * @param entry - flag entry
 * @param labelWidth - column width for the `--flag <value>` label
 * @param cfg - resolved domain options
 * @returns a single indented line
 */
function formatFlagLine(
  flag: string,
  entry: FlagEntry,
  labelWidth: number,
  cfg: ResolvedOptions,
): string {
  const label = flagLabel(flag, cfg);
  const detail = formatFlagDetail(entry);
  return detail === ""
    ? `  ${label}`
    : `  ${label.padEnd(labelWidth)}  ${detail}`;
}

/**
 * Splits a command's flags into accepted entries (no `note`) and rejected
 * entries (with a `note` explaining why the command does not accept them).
 *
 * @param combo - matrix row for one command
 * @returns accepted and rejected `[flag, entry]` pairs, in matrix order
 */
function partitionCommandFlags(combo: MatrixRow): {
  accepted: Array<readonly [string, FlagEntry]>;
  rejected: Array<readonly [string, FlagEntry]>;
} {
  const accepted: Array<readonly [string, FlagEntry]> = [];
  const rejected: Array<readonly [string, FlagEntry]> = [];
  for (const [flag, entry] of Object.entries(combo.flags)) {
    if (entry === undefined) continue;
    const pair = [flag, entry] as const;
    if (entry.note === undefined) {
      accepted.push(pair);
    } else {
      rejected.push(pair);
    }
  }
  return { accepted, rejected };
}

/**
 * Maximum `flagLabel` length across one command's flags — used to align
 * the description column.
 *
 * @param combo - matrix row for one command
 * @param cfg - resolved domain options
 * @returns column width, or 0 when the command has no flags
 */
function flagColumnWidth(combo: MatrixRow, cfg: ResolvedOptions): number {
  let width = 0;
  for (const [flag, entry] of Object.entries(combo.flags)) {
    if (entry === undefined) continue;
    width = Math.max(width, flagLabel(flag, cfg).length);
  }
  return width;
}

/**
 * Global help: usage, built-in rows, and every row in the matrix with its
 * one-line description.
 *
 * @param cfg - resolved domain options
 * @returns the complete global help text
 */
function generateGlobalHelp(cfg: ResolvedOptions): string {
  const rowWidth = Math.max(
    ROW_COLUMN_MIN,
    ...cfg.builtins.map(([name]) => name.length),
    ...Object.keys(cfg.matrix).map((name) => name.length),
  );

  const lines: string[] = [
    cfg.title,
    "",
    "Usage:",
    `  ${cfg.binary} <${cfg.rowNoun}> [${cfg.optionsLabel}]`,
    `  ${cfg.binary} <${cfg.rowNoun}> --help`,
    `  ${cfg.binary} help [<${cfg.rowNoun}> | --<flag>]`,
    "",
    `${cfg.rowLabel}:`,
  ];

  for (const [name, description] of cfg.builtins) {
    lines.push(`  ${name.padEnd(rowWidth)}  ${description}`);
  }
  for (const [name, combo] of Object.entries(cfg.matrix)) {
    if (combo === undefined) continue;
    lines.push(`  ${name.padEnd(rowWidth)}  ${combo.description}`);
  }
  return lines.join("\n");
}

/**
 * Generates help text for all commands or for one command.
 *
 * - `generateCommandHelp()` → global help (`zhi-cli --help`, `zhi-cli help`)
 * - `generateCommandHelp("ts-scan")` → command help
 *   (`zhi-cli ts-scan --help`, `zhi-cli help ts-scan`)
 * - `generateCommandHelp("init", AI_HELP_OPTIONS)` → `zhi-ai` action help
 *
 * Unknown command names return a `No help found ...` message rather than
 * throwing (help is a helper, not a validator).
 *
 * @param command - optional command base name
 * @param options - optional domain overrides (defaults to `zhi-cli`)
 * @returns the help text (always ends without a trailing newline)
 */
export function generateCommandHelp(
  command?: string,
  options?: HelpDomainOptions,
): string {
  const cfg = resolveOptions(options);
  if (command === undefined || command === "help") {
    return generateGlobalHelp(cfg);
  }

  const combo = cfg.matrix[command];
  if (combo === undefined) {
    return `No help found for ${cfg.rowNoun} "${command}".`;
  }

  const { accepted, rejected } = partitionCommandFlags(combo);
  const width = Math.max(flagColumnWidth(combo, cfg), 1);

  const lines: string[] = [
    `${cfg.binary} ${command} [${cfg.optionsLabel}]`,
    "",
    combo.description,
    "",
    "Flags:",
  ];
  if (accepted.length === 0) {
    lines.push("  (none)");
  } else {
    for (const [flag, entry] of accepted) {
      lines.push(formatFlagLine(flag, entry, width, cfg));
    }
  }

  if (rejected.length > 0) {
    lines.push("");
    lines.push(`Not accepted by ${command}:`);
    for (const [flag, entry] of rejected) {
      lines.push(formatFlagLine(flag, entry, width, cfg));
    }
  }
  return lines.join("\n");
}

/**
 * Generates help text for one flag.
 *
 * - `generateFlagHelp("--folder")` → every command that accepts or
 *   rejects the flag (domain-wide)
 * - `generateFlagHelp("--file", "ts-scan")` → only that command's entry
 *
 * A leading `--` is optional. Returns a `No help found ...` message when
 * the flag (or command) has no entry in the matrix.
 *
 * @param flag - flag name, with or without leading `--`
 * @param command - optional command base name to scope the result
 * @param options - optional domain overrides (defaults to `zhi-cli`)
 * @returns the help text (always ends without a trailing newline)
 */
export function generateFlagHelp(
  flag: string,
  command?: string,
  options?: HelpDomainOptions,
): string {
  const cfg = resolveOptions(options);
  const name = flag.trim().replace(/^--?/, "");
  const label = flagLabel(name, cfg);

  if (command !== undefined) {
    const combo = cfg.matrix[command];
    if (combo === undefined) {
      return `No help found for ${cfg.rowNoun} "${command}".`;
    }
    const entry = combo.flags[name];
    if (entry === undefined) {
      return `Flag "--${name}" is not listed for ${cfg.rowNoun} "${command}".`;
    }
    const status =
      entry.note === undefined
        ? `accepted by ${command}`
        : `not accepted by ${command}`;
    return [
      `${label} — ${cfg.binary} ${command}`,
      "",
      `  ${formatFlagDetail(entry)}`,
      "",
      `  Status: ${status}`,
    ].join("\n");
  }

  const rows: Array<readonly [string, FlagEntry]> = [];
  for (const [cmd, combo] of Object.entries(cfg.matrix)) {
    if (combo === undefined) continue;
    const entry = combo.flags[name];
    if (entry !== undefined) rows.push([cmd, entry]);
  }
  if (rows.length === 0) {
    return `No help found for flag "--${name}".`;
  }

  const accepted = rows.filter(([, entry]) => entry.note === undefined);
  const rejected = rows.filter(([, entry]) => entry.note !== undefined);
  const width = Math.max(ROW_COLUMN_MIN, ...rows.map(([cmd]) => cmd.length));

  const placeholder = valuePlaceholder(name, cfg);
  const type =
    placeholder === undefined
      ? "boolean (takes no value)"
      : `value (${placeholder})`;

  const lines: string[] = [
    placeholder === undefined ? `--${name}` : `--${name} ${placeholder}`,
    `Type: ${type}`,
  ];

  if (accepted.length > 0) {
    lines.push("", "Accepted by:");
    for (const [cmd, entry] of accepted) {
      lines.push(`  ${cmd.padEnd(width)}  ${formatFlagDetail(entry)}`);
    }
  }
  if (rejected.length > 0) {
    lines.push("", "Not accepted by:");
    for (const [cmd, entry] of rejected) {
      lines.push(`  ${cmd.padEnd(width)}  ${formatFlagDetail(entry)}`);
    }
  }
  return lines.join("\n");
}

