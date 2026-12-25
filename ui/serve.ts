#!/usr/bin/env bun
/**
 * src/commands/serve.ts — pensctl web API backend.
 *
 * Serves the audit-gitignore data (and future pensctl tools) over HTTP for the
 * Svelte UI. Endpoints:
 *   GET /api/audit-gitignore  -> { entries: [{path, content, missing}], generated }
 *   GET /health               -> { ok }
 *
 * Usage:
 *   pensctl serve [--port 25281] [--root /home/toxic/pens]
 */
import { audit } from "./audit-gitignore.ts";

export default async function (args: string[]): Promise<number> {
  const portIdx = args.indexOf("--port");
  const port = portIdx >= 0 && args[portIdx + 1] ? Number(args[portIdx + 1]) : 25281;
  const rootIdx = args.indexOf("--root");
  const root = rootIdx >= 0 && args[rootIdx + 1] ? args[rootIdx + 1] : undefined;

  const server = Bun.serve({
    port,
    async fetch(req) {
      const url = new URL(req.url);
      if (url.pathname === "/health") {
        return Response.json({ ok: true });
      }
      if (url.pathname === "/api/audit-gitignore") {
        const entries = audit(root);
        return Response.json({ entries, generated: new Date().toISOString() });
      }
      return new Response("not found", { status: 404 });
    },
  });

  console.log(`pensctl serve: http://127.0.0.1:${server.port} (root=${root ?? "default"})`);
  return 0;
}