/**
 * Constants for `zhi-cli create-flag` — scaffold paths and placeholder
 * templates. See docs/id/cli/proposals/commands/create-flag.md.
 *
 * Every path/content template in `CREATE_FLAG_SCAFFOLD` is rendered by the
 * handler with `CREATE_FLAG_NAME_TOKEN` and `CREATE_FLAG_DOMAIN_TOKEN`
 * replaced by the `--name` and `--domain` values.
 */

/** Token replaced with the flag base name (without `--`) at render time. */
export const CREATE_FLAG_NAME_TOKEN: string = "__NAME__";

/** Token replaced with the target domain at render time. */
export const CREATE_FLAG_DOMAIN_TOKEN: string = "__DOMAIN__";

/**
 * Project-relative files scaffolded by `zhi-cli create-flag`, paired with
 * their initial content. Keeping paths and content together here makes the
 * `--domain`/`--name` layout the single source of truth for the handler.
 */
export const CREATE_FLAG_SCAFFOLD: readonly {
  readonly path: string;
  readonly content: string;
}[] = [
  {
    path: "src/__DOMAIN__/functions/flags/__NAME__.ts",
    content:
      `/**\n` +
      ` * __NAME__ flag — see docs/id/__DOMAIN__/proposals/flags/__NAME__.md.\n` +
      ` *\n` +
      ` * Reserved placeholder. Implementation currently lives in\n` +
      ` * src/__DOMAIN__/functions/flags/__NAME__.ts. Split out into a dedicated\n` +
      ` * module when this flag needs its own behaviour beyond inline\n` +
      ` * handling.\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__DOMAIN__/constants/flags/__NAME__.ts",
    content:
      `/**\n` +
      ` * constants module for the __NAME__ flag — reserved placeholder\n` +
      ` * (docs/id/__DOMAIN__/proposals/src-structure.md §2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__DOMAIN__/types/flags/__NAME__.ts",
    content:
      `/**\n` +
      ` * types module for the __NAME__ flag — reserved placeholder\n` +
      ` * (docs/id/__DOMAIN__/proposals/src-structure.md §2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "docs/id/__DOMAIN__/proposals/flags/__NAME__.md",
    content:
      `# Proposal: \`--__NAME__\`\n` +
      `\n` +
      `> Status: **PROPOSAL** — belum diimplementasikan.\n`,
  },
];
