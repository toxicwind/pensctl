// src/commands/add.ts
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { PEN_ROOT, generateIgnore } from "../root.ts";
export default function (args: string[]): number {
  const p = args[0];
  if (!p) { console.error("usage: pensctl add <pen>"); return 2; }
  mkdirSync(join(PEN_ROOT, p), { recursive: true });
  generateIgnore();
  console.log(`added pen '${p}'`);
  return 0;
}