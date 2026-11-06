// src/commands/doctor.ts
import { existsSync } from "node:fs";
import { join } from "node:path";
import { PEN_ROOT, sh, pens, isGit } from "../root.ts";
export default (args: string[]): number => {
  const check = args.includes("--check");
  if (existsSync(join(PEN_ROOT, ".git"))) console.log("pens root IS a git repo (pointer superproject, expected).");
  const tracked = sh(["git", "ls-files"], PEN_ROOT).out.split("\n").filter(Boolean);
  console.log(`tracked files (${tracked.length}):`);
  tracked.slice(0, 20).forEach((f) => console.log(`  ${f}`));
  if (tracked.length > 20) console.log(`  … +${tracked.length - 20} more`);
  if (check) {
    const drift = sh(["bun", join(PEN_ROOT, "toolkit", "generate-pens-yaml.ts"), "--check"], PEN_ROOT);
    if (drift.code !== 0) { console.error("fix: pensctl generate-yaml"); return drift.code; }
  }
  console.log(`pens in ${PEN_ROOT}:`);
  for (const p of pens()) console.log(`  ${p.padEnd(14)} ${isGit(p) ? "git-superproject" : "local-dir"}`);
  return 0;
};
