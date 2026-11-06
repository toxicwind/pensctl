// src/commands/list.ts
import { pens, isGit } from "../root.ts";
export default function (_args: string[]): number {
  console.log(`pens in ${process.env.PENS_ROOT ?? "/home/toxic/pens"}:`);
  for (const p of pens()) {
    const kind = isGit(p) ? "git-superproject" : "local-dir";
    console.log(`  ${p.padEnd(14)} ${kind}`);
  }
  return 0;
}