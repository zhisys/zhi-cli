import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { auditFile, extractFunctions } from "../dist/cli/functions/shared/audit-rules.js";
import { extractSymbols } from "../dist/cli/functions/commands/ts-scan.js";
import { parseFlags } from "../dist/cli/functions/shared/parse-flags.js";
import { resolverFlags } from "../dist/cli/functions/shared/resolvers.js";
import { runInit } from "../dist/cli/functions/commands/init.js";

test("extractFunctions: adjacent one-line functions stay separate", () => {
  const src = [
    "export function a() { return 1; }",
    "export function b() { return 2; }",
    "export function c()",
    "{",
    "  return 3;",
    "}",
  ].join("\n");
  const fns = extractFunctions(src);
  assert.deepEqual(
    fns.map((f) => [f.name, f.startLine, f.endLine]),
    [
      ["a", 1, 1],
      ["b", 2, 2],
      ["c", 3, 6],
    ],
  );
});

test("auditFile: correct JSDoc passes, unrelated earlier comment is not borrowed", () => {
  const src = [
    "/**",
    " * @param a - x",
    " * @returns sum",
    " */",
    "export function add(a: number): number {",
    "  return a;",
    "}",
    "",
    "export function undocumented(a: number): number {",
    "  return a;",
    "}",
    "",
    "/**",
    " * doc without tags",
    " */",
    "export function next(a: number): number {",
    "  return a;",
    "}",
  ].join("\n");
  const report = auditFile("src/x.ts", src);
  assert.ok(report !== null);
  const add = report.functions.find((f) => f.name === "add");
  const undocumented = report.functions.find((f) => f.name === "undocumented");
  const next = report.functions.find((f) => f.name === "next");
  assert.ok(add !== undefined && undocumented !== undefined && next !== undefined);
  assert.deepEqual(
    (add.details ?? []).filter((d) => d.rule.startsWith("jsdoc")),
    [],
  );
  assert.ok(
    (undocumented.details ?? []).some((d) => d.rule === "jsdoc") &&
      (undocumented.details ?? []).some((d) => d.rule === "jsdoc-tags"),
  );
  assert.ok(
    !(next.details ?? []).some((d) => d.rule === "jsdoc") &&
      (next.details ?? []).some((d) => d.rule === "jsdoc-tags"),
  );
});

test("parseFlags: version/help, unknown flags, first positional", () => {
  assert.equal(parseFlags(["--version"]).command, "version");
  assert.equal(parseFlags(["-h"]).command, "help");
  assert.equal(parseFlags(["log", "--limit", "2"]).command, "log");
  assert.deepEqual(parseFlags(["--dry-run"]).unknown, ["--dry-run"]);
});

test("resolverFlags: explicit empty value is rejected, bare flag keeps default", () => {
  assert.deepEqual(resolverFlags(["--folder", ""]).unknown, ["--folder", ""]);
  assert.deepEqual(resolverFlags(["--folder="]).unknown, ["--folder="]);
  assert.equal(resolverFlags(["--folder"]).values.folder, "src");
  assert.equal(resolverFlags(["--folder", "lib"]).values.folder, "lib");
  assert.equal(resolverFlags(["--folder", "lib"]).unknown.length, 0);
});

test("extractSymbols agrees with extractFunctions on arrows and default exports", () => {
  const src = [
    "export default function main() {",
    "  return 1;",
    "}",
    "export const one = x => x;",
    "const two = (a) => {",
    "  return a;",
    "};",
  ].join("\n");
  const functions = extractSymbols(src, "src/x.ts").functions ?? [];
  const names = (fns) => fns.map((f) => [f.name, f.startLine, f.endLine, !!f.isArrow]);
  assert.deepEqual(names(functions), [
    ["main", 1, 3, false],
    ["one", 4, 4, true],
    ["two", 5, 7, true],
  ]);
  assert.deepEqual(names(extractFunctions(src)), names(functions));
});

test("runInit: missing gitignore patterns land inside the zhi block", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zhi-init-"));
  try {
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"tmp"}');
    const original = [
      "user-before",
      "# zhi-cli managed entries (zhi-cli init)",
      "node_modules/",
      "",
      "user-after",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(dir, ".gitignore"), original);
    runInit(dir);
    const lines = fs.readFileSync(path.join(dir, ".gitignore"), "utf8").split("\n");
    assert.equal(lines[0], "user-before");
    assert.ok(lines.includes("node_modules/"));
    assert.ok(lines.indexOf(".zhi/") > lines.indexOf("# zhi-cli managed entries (zhi-cli init)"));
    assert.ok(lines.indexOf("user-after") > lines.indexOf(".zhi/"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
