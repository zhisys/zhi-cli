/**
 * Constants for `zhi-cli create-domain` — scaffold paths and placeholder
 * templates for a new domain under `src/<name>/`.
 */

/** Token replaced with the domain name at render time. */
export const CREATE_DOMAIN_NAME_TOKEN: string = "__NAME__";

/** Category/segment folders created for every domain. */
export const CREATE_DOMAIN_FOLDERS: readonly string[] = [
  "constants/shared",
  "constants/commands",
  "constants/flags",
  "functions/shared",
  "functions/commands",
  "functions/flags",
  "types/shared",
  "types/commands",
  "types/flags",
];

/** Five required `constants/shared/` modules created for a new domain. */
export const CREATE_DOMAIN_SCAFFOLD: readonly {
  readonly path: string;
  readonly content: string;
}[] = [
  {
    path: "src/__NAME__/constants/shared/command-flag-matrix.ts",
    content:
      `/**\n` +
      ` * constants/shared/command-flag-matrix — placeholder domain __NAME__\n` +
      ` * (docs/id/cli/proposals/commands/create-domain.md §3.2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__NAME__/constants/shared/command-handler-exports.ts",
    content:
      `/**\n` +
      ` * constants/shared/command-handler-exports — placeholder domain __NAME__\n` +
      ` * (docs/id/cli/proposals/commands/create-domain.md §3.2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__NAME__/constants/shared/commands.ts",
    content:
      `/**\n` +
      ` * constants/shared/commands — placeholder domain __NAME__\n` +
      ` * (docs/id/cli/proposals/commands/create-domain.md §3.2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__NAME__/constants/shared/flags.ts",
    content:
      `/**\n` +
      ` * constants/shared/flags — placeholder domain __NAME__\n` +
      ` * (docs/id/cli/proposals/commands/create-domain.md §3.2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
  {
    path: "src/__NAME__/constants/shared/modules.ts",
    content:
      `/**\n` +
      ` * constants/shared/modules — placeholder domain __NAME__\n` +
      ` * (docs/id/cli/proposals/commands/create-domain.md §3.2).\n` +
      ` */\n\n` +
      `export {};\n`,
  },
];

/** Domain-level proposal stub written alongside the scaffold. */
export const CREATE_DOMAIN_PROPOSAL_PATH: string =
  "docs/id/__NAME__/proposal.md";

/** Initial domain-level proposal stub content. */
export const CREATE_DOMAIN_PROPOSAL_CONTENT: string =
  `# Proposal: domain \`__NAME__\`\n` +
  `\n` +
  `> Status: **PROPOSAL** — belum diimplementasikan.\n`;
