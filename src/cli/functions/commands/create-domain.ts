/**
 * Handler for `zhi-cli create-domain` — scaffold a new domain.
 * See docs/id/cli/proposals/commands/create-domain.md.
 */

import fs from "node:fs";
import path from "node:path";

import {
  CREATE_DOMAIN_FOLDERS,
  CREATE_DOMAIN_NAME_TOKEN,
  CREATE_DOMAIN_PROPOSAL_CONTENT,
  CREATE_DOMAIN_PROPOSAL_PATH,
  CREATE_DOMAIN_SCAFFOLD,
} from "../../constants/commands/create-domain.js";
import { DOMAINS } from "../../constants/shared/domains.js";
import { ExitCode } from "../../constants/shared/exit-codes.js";
import { appendDomain, readDomains } from "../shared/domains.js";
import { findProjectRoot } from "../shared/ensure-zhi-dir.js";
import { saveTextFile } from "../flags/print.js";
import { saveJsonFile } from "../flags/save.js";
import { resolverFlags } from "../shared/resolvers.js";
import type {
  CreateDomainFlags,
  CreateDomainJsonOutput,
} from "../../types/commands/create-domain.js";

const NAME_RE = /^[a-z][a-z0-9-]{0,63}$/;

function parseCreateDomainArgs(
  argv: readonly string[],
): CreateDomainFlags {
  const parsed = resolverFlags(argv);
  return {
    name: parsed.values.name,
    print: parsed.bool.print,
    json: parsed.bool.json,
    save: parsed.bool.save,
    unknown: [...parsed.unknown],
  };
}

function writeFile(
  root: string,
  relPath: string,
  content: string,
): { status: "created" | "error"; detail: string } {
  const abs = path.join(root, relPath);
  try {
    const dir = path.dirname(abs);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
    return { status: "created", detail: relPath };
  } catch (err) {
    return {
      status: "error",
      detail: `could not write ${relPath}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
}

function formatCreateDomainText(
  name: string,
  created: readonly string[],
): string {
  const lines = created.map((file) => `  [created] ${file}`);
  lines.push("-".repeat(40));
  lines.push(`  ${created.length} created`);
  lines.push(`zhi-cli create-domain "${name}": done.`);
  return lines.join("\n") + "\n";
}

export async function createDomainHandle(
  argv: readonly string[],
): Promise<ExitCode> {
  const flags = parseCreateDomainArgs(argv);

  if (flags.unknown.length > 0) {
    console.error(
      `[zhi create-domain] Unknown option(s): ${flags.unknown.join(", ")}` +
        `\n  Usage: zhi-cli create-domain --name <n> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  const name = flags.name;
  if (name === undefined) {
    console.error(
      `[zhi create-domain] Missing required flag: --name <n>` +
        `\n  Usage: zhi-cli create-domain --name <n> [--print] [--json] [--save]`,
    );
    return ExitCode.USAGE;
  }

  if (!NAME_RE.test(name)) {
    console.error(
      `[zhi create-domain] Invalid --name "${name}" — must match ${NAME_RE.source}`,
    );
    return ExitCode.USAGE;
  }

  const root = findProjectRoot();
  if (root === undefined) {
    console.error("[zhi create-domain] No project root found");
    return ExitCode.FAIL;
  }

  if (readDomains(root).includes(name)) {
    console.error(
      `[zhi create-domain] Domain "${name}" is already registered in DOMAINS`,
    );
    return ExitCode.FAIL;
  }

  const domainDir = path.join(root, "src", name);
  if (fs.existsSync(domainDir)) {
    console.error(
      `[zhi create-domain] src/${name}/ already exists — nothing to scaffold`,
    );
    return ExitCode.FAIL;
  }

  const files = CREATE_DOMAIN_SCAFFOLD.map((entry) => [
    entry.path.replaceAll(CREATE_DOMAIN_NAME_TOKEN, name),
    entry.content.replaceAll(CREATE_DOMAIN_NAME_TOKEN, name),
  ] as const);
  const proposalPath = CREATE_DOMAIN_PROPOSAL_PATH.replaceAll(
    CREATE_DOMAIN_NAME_TOKEN,
    name,
  );
  const proposalContent = CREATE_DOMAIN_PROPOSAL_CONTENT.replaceAll(
    CREATE_DOMAIN_NAME_TOKEN,
    name,
  );

  try {
    for (const folder of CREATE_DOMAIN_FOLDERS) {
      fs.mkdirSync(path.join(domainDir, folder), { recursive: true });
    }
  } catch (err) {
    console.error(
      `[zhi create-domain] could not create src/${name}/: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
    return ExitCode.FAIL;
  }

  const created: string[] = [];
  for (const [relPath, content] of files) {
    const result = writeFile(root, relPath, content);
    if (result.status === "error") {
      console.error(`[zhi create-domain] ${result.detail}`);
      return ExitCode.FAIL;
    }
    created.push(result.detail);
  }

  const proposalResult = writeFile(root, proposalPath, proposalContent);
  if (proposalResult.status === "error") {
    console.error(`[zhi create-domain] ${proposalResult.detail}`);
    return ExitCode.FAIL;
  }
  created.push(proposalResult.detail);

  const domainResult = appendDomain(root, name);
  if (domainResult.status === "error") {
    console.error(`[zhi create-domain] ${domainResult.detail}`);
    return ExitCode.FAIL;
  }
  created.push(`src/cli/constants/shared/domains.ts (DOMAINS += "${name}")`);

  const output: CreateDomainJsonOutput = { domain: name, created };
  if (flags.json) {
    console.log(JSON.stringify(output));
  } else if (flags.print) {
    process.stdout.write(formatCreateDomainText(name, created));
  } else {
    for (const file of created) console.log(`  [created] ${file}`);
    console.log("-".repeat(40));
    console.log(
      `  ${created.length} created · DOMAINS: ${[...DOMAINS, name].join(", ")}`,
    );
    console.log(`zhi-cli create-domain "${name}": done.`);
  }

  if (flags.save) {
    const saved = flags.json
      ? saveJsonFile("create-domain.json", output)
      : saveTextFile(
          "create-domain.txt",
          formatCreateDomainText(name, created),
        );
    if (saved === undefined) {
      console.error("[zhi create-domain] no project root; nothing saved to .output/");
      return ExitCode.FAIL;
    }
    console.error(`[zhi create-domain] saved ${saved}`);
  }

  return ExitCode.OK;
}
