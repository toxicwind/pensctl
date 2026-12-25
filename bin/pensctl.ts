#!/usr/bin/env bun
// bin/pensctl.ts — modular pensctl entry (replaces the monolithic bash pensctl).
// Subcommands dispatch to src/commands/*.ts modules. `publish` (= audit +
// catalogue + readme-gen + create-repo + push) is the former "pens-push"; the
// name `push` is kept as an alias. Forward; Bun/TS, no shell.
import { PEN_ROOT } from "../src/root.ts";

const cmd = process.argv[2] ?? "list";
const args = process.argv.slice(3);

async function main(): Promise<number> {
  // publish + push alias resolve to the same module
  const resolved = cmd === "push" ? "publish" : cmd;
  const mod = (await import(`../src/commands/${resolved}.ts`)).default;
  return typeof mod === "function" ? await mod(args) : 0;
}

const KNOWN = ["list", "add", "de-Pens", "fluxling", "generate-ignore", "generate-yaml", "generate-pantheon", "generate-readme", "generate-pen-readmes", "generate-all", "doctor", "publish", "push", "audit-gitignore", "serve"];

if (!KNOWN.includes(cmd)) {
  console.error(`pensctl — modular TS CLI on ${PEN_ROOT}`);
  console.error(`usage: pensctl (${KNOWN.join(" | ")})\n`);
  process.exit(2);
}

process.exit(await main());
