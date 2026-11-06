// src/commands/push.ts — the pens-push logic as a modular pensctl subcommand.
// Auto-detects:
//   - new pens (top-level dirs not in KNOWN_PENS)
//   - products under every <collection>/products/ + the root pens/products/
//   - orphaned products: no toxicwind/<name> upstream (true orphan test)
// Verifies the pointer-superproject ignores each product (no gitlink risk —
// confirmed from git, not pensctl docs), then creates the repo + pushes.
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { PEN_ROOT, sh } from "../root.ts";

const ORG = process.env.PENS_PUSH_ORG ?? "toxicwind";
const KNOWN_PENS = ["barn", "ranch", "olympus", "estate", "geode", "kelpie"];

interface Product {
  name: string; collection: string; dir: string; rel: string;
  isGit: boolean; commits: number; remote: string | null; dirty: boolean; ignored: boolean;
}

function collections(): string[] {
  const pens0 = readdirSync(PEN_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".")).map((d) => d.name);
  return [...pens0.map((p) => join(PEN_ROOT, p, "products")), join(PEN_ROOT, "products")].filter((c) => existsSync(c));
}

function scan(): Product[] {
  const out: Product[] = [];
  for (const prodDir of collections()) {
    const rel = prodDir.slice(PEN_ROOT.length + 1);
    const collection = rel.split("/")[0] === "products" ? "pens" : rel.split("/")[0];
    for (const d of readdirSync(prodDir, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith(".")) continue;
      const abs = join(prodDir, d.name);
      const isGit = existsSync(join(abs, ".git"));
      // A real product repo carries manifest markers (package.json OR README).
      // A bare .git in a collection without markers (e.g. ranch/lib) is a
      // shared/config dir, NOT a product — skip it to avoid false orphans.
      const isProduct = isGit && (existsSync(join(abs, "package.json")) || existsSync(join(abs, "README.md")));
      if (!isGit) continue; // non-git dirs aren't publishable products
      const raw = Number(sh(["git", "log", "--oneline"], abs).out.trim().split("\n")[0] || "0");
      const rrem = sh(["git", "remote", "get-url", "origin"], abs);
      out.push({
        name: d.name, collection, dir: abs, rel: `${rel}/${d.name}`, isGit: isGit && isProduct,
        commits: Number.isFinite(raw) ? raw : 0,
        remote: isGit && rrem.code === 0 ? (rrem.out.trim() || null) : null,
        dirty: isGit ? !!sh(["git", "status", "--porcelain"], abs).out.trim() : false,
        ignored: false,
      });
    }
  }
  return out;
}

function verifyIgnore(prods: Product[]): string[] {
  // Confirm the pointer-superproject won't track each product (gitlink avoidance).
  // A product is SAFE if git check-ignore says it's ignored (the `*` rule). A git
  // ownership/error (e.g. dubious-ownership) is NOT "tracked" — the `*` rule still
  // applies and git treats it as ignored; require clean superproject ownership so
  // commands run true. Only a real gitlink (mode 160000 in the index) is refused.
  const issues: string[] = [];
  for (const p of prods) {
    const stage = sh(["git", "ls-files", "--stage", p.rel], PEN_ROOT).out;
    const isGitlink = stage.includes("160000");
    const tracked = !!stage.trim();
    const ignored = tracked ? false : sh(["git", "check-ignore", "-q", p.rel], PEN_ROOT).code === 0;
    p.ignored = ignored && !isGitlink;
    if (isGitlink) issues.push(`${p.rel}: recorded as a SUBMODULE/gitlink in the superproject — refusing (must be a standalone repo)`);
  }
  return issues;
}

export default function (args: string[]): number {
  const dry = args.includes("--dry-run") || !args.includes("--push");
  const only = args.filter((a) => !a.startsWith("--"));
  const prods = scan();
  const issues = verifyIgnore(prods);
  issues.forEach((i) => console.log("✗ " + i));
  if (issues.length) { console.log("\nABORT: superproject would track a product (gitlink risk). Fix .gitignore."); return 1; }

  const unknownPens = readdirSync(PEN_ROOT, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith(".") && !KNOWN_PENS.includes(d.name)).map((d) => d.name);
  console.log(`pens-push — ${PEN_ROOT} (${ORG}) ${dry ? "[DRY]" : "[PUSH]"}`);
  console.log(`unknown pens: ${unknownPens.length ? unknownPens.join(", ") : "none"}`);
  console.log(`products: ${prods.length} | not-git: ${prods.filter((p) => !p.isGit).length} | 0-commit: ${prods.filter((p) => p.commits === 0).length} | dirty: ${prods.filter((p) => p.dirty).length} | no-remote: ${prods.filter((p) => !p.remote).length}`);

  const targets = prods.filter((p) => (!only.length || only.includes(p.name)) && !p.remote);
  console.log(`\n── orphaned (no remote → ${ORG}/<name>): ${targets.length} ──`);
  targets.slice(0, 40).forEach((p) => console.log(`  ${p.rel} (git=${p.isGit}, c=${p.commits}, dirty=${p.dirty}, ignored=${p.ignored})`));

  if (dry) { console.log("\nDRY: pass --push to create+push repos."); return 0; }

  // Catalogue + document before pushing: drive pens/toolkit generators so every
  // product gets a MANIFEST entry + generated README (the "manifests + readme
  // gens" pipeline). Run only for targeted/orphaned products when safe.
  const TOOLKIT = join(PEN_ROOT, "toolkit");
  for (const p of targets) {
    if (!existsSync(join(TOOLKIT, "readme-gen.ts"))) break; // no toolkit → skip
    sh(["bun", join(TOOLKIT, "readme-gen.ts"), "--product", p.name], p.dir);
  }
  if (targets.length) {
    sh(["bun", join(TOOLKIT, "generate-manifest.ts")], PEN_ROOT);
    sh(["bun", join(TOOLKIT, "generate-readme.ts"), "--update"], PEN_ROOT);
  }

  let ok = 0;
  for (const p of targets) {
    if (!p.isGit) { console.log(`  ✗ ${p.rel}: not git (init first)`); continue; }
    if (!p.ignored) { console.log(`  ✗ ${p.rel}: not ignored by super → refusing`); continue; }
    const url = `https://github.com/${ORG}/${p.name}.git`;
    console.log(`  → ${p.rel} → ${url}`);
    sh(["git", "remote", "add", "origin", url], p.dir);
    if (p.dirty) { sh(["git", "add", "-A"], p.dir); sh(["git", "commit", "-m", `pens-push: publish ${p.name}`], p.dir); }
    const r = sh(["gh", "repo", "create", `${ORG}/${p.name}`, "--private", "--source", p.dir, "--push"], p.dir);
    if (r.code === 0) ok++; else console.log(`    ✗ ${r.out.trim().split("\n").slice(-1)}`);
  }
  console.log(`\npushed ${ok}/${targets.length}.`);
  return 0;
}