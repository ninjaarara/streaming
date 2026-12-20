// Quick live test runner for individual providers in services/movies.
// Usage: npx --yes bun test-provider.js <providerId|all> [tmdbId] [type] [season] [episode]

import { PROVIDERS, isAlive } from "./src/providers.js";

const target = process.argv[2] || "all";
const tmdbId = Number(process.argv[3] || 693134); // Dune: Part Two
const type = process.argv[4] || "movie";
const season = process.argv[5] ? Number(process.argv[5]) : undefined;
const episode = process.argv[6] ? Number(process.argv[6]) : undefined;

const list = target === "all" ? PROVIDERS : PROVIDERS.filter((p) => p.id === target);
if (list.length === 0) {
  console.error(`Unknown provider "${target}". Available: ${PROVIDERS.map((p) => p.id).join(", ")}`);
  process.exit(1);
}

for (const p of list) {
  const t0 = Date.now();
  try {
    const streams = await Promise.race([
      Promise.resolve().then(() => p.extract(type, tmdbId, season, episode)),
      new Promise((r) => setTimeout(() => r([]), 20000)),
    ]);
    let alive = 0;
    for (const s of streams) {
      const ok = await isAlive(s, null);
      if (ok) alive++;
    }
    console.log(
      `[${p.id}] tier=${p.tier ?? 1} extracted=${streams.length} alive=${alive} elapsed=${Date.now() - t0}ms`,
    );
    if (streams[0]) {
      console.log(`   sample: type=${streams[0].type} url=${streams[0].url.slice(0, 90)}...`);
    }
  } catch (err) {
    console.log(`[${p.id}] ERROR (${Date.now() - t0}ms): ${err?.message || err}`);
  }
}
process.exit(0);
