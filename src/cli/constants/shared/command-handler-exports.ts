import type { CommandBaseName } from "./commands.js";

/**
 * Handler export-name lookup (string-based dispatch).
 *
 * Maps each command base name to the exported handler symbol in
 * `src/functions/commands/<module>.js`. `src/cli/index.ts` keeps a static
 * import table of every module and resolves the named export through this
 * map — so `constants/` carries no `functions/*` import (rule §4), while
 * dispatch stays centralized in `cli/`.
 *
 * The module path is intentionally NOT stored here: it is always
 * `src/functions/commands/${command}.js`, which `cli/` can derive from the
 * base name. Only the export symbol varies (e.g. `ts-scan` → `handleScanFile`).
 */
export const COMMAND_HANDLER_EXPORTS: Record<CommandBaseName, string> = {
  "create-command": "handleCreateCommand",
  "create-flag": "handleCreateFlag",
  doctor: "handleDoctor",
  init: "handleInit",
  log: "handleLog",
  "ts-functions": "handleAuditFunctions",
  "ts-scan": "handleScanFile",
  "create-domain": "createDomainHandle",
};
