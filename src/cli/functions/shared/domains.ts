/**
 * Disk-backed domain registry helpers.
 *
 * `DOMAINS` is compiled into `dist/`, so a domain appended by
 * `zhi-cli create-domain` is not visible to a later CLI invocation until the
 * registry file is read from disk. These helpers keep reads/writes of that
 * file in one place.
 */

import fs from "node:fs";
import path from "node:path";

import {
  DOMAINS,
  DOMAINS_REGISTRY_PATH,
} from "../../constants/shared/domains.js";
import { findProjectRoot } from "./ensure-zhi-dir.js";

const DOMAINS_ARRAY_RE = /export const DOMAINS[^=]*=\s*\[([\s\S]*?)\]/;

/** Extracts quoted domain names from the `DOMAINS` array literal. */
export function parseDomainsSource(content: string): string[] | undefined {
  const match = content.match(DOMAINS_ARRAY_RE);
  if (match === null) return undefined;
  return [...(match[1] ?? "").matchAll(/["']([^"']+)["']/g)].map(
    (entry) => entry[1] ?? "",
  );
}

/** Reads `DOMAINS` from disk, falling back to the compiled list. */
export function readDomains(
  root: string | undefined = findProjectRoot(),
): string[] {
  if (root === undefined) return [...DOMAINS];
  try {
    const content = fs.readFileSync(
      path.join(root, DOMAINS_REGISTRY_PATH),
      "utf8",
    );
    const parsed = parseDomainsSource(content);
    if (parsed !== undefined) return [...new Set([...DOMAINS, ...parsed])];
  } catch {
    // fall through to the compiled list
  }
  return [...DOMAINS];
}

/** Appends `name` to the on-disk `DOMAINS` array (idempotent check). */
export function appendDomain(
  root: string,
  name: string,
): { status: "added" | "exists" | "error"; detail: string } {
  const filePath = path.join(root, DOMAINS_REGISTRY_PATH);
  let content: string;
  try {
    content = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    return {
      status: "error",
      detail: `could not read ${DOMAINS_REGISTRY_PATH}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }

  const match = DOMAINS_ARRAY_RE.exec(content);
  if (match === null) {
    return {
      status: "error",
      detail: `DOMAINS array not found in ${DOMAINS_REGISTRY_PATH}`,
    };
  }
  const parsed = parseDomainsSource(content) ?? [];
  if (parsed.includes(name)) {
    return { status: "exists", detail: `"${name}" already in DOMAINS` };
  }

  const eq = match[0].indexOf("=");
  const open = match[0].indexOf("[", eq);
  const close = match[0].lastIndexOf("]");
  const body = (match[1] ?? "").trim();
  const nextBody = body.length === 0 ? `"${name}"` : `${body}, "${name}"`;
  const replacement =
    match[0].slice(0, open + 1) + nextBody + match[0].slice(close);
  const updated =
    content.slice(0, match.index) +
    replacement +
    content.slice(match.index + match[0].length);

  try {
    fs.writeFileSync(filePath, updated, "utf8");
  } catch (err) {
    return {
      status: "error",
      detail: `could not write ${DOMAINS_REGISTRY_PATH}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    };
  }
  return {
    status: "added",
    detail: `added "${name}" to ${DOMAINS_REGISTRY_PATH}`,
  };
}
