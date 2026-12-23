/**
 * Limits for `zhi-cli log` command history — see docs/id/cli/proposals/commands/log.md.
 */

/** Maximum number of entries kept in `.zhi/log.json` (oldest dropped first). */
export const LOG_MAX_ENTRIES = 500;

/** Default number of entries shown by `zhi-cli log` when no `--limit` is given. */
export const LOG_DEFAULT_LIMIT = 50;
