#!/usr/bin/env node
/**
 * Synthetic load for the FrostBound API. It replays what the signed-in village
 * actually polls (see docs/production/CAPACITY_PLAN.md): per player, every 30 s
 * /v1/activities + /v1/inventory, every 20 s /v1/community/level, every 60 s
 * /v1/announcements. Players are synthetic ids (loadtest_0001…) that use the
 * development-only `x-dev-player-id` header, so it only works against a
 * non-production server (NODE_ENV=development/test). It refuses other targets
 * unless they are loopback, and never touches real accounts.
 *
 *   node scripts/load/loadtest.mjs --url http://127.0.0.1:3101 --users 100 --seconds 60
 *
 * Output is one JSON object (latency percentiles, error rate, throughput).
 * Results describe the machine and network the test ran on, not production.
 */
const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const base = new URL(arg("url", "http://127.0.0.1:3001"));
const users = Number(arg("users", 100));
const seconds = Number(arg("seconds", 60));
const speedup = Number(arg("speedup", 1)); // 1 = real poll intervals
// Remote targets (the real self-hosted staging host) need two explicit flags,
// and the target must be a staging server running the dev-only player header
// against a disposable database. It can never be production, which rejects the
// header. See docs/production/STAGING_AND_LOAD_PLAN.md.
const loopback = ["127.0.0.1", "localhost", "::1"].includes(base.hostname);
if (!loopback) {
  const host = arg("allow-remote", "");
  if (host !== base.hostname || process.argv.indexOf("--staging-only") < 0) {
    console.error(
      `Refusing ${base.hostname}: pass --allow-remote ${base.hostname} --staging-only to confirm it is a disposable staging server.`,
    );
    process.exit(2);
  }
}

const PROFILE = [
  { every: 30, paths: ["/v1/activities", "/v1/inventory"] },
  { every: 20, paths: ["/v1/community/level"] },
  { every: 60, paths: ["/v1/announcements"] },
];
const latencies = [];
const byStatus = new Map();
let failed = 0;
const startedAt = Date.now();
const deadline = startedAt + seconds * 1000;

async function hit(id, path) {
  const t0 = performance.now();
  try {
    const response = await fetch(new URL(path, base), {
      headers: { "x-dev-player-id": id },
    });
    await response.arrayBuffer();
    latencies.push(performance.now() - t0);
    byStatus.set(response.status, (byStatus.get(response.status) ?? 0) + 1);
    if (!response.ok) failed += 1;
  } catch {
    latencies.push(performance.now() - t0);
    byStatus.set("network", (byStatus.get("network") ?? 0) + 1);
    failed += 1;
  }
}

async function player(index) {
  const id = `loadtest_${String(index).padStart(4, "0")}`;
  // Players do not all tick on the same second.
  const jitter = Math.random();
  await Promise.all(
    PROFILE.map(async ({ every, paths }) => {
      const period = (every * 1000) / speedup;
      const nap = (ms) =>
        new Promise((r) =>
          setTimeout(r, Math.max(0, Math.min(ms, deadline - Date.now()))),
        );
      await nap(jitter * period);
      while (Date.now() < deadline) {
        await Promise.all(paths.map((path) => hit(id, path)));
        await nap(period);
      }
    }),
  );
}

await Promise.all(Array.from({ length: users }, (_, i) => player(i + 1)));
const elapsed = (Date.now() - startedAt) / 1000;
latencies.sort((a, b) => a - b);
const pct = (p) =>
  latencies.length
    ? Math.round(
        latencies[
          Math.min(
            latencies.length - 1,
            Math.floor((p / 100) * latencies.length),
          )
        ] * 10,
      ) / 10
    : null;
console.log(
  JSON.stringify(
    {
      users,
      seconds: Math.round(elapsed),
      speedup,
      requests: latencies.length,
      requestsPerSecond: Math.round((latencies.length / elapsed) * 10) / 10,
      errorRate: latencies.length
        ? Math.round((failed / latencies.length) * 10000) / 100
        : null,
      statuses: Object.fromEntries(byStatus),
      latencyMs: { p50: pct(50), p95: pct(95), p99: pct(99), max: pct(100) },
    },
    null,
    2,
  ),
);
