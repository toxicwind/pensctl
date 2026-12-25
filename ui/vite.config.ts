import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";

// pensctl-ui — Svelte 5 + Vite + Tailwind 4.
// Dev server proxies /api to the pensctl backend (bun bin/pensctl.ts serve).
export default defineConfig({
  plugins: [svelte(), tailwindcss()],
  server: {
    host: "0.0.0.0",
    port: 25280,
    proxy: {
      "/api": process.env.PENSCTL_API_URL ?? "http://127.0.0.1:25281",
    },
  },
});