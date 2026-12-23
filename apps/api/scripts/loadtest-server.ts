/**
 * LOCAL load-test server. It runs the real API against a throw-away local
 * PostgreSQL with synthetic players. It refuses to start unless the database
 * host is loopback and NODE_ENV is not production, and never reads the root
 * .env. Usage is in docs/production/CAPACITY_PLAN.md.
 *
 *   LOADTEST_DATABASE_URL=postgres://… LOADTEST_USERS=1600 \
 *     node --import tsx scripts/loadtest-server.ts
 */
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createRuntimePool } from "../src/db/pool.js";
import { createApiServer } from "../src/server.js";

const url = process.env.LOADTEST_DATABASE_URL;
const host = url ? new URL(url).hostname : "";
if (
  !url ||
  !["127.0.0.1", "localhost"].includes(host) ||
  process.env.NODE_ENV === "production"
) {
  console.error(
    "Refusing: needs a loopback LOADTEST_DATABASE_URL and a non-production NODE_ENV.",
  );
  process.exit(2);
}
process.env.NODE_ENV = "development"; // enables the dev-only x-dev-player-id header
const pool = createRuntimePool(url);
const dir = fileURLToPath(new URL("../migrations/", import.meta.url));
await pool.query(
  "CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
);
for (const file of (await readdir(dir))
  .filter((f) => f.endsWith(".sql"))
  .sort()) {
  const done = await pool.query(
    "SELECT 1 FROM schema_migrations WHERE version=$1",
    [file],
  );
  if (done.rowCount) continue;
  await pool.query(
    await readFile(
      new URL(file, new URL("../migrations/", import.meta.url)),
      "utf8",
    ),
  );
  await pool.query("INSERT INTO schema_migrations(version) VALUES($1)", [file]);
}
const users = Number(process.env.LOADTEST_USERS ?? 1600);
for (let i = 1; i <= users; i += 1) {
  const id = `loadtest_${String(i).padStart(4, "0")}`;
  await pool.query(
    `INSERT INTO players (id, auth_uid, college_email, display_name, avatar_id, eligibility_status, account_status, onboarding_completed_at, created_at, updated_at)
     VALUES ($1,$1,$2,$1,'avatar_01','eligible','active',now(),now(),now()) ON CONFLICT DO NOTHING`,
    [id, `${id}@loadtest.invalid`],
  );
}
const server = createApiServer({
  databasePool: pool,
  env: {},
  // One generator address would trip the per-address limits; those are
  // measured separately (security tests), not by this throughput test.
  security: {
    ipPerMinute: 1e9,
    userReadsPerMinute: 1e9,
    userWritesPerMinute: 1e9,
    maxInFlight: 4096,
    maxInFlightPerIp: 4096,
    publicReadsPerMinute: 1e9,
  },
});
await server.ready;
server.listen(Number(process.env.API_PORT ?? 3101), "127.0.0.1", () =>
  console.log("loadtest API ready"),
);
