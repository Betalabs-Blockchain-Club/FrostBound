/**
 * Load-test server: the real API on a throw-away LOCAL database, with
 * in-memory sessions for generated players. Never point it at a shared or
 * remote database: it creates its own database and drops it on exit.
 *   TEST_DATABASE_URL=postgres://...@127.0.0.1:.../postgres tsx server.ts
 * Prints one line, `READY <port> <database>`, then serves until SIGTERM.
 */
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { InMemorySessionResolver } from "../../src/middleware/auth.js";
import { createApiServer } from "../../src/server.js";
import { ResourceLedgerService } from "../../src/modules/activities/ledger.js";
import { dropDatabaseWhenIdle } from "../../src/test-support/dropDatabase.js";

const adminUrl = process.env.TEST_DATABASE_URL;
if (!adminUrl) throw new Error("TEST_DATABASE_URL is required");
const host = new URL(adminUrl).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(host))
  throw new Error("The load test only runs against a local database");

const players = Number(process.env.LOAD_PLAYERS ?? 600);
const poolMax = Number(process.env.LOAD_POOL_MAX ?? 10);
const name = `load_${Date.now()}`;
const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
const own = new URL(adminUrl);
own.pathname = `/${name}`;

await admin.query(`CREATE DATABASE ${name}`);
const migrated = spawnSync(
  process.execPath,
  ["--import", "tsx", "src/db/migrate.ts"],
  {
    env: { ...process.env, DATABASE_URL: own.toString() },
    encoding: "utf8",
    cwd: new URL("../../", import.meta.url),
  },
);
if (migrated.status !== 0) throw new Error(migrated.stderr);

const pool = new pg.Pool({ connectionString: own.toString(), max: poolMax });
const auth = new InMemorySessionResolver();
const now = new Date().toISOString();
const ledger = new ResourceLedgerService(pool);
await ledger.initialize();
for (let i = 0; i < players; i += 1) {
  const id = `player_${i}`;
  await pool.query(
    `INSERT INTO players (id, auth_uid, college_email, display_name, avatar_id,
       eligibility_status, account_status, onboarding_completed_at, created_at, updated_at)
     VALUES ($1,$2,$3,$4,'avatar_01','eligible','active',$5,$5,$5)`,
    [id, `uid_${i}`, `p${i}@college.edu`, `p${i}`, now],
  );
  auth.registerSession(`t_${i}`, {
    playerId: id,
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  await ledger.credit({
    playerId: id,
    grants: [{ resource: "snowflakes", quantity: 100000 }],
    sourceType: "admin_adjustment",
    sourceId: `fund_${i}`,
    reason: "Load-test fixture",
    idempotencyKey: `fund_${i}`,
    timestamp: now,
  });
}

const server = createApiServer({
  auth,
  databasePool: pool,
  security: {
    userWritesPerMinute: 1_000_000,
    userReadsPerMinute: 1_000_000,
    publicReadsPerMinute: 1_000_000,
    ipPerMinute: 1_000_000,
  },
} as never);
await server.ready;
await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
console.log(`READY ${(server.address() as AddressInfo).port} ${name}`);

const stop = async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await pool.end();
  await dropDatabaseWhenIdle(admin, name);
  await admin.end();
  process.exit(0);
};
process.on("SIGTERM", () => void stop());
process.on("SIGINT", () => void stop());
