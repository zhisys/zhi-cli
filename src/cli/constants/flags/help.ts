/**
 * Constants for the `help` flag — see docs/id/cli/proposals/flags/help.md.
 *
 * `help` is the long flag (`--help`); `-h` is its short alias. `help` is
 * also a built-in subcommand (`zhi-cli help [<command> | --<flag>]`).
 * Both token forms are handled by `functions/flags/help.ts`.
 */

/** Flag tokens that request help, accepted before or after a command. */
export const HELP_FLAG_TOKENS = ["--help", "-h"] as const;

/** Built-in subcommand that only prints help. */
export const HELP_SUBCOMMAND = "help" as const;
