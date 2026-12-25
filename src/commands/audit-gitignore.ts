#!/usr/bin/env bun
/**
 * src/commands/audit-gitignore.ts — pens-wide .gitignore audit tool.
 *
 * Walks the pens tree, finds every .gitignore, and reports which ones are
 * missing the standard pollution entries (.venv/, node_modules/, __pycache__/,
 * dist/, build/, .cache/, target/, blobs/, sessions/). Those dirs are what
 * pollute ffs/grep/find across the estate.
 *
 * Outputs:
 *   default  — human table: path | missing entries
 *   --json   — full JSON array of tuples [{ path, content, missing }] with the
 *              COMPLETE .gitignore content (JSON-escaped, never truncated).
 *   --fix    — append the missing standard entries to each gitignore (idempotent).
 *
 * Usage:
 *   pensctl audit-gitignore [--json] [--fix] [--root /home/toxic/pens]
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import type { Dirent } from "node:fs";
import { join, relative } from "node:path";
import { PEN_ROOT } from "../root.ts";

/** Standard pollution dirs every repo should ignore. */
const STANDARD = [
  ".venv/",
  "venv/",
  "node_modules/",
  "__pycache__/",
  "dist/",
  "build/",
  ".cache/",
  "target/",
  "blobs/",
  "sessions/",
  ".next/",
  ".turbo/",
];

/** Dir names we never descend into (avoid walking vendored/ignored trees). */
const PRUNE: Record<string, true> = {
  ".git": true,
  "node_modules": true,
  ".venv": true,
  "venv": true,
  "__pycache__": true,
  "dist": true,
  "build": true,
  ".cache": true,
  "target": true,
  "blobs": true,
  "sessions": true,
  ".next": true,
  ".turbo": true,
  "vendor": true,
  "archive": true,
  "backups": true,
  "logs": true,
};

interface GitignoreEntry {
  path: string;      // absolute path to the .gitignore
  content: string;   // FULL file content (never truncated)
  missing: string[]; // standard entries absent from this file
}

function walk(dir: string, out: string[]): void {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of entries) {
    if (PRUNE[e.name]) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      walk(full, out);
    } else if (e.name === ".gitignore") {
      out.push(full);
    }
  }
}

function missingEntries(content: string): string[] {
  const lines = new Set(content.split(/\r?\n/).map((l) => l.trim()).filter(Boolean));
  return STANDARD.filter((s) => !lines.has(s) && !lines.has(s.replace(/\/$/, "")));
}

function audit(root: string): GitignoreEntry[] {
  const files: string[] = [];
  walk(root, files);
  files.sort();
  return files.map((p) => {
    const content = readFileSync(p, "utf8");
    return { path: p, content, missing: missingEntries(content) };
  });
}
export { audit };

function fix(entries: GitignoreEntry[]): number {
  let fixed = 0;
  for (const e of entries) {
    if (e.missing.length === 0) continue;
    const sep2 = e.content.endsWith("\n") ? "" : "\n";
    const add = e.missing.map((m) => `# pensctl audit-gitignore --fix (standard pollution)\n${m}`).join("\n");
    writeFileSync(e.path, `${e.content}${sep2}${add}\n`, "utf8");
    fixed++;
  }
  return fixed;
}

export default async function (args: string[]): Promise<number> {
  const json = args.includes("--json");
  const doFix = args.includes("--fix");
  const rootIdx = args.indexOf("--root");
  const root = rootIdx >= 0 && args[rootIdx + 1] ? args[rootIdx + 1] : PEN_ROOT;

  if (!existsSync(root)) {
    console.error(`audit-gitignore: root not found: ${root}`);
    return 2;
  }

  const entries = audit(root);
  const dirty = entries.filter((e) => e.missing.length > 0);

  if (json) {
    // Proper JSON: full content, JSON-escaped, never truncated — pipe to jq.
    process.stdout.write(JSON.stringify(entries, null, 2) + "\n");
  } else {
    console.log(`audit-gitignore: ${entries.length} .gitignore files under ${root}`);
    console.log(`  ${dirty.length} missing standard pollution entries\n`);
    for (const e of dirty) {
      const rel = relative(root, e.path);
      console.log(`  ${rel}`);
      for (const m of e.missing) console.log(`      - ${m}`);
    }
    if (dirty.length === 0) console.log("  all clean ✓");
  }

  if (doFix) {
    const n = fix(dirty);
    console.log(`\nfix: appended standard entries to ${n} file(s)`);
  }

  return 0;
}