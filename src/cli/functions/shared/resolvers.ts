import {
  COMMAND_HANDLER_EXPORTS,
} from "../../constants/shared/command-handler-exports.js";
import type { CommandBaseName } from "../../constants/shared/commands.js";
import { MODULES } from "../../constants/shared/modules.js";
import { IMPLEMENTED_FLAGS, VALUE_FLAGS } from "../../constants/shared/flags.js";
import type { ImplementedFlag, ValueFlag } from "../../constants/shared/flags.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";

export type Handler = (a: readonly string[]) => Promise<ExitCode>;

/**
 * Resolve a subcommand to its handler: pull the module from the static
 * table in `constants/shared/modules.ts`, read the handler export name
 * from `COMMAND_HANDLER_EXPORTS`, and look it up on the module.
 * Returns `undefined` when the command is unknown.
 */
export function resolveHandler(command: string): Handler | undefined {
  const exportName = (
    COMMAND_HANDLER_EXPORTS as Record<string, string>
  )[command];
  if (exportName === undefined) {
    return undefined;
  }
  const mod = MODULES[command as CommandBaseName] as
    | Record<string, unknown>
    | undefined;
  if (mod === undefined) return undefined;
  const handler = mod[exportName] as Handler | undefined;
  return typeof handler === "function" ? handler : undefined;
}

// ---------------------------------------------------------------------------
// Flag resolver — data-driven argument parsing (constants/shared/flags.ts)
// ---------------------------------------------------------------------------

/**
 * Result of `resolverFlags()`:
 * - `bool`   — every boolean flag in `IMPLEMENTED_FLAGS`; `true` when the
 *   flag was present, `false` when absent (always present as a key).
 * - `values` — value flags from `VALUE_FLAGS`; `string | undefined`,
 *   `undefined` when the flag was not given.
 * - `unknown` — every token the resolver did not recognize (flag or
 *   positional), so the caller can return `USAGE` (2).
 *
 * The resolver is driven by `IMPLEMENTED_FLAGS`/`VALUE_FLAGS`
 * (`constants/shared/flags.ts`), so a subcommand can reuse it for its
 * whole argument surface and still keep its own per-flag semantics
 * (defaults, mutual exclusion, empty-value handling) on top.
 */
export interface ParsedFlags {
  readonly bool: { readonly [flag in ImplementedFlag]: boolean };
  /**
   * Value flags from `VALUE_FLAGS`; `undefined` when the flag was not
   * given. All keys are always present (mapped type over `ValueFlag`),
   * so callers can access `values.folder` without an `in` check.
   */
  readonly values: { readonly [K in ValueFlag]: string | undefined };
  readonly unknown: readonly string[];
}

/**
 * Default values for value flags when the flag appears without a value
 * (e.g. `--folder` → `"src"`). Matches the per-command behaviour in
 * `parseAuditFunctionsArgs` (`ts-functions.ts`, §4a / folder.md §5.1).
 */
const VALUE_FLAG_DEFAULTS: { readonly [flag in ValueFlag]: string | undefined } = {
  file: undefined,
  folder: "src",
  limit: undefined,
  name: undefined,
  domain: undefined,
};

/**
 * Parse `args` into boolean + value + unknown flags, using the flag
 * registry from `constants/shared/flags.ts` (`IMPLEMENTED_FLAGS`,
 * `VALUE_FLAGS`) as the single source of truth for which flags exist
 * and whether they take a value.
 *
 * Value-flag forms (both accepted, `=` form takes precedence):
 * - `--<value>=v`   single-token, `=`-separated — value = everything
 *                  after the first `=` in the token. Shell strips
 *                  quotes, so the CLI always sees the bare value.
 *                  Example: `--name=test`, `--limit=1`, `--folder=src`.
 * - `--<value> v`   two-token (legacy, still supported) — value = the
 *                  next token; must not start with `-` and must not be
 *                  empty (explicit empty is `unknown` → USAGE).
 * - `--<value>`     bare (no `=`, no next-token value) →
 *                  `VALUE_FLAG_DEFAULTS[<value>]`
 *                  (`"src"` for `--folder`; `undefined` otherwise).
 *
 * Boolean flags:
 * - `--<bool>`      → `bool[<bool>] = true`
 *
 * Anything else → `unknown` (caller �� `USAGE`, exit 2).
 */
export function resolverFlags(args: readonly string[]): ParsedFlags {
  const bool = {} as { [flag in ImplementedFlag]: boolean };
  for (const f of IMPLEMENTED_FLAGS) bool[f] = false;
  const values: { [flag in ValueFlag]: string | undefined } = {
    file: undefined,
    folder: undefined,
    limit: undefined,
    name: undefined,
    domain: undefined,
  };
  const unknown: string[] = [];

  let i = 0;
  while (i < args.length) {
    const arg = args[i] as string;

    // ── Single-token `=` form: --flag=value ────────────────────────────
    // Strip the leading `--` and split on the first `=`.
    if (arg.startsWith("--")) {
      const eqIdx = arg.indexOf("=");
      if (eqIdx !== -1) {
        const rawName = arg.slice(2, eqIdx); // flag name (between -- and =)
        const val = arg.slice(eqIdx + 1);    // value (everything after =)
        if ((VALUE_FLAGS as readonly string[]).includes(rawName)) {
          const flag = rawName as ValueFlag;
          if (val === "") {
            // Explicit empty value (`--folder=""`) is a usage error, not a default.
            unknown.push(arg);
            i += 1;
            continue;
          }
          values[flag] = val;
          i += 1;
          continue;
        }
        // `--unknown=value` → unknown (falls through)
      }
    }

    // ── Bare `--flag` form (bool, value, or unknown) ──────────────────
    const name = arg.startsWith("--") ? arg.slice(2) : undefined;

    if (name !== undefined && (VALUE_FLAGS as readonly string[]).includes(name)) {
      // Two-token form: --flag value  (legacy, still supported)
      const flag = name as ValueFlag;
      const next = i + 1 < args.length ? (args[i + 1] as string) : undefined;
      if (next === undefined || next.startsWith("-")) {
        values[flag] = VALUE_FLAG_DEFAULTS[flag] ?? undefined;
        i += 1;
      } else if (next === "") {
        // Explicit empty value (`--folder ""`) is a usage error, not a default.
        unknown.push(arg, next);
        i += 2;
      } else {
        values[flag] = next;
        i += 2;
      }
    } else if (name !== undefined && (IMPLEMENTED_FLAGS as readonly string[]).includes(name)) {
      bool[name as ImplementedFlag] = true;
      i += 1;
    } else {
      unknown.push(arg);
      i += 1;
    }
  }

  return { bool, values, unknown };
}
