<script lang="ts">
  // pensctl-ui — estate .gitignore audit dashboard.
  // Calls the pensctl backend /api/audit-gitignore (spawns `pensctl audit-gitignore --json`).

  interface GitignoreEntry {
    path: string;
    content: string;
    missing: string[];
  }

  let entries: GitignoreEntry[] = $state([]);
  let loading = $state(true);
  let error = $state("");
  let filter = $state("");
  let showClean = $state(false);
  let lastRun = $state("");

  const STANDARD = [
    ".venv/", "venv/", "node_modules/", "__pycache__/", "dist/", "build/",
    ".cache/", "target/", "blobs/", "sessions/", ".next/", ".turbo/",
  ];

  async function load() {
    loading = true;
    error = "";
    try {
      const r = await fetch("/api/audit-gitignore");
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data = (await r.json()) as { entries: GitignoreEntry[]; generated: string };
      entries = data.entries;
      lastRun = data.generated;
    } catch (e) {
      error = String(e);
    } finally {
      loading = false;
    }
  }

  const dirty = $derived(entries.filter((e) => e.missing.length > 0));
  const clean = $derived(entries.filter((e) => e.missing.length === 0));

  const filtered = $derived.by(() => {
    const q = filter.trim().toLowerCase();
    const pool = showClean ? entries : dirty;
    if (!q) return pool;
    return pool.filter(
      (e) => e.path.toLowerCase().includes(q) || e.missing.some((m) => m.includes(q)),
    );
  });

  const missingCount = $derived(
    STANDARD.map((s) => ({ entry: s, count: dirty.filter((e) => e.missing.includes(s)).length })),
  );

  $effect(() => { load(); });
</script>

<div class="mx-auto max-w-6xl p-6">
  <header class="mb-6 flex items-center justify-between">
    <div>
      <h1 class="text-2xl font-bold">pensctl — gitignore audit</h1>
      <p class="text-sm text-zinc-400">
        {entries.length} .gitignore files · {dirty.length} missing standard entries
        {lastRun ? `· generated ${lastRun}` : ""}
      </p>
    </div>
    <button
      class="rounded bg-zinc-800 px-3 py-1.5 text-sm hover:bg-zinc-700 disabled:opacity-50"
      onclick={load}
      disabled={loading}
    >
      {loading ? "scanning…" : "re-scan"}
    </button>
  </header>

  {#if error}
    <div class="mb-4 rounded border border-red-800 bg-red-950/50 p-3 text-sm text-red-300">
      {error}
    </div>
  {/if}

  <!-- summary chips -->
  <div class="mb-6 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
    {#each missingCount as m}
      <div class="rounded border border-zinc-800 bg-zinc-900 p-2 text-center">
        <div class="font-mono text-sm text-zinc-200">{m.entry}</div>
        <div class="text-lg font-semibold {m.count > 0 ? 'text-amber-400' : 'text-emerald-400'}">
          {m.count}
        </div>
      </div>
    {/each}
  </div>

  <!-- controls -->
  <div class="mb-4 flex items-center gap-3">
    <input
      class="w-72 rounded border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-sm outline-none focus:border-zinc-500"
      placeholder="filter by path or missing entry…"
      bind:value={filter}
    />
    <label class="flex items-center gap-2 text-sm text-zinc-400">
      <input type="checkbox" bind:checked={showClean} class="accent-zinc-500" />
      show clean
    </label>
    <span class="ml-auto text-sm text-zinc-500">{filtered.length} shown</span>
  </div>

  <!-- table -->
  <div class="overflow-hidden rounded border border-zinc-800">
    <table class="w-full text-left text-sm">
      <thead class="bg-zinc-900 text-zinc-400">
        <tr>
          <th class="px-3 py-2 font-medium">path</th>
          <th class="px-3 py-2 font-medium">missing</th>
        </tr>
      </thead>
      <tbody>
        {#each filtered as e (e.path)}
          <tr class="border-t border-zinc-800/60 hover:bg-zinc-900/50">
            <td class="max-w-[480px] truncate px-3 py-1.5 font-mono text-xs text-zinc-300" title={e.path}>
              {e.path}
            </td>
            <td class="px-3 py-1.5">
              <div class="flex flex-wrap gap-1">
                {#each e.missing as m}
                  <span class="rounded bg-amber-950/60 px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                    {m}
                  </span>
                {/each}
              </div>
            </td>
          </tr>
        {:else}
          <tr>
            <td colspan="2" class="px-3 py-6 text-center text-zinc-500">
              {loading ? "scanning pens tree…" : "no matches"}
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>