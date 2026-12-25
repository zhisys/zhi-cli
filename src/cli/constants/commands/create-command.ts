/**
 * Constants for `zhi-cli create-command` — scaffold paths and placeholder
 * templates. See docs/id/cli/proposals/commands/create-command.md.
 *
 * Every path/content template in `CREATE_COMMAND_SCAFFOLD` is rendered by
 * the handler with the tokens below replaced by the `--name`/`--domain`
 * values (plus the derived export name, exit-code import path, and bin name).
 */

/** Token replaced with the command base name at render time. */
export const CREATE_COMMAND_NAME_TOKEN: string = "__NAME__";

/** Token replaced with the target domain at render time. */
export const CREATE_COMMAND_DOMAIN_TOKEN: string = "__DOMAIN__";

/** Token replaced with the generated handler export name at render time. */
export const CREATE_COMMAND_EXPORT_NAME_TOKEN: string = "__EXPORT_NAME__";

/** Token replaced with the domain's shared ExitCode import path. */
export const CREATE_COMMAND_EXIT_CODE_PATH_TOKEN: string = "__EXIT_CODE_PATH__";

/** Token replaced with the domain's CLI binary name (`zhi-cli` / `zhi-ai`). */
export const CREATE_COMMAND_BIN_TOKEN: string = "__BIN__";

/**
 * Project-relative files scaffolded by `zhi-cli create-command`, paired with
 * their initial content.
 */
export const CREATE_COMMAND_SCAFFOLD: readonly {
  readonly path: string;
  readonly content: string;
}[] = [
  {
    path: "src/__DOMAIN__/functions/commands/__NAME__.ts",
    content:
      `/**\n` +
      ` * __NAME__ — see docs/id/__DOMAIN__/proposals/commands/__NAME__.md.\n` +
      ` *\n` +
      ` * Reserved placeholder. Implementation currently lives in\n` +
      ` * src/__DOMAIN__/functions/commands/__NAME__.ts. Split out into a dedicated\n` +
      ` * module when this command needs its own behaviour beyond\n` +
      ` * inline handling.\n` +
      ` */\n\n` +
      `import { ExitCode } from "__EXIT_CODE_PATH__";\n\n` +
      `export async function __EXPORT_NAME__(\n` +
      `  argv: readonly string[],\n` +
      `): Promise<ExitCode> {\n` +
      `  return ExitCode.OK;\n` +
      `}\n`,
  },
  {
    path: "src/__DOMAIN__/constants/commands/__NAME__.ts",
    content:
      `/**\n` +
      ` * constants module for __NAME__ — reserved placeholder\n` +
      ` * (docs/id/__DOMAIN__/proposals/src-structure.md §2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__DOMAIN__/types/commands/__NAME__.ts",
    content:
      `/**\n` +
      ` * types module for __NAME__ — reserved placeholder\n` +
      ` * (docs/id/__DOMAIN__/proposals/src-structure.md §2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
];

/**
 * Proposal doc path for a scaffolded command. Written separately from the
 * three code modules: an existing doc is skipped, while an existing code
 * module fails the command.
 */
export const CREATE_COMMAND_PROPOSAL_PATH: string =
  "docs/id/__DOMAIN__/proposals/commands/__NAME__.md";

/** Initial proposal doc content for a scaffolded command. */
export const CREATE_COMMAND_PROPOSAL_CONTENT: string =
  `# Proposal: \`__BIN__ __NAME__\`\n` +
  `\n` +
  `> Status: **PROPOSAL** — belum diimplementasikan.\n`;
