#!/usr/bin/env bun
// src/commands/de-estate.ts — remove public-unfriendly "estate" phrasing from
// READMEs across the pens product tree. "the estate" / "for the estate" /
// "the estate's" is private jargon; people reading a repo on GitHub won't know
// what it means. Rewrite it to neutral public language. Bun, no shell.
//
// Usage:
//   pensctl de-estate                     # dry-run: list what would change
//   pensctl de-estate --write             # apply edits in place
//   pensctl de-estate --write --path <gl> # restrict to a glob (e.g. ranch/products/onyx)
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { PEN_ROOT } from "../root.ts";

// Phrase replacements — only "estate" used as the org/ranch jargon, NOT proper
// product names (estate-core, estate-ops, estate-bridge …) or the word itself.
const RULE_PAIRS: [RegExp, string, string][] = [
  [/for the estate/g, "estate-jargon", "for anyone using it"],
  [/the estate's/g, "estate-jargon", "the project's"],
  [/the estate, /g, "estate-jargon", "the project, "],
  [/to the estate/g, "estate-jargon", "to the project"],
  [/the estate's `([A-Za-z0-9_-]+)`/g, "estate-jargon", "the project's `$1`"],
  [/an estate /g, "estate-jargon", "a project "],
  [/the estate(?![-_])/g, "estate-jargon", "the project"],
];

type Hit = { file: string; before: string; after: string; count: number };

const COLLECTIONS = (): string[] =>
  readdirSync(PEN_ROOT, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => join(PEN_ROOT, d.name, "products"))
    .concat([join(PEN_ROOT, "products")])
    .filter((c) => existsSync(c));

function walkReadmes(dir: string, out: string[]): void {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walkReadmes(p, out);
    else if (e.name.includes(".bak.") || e.name.endsWith(".bak")) continue; // never edit backups
    else if (/^README.*\.(md|markdown|txt)?$/i.test(e.name) || e.name.startsWith("README")) out.push(p);
  }
}

export default function (args: string[]): number {
  const write = args.includes("--write");
  const pathGlob = args.find((a) => a.startsWith("--path="))?.slice("--path=".length);
  const roots = COLLECTIONS();
  const hits: Hit[] = [];
  const files: string[] = [];
  for (const root of roots) walkReadmes(root, files);
  for (const file of files) {
    if (pathGlob && !file.includes(pathGlob)) continue;
    let text = readFileSync(file, "utf8");
    const before = text;
    for (const [re, tag, to] of RULE_PAIRS) text = text.replace(re, to);
    if (text !== before) {
      const count = countDiffs(before, text);
      hits.push({ file: relative(PEN_ROOT, file), before, after: text, count });
    }
  }

  console.log(`de-estate — root ${PEN_ROOT} ${write ? "[WRITE]" : "[dry-run]"}`);
  console.log(`scanned ${files.length} READMEs → ${hits.length} with public-facing 'estate' phrasing`);
  for (const h of hits.slice(0, 25)) console.log(`  ${h.file} (${h.count} fix)`);

  if (write) {
    let n = 0;
    for (const h of hits) { writeFileSync(join(PEN_ROOT, h.file), h.after); n++; }
    console.log(`\nwrote ${n} files.`);
  } else {
    console.log("\nDRY: pass --write to apply.");
  }
  return 0;
}

function countDiffs(a: string, b: string): number {
  let c = 0, i = 0;
  while (i < a.length) { if (a[i] !== b[i]) c++; i++; }
  return c;
}