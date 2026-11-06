#!/usr/bin/env bun
// src/commands/fluxling.ts — drive fluxling (NL→diff readme rewrite) from pensctl.
// Collects target README/path files → sends them + a natural-language goal to the
// fluxling runner on the box (ssh → awawr-pc fluxling-run, which runs generate_diff
// + smartapply against the live rhodochrosite :25193 lane) → writes the applied diff.
//
// Usage:
//   pensctl fluxling                                     # dry-run list + goal help
//   pensctl fluxling --write --goal "replace 'the estate' with 'the project', keep estate-core"
//   pensctl fluxling --write --goal "..." --path ranch/products/onyx
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";
import { PEN_ROOT } from "../root.ts";

const SSH_HOST = process.env.FLUXLING_SSH ?? "estate";
const RUNNER = "/home/toxic/bin/fluxling-run";

// In-line fluxling python for the LOCAL-on-box path (no ssh). Reads {files,goal}
// on stdin, runs generate_diff + smartapply against the live router :25193.
const FLUXLING_PY = `
import sys, json
from fluxling.core import build_environment
from fluxling.freeinference import generate_diff, smartapply
data = json.load(sys.stdin)
files = data.get("files", {})
goal = data.get("goal", "")
try:
    env = build_environment(files)
    diff = generate_diff(env, goal)
    applied = smartapply(diff, dict(files)) if diff else None
    json.dump({"diff": diff, "applied": applied, "error": None}, sys.stdout)
except Exception as e:
    json.dump({"diff": None, "applied": None, "error": str(e)[:500]}, sys.stdout)
`;

function globFiles(root: string, out: string[], maxDepth = 6): void {
  if (maxDepth < 0) return;
  for (const e of readdirSync(root, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git" || e.name.startsWith(".")) continue;
    const p = join(root, e.name);
    if (e.isDirectory()) globFiles(p, out, maxDepth - 1);
    else if (e.name.includes(".bak.")) continue; // never .bak
    else if (/^README.*\.(md|markdown)$/i.test(e.name) || e.name === "README") out.push(p);
  }
}

export default function (args: string[]): number {
  const write = args.includes("--write");
  const pathGlob = args.find((a) => a.startsWith("--path="))?.slice("--path=".length) ?? (args.includes("--path") ? args[args.indexOf("--path") + 1] : undefined);
  const gi = args.findIndex((a) => a === "--goal");
  const goal = (gi >= 0 ? args[gi + 1] : undefined) ?? (args.find((a) => a.startsWith("--goal="))?.slice("--goal=".length) ?? "");
  if (!goal) {
    console.error("usage: pensctl fluxling --goal \"rewrite ...\" [--write] [--path=<substr>]");
    return 2;
  }

  const files: string[] = [];
  globFiles(PEN_ROOT, files);
  const targets = pathGlob ? files.filter((f) => f.includes(pathGlob)) : files;
  if (!targets.length) { console.log("no README targets matched"); return 0; }

  // Build the files→content map for the runner.
  const filesMap: Record<string, string> = {};
  for (const f of targets.slice(0, 30)) filesMap["pens/" + relative(PEN_ROOT, f)] = readFileSync(f, "utf8");

  const payload = JSON.stringify({ files: filesMap, goal });
  const localBox = existsSync("/home/toxic/fluxling-venv/bin/python") && existsSync(RUNNER);
  console.log(`fluxling → ${localBox ? "local:" + RUNNER : SSH_HOST + ":" + RUNNER} (${targets.length} files) ${write ? "[WRITE]" : "[dry-run]"}`);
  console.log(`goal: ${goal}`);

  // Local-on-box (awawr-pc): invoke the venv python in-place — NO ssh-to-self.
  // Remote (dev Windows box): tunnel the payload to the box over ssh.
  const r = localBox
    ? spawnSync("/home/toxic/fluxling-venv/bin/python", ["-c", FLUXLING_PY], { cwd: PEN_ROOT, input: payload, encoding: "utf8", timeout: 120_000 })
    : spawnSync("ssh", ["-o", "BatchMode=yes", SSH_HOST, `cat > /tmp/fluxling-in.json && bash ${RUNNER} < /tmp/fluxling-in.json`], {
        cwd: PEN_ROOT, input: payload, encoding: "utf8", timeout: 120_000,
      });
  const out = r.stdout + "\n" + String(r.stderr ?? "");
  const m = out.match(/\{.*\}/s);
  if (!m) { console.error("fluxling runner produced no JSON:\n" + out.slice(0, 500)); return 1; }
  let res: { diff?: string; applied?: Record<string, string>; error?: string | null };
  try { res = JSON.parse(m[0]); } catch { console.error("bad JSON from runner"); return 1; }
  if (res.error) { console.error("fluxling error:", res.error); return 1; }

  if (write && res.applied) {
    for (const [rel, content] of Object.entries(res.applied)) {
      const abs = join(PEN_ROOT, rel.replace(/^pens\//, ""));
      writeFileSync(abs, content);
      console.log(`  wrote ${rel}`);
    }
    console.log(`applied ${Object.keys(res.applied).length} files.`);
  } else {
    console.log("\nDIFF (would apply with --write):");
    console.log((res.diff ?? "").slice(0, 1500));
  }
  return 0;
}