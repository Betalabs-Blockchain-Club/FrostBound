/**
 * Runs the staging tools against a throwaway LOCAL PostgreSQL. Skipped unless
 * STAGING_TEST_ADMIN_URL points at a loopback server whose user may create
 * databases. It refuses any other host, so it can never touch Neon.
 */
import { randomBytes } from "node:crypto";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { assessIdentity, readIdentity, StagingGuardError } from "./guard.js";
import { seedBaseline, seedSynthetic } from "./fixtures.js";
import { migrate, migrationFiles, resetSchema, verify } from "./operations.js";

const adminUrl = process.env.STAGING_TEST_ADMIN_URL;
const loopback = adminUrl
  ? /^postgres(ql)?:\/\/[^/@]*@(127\.0\.0\.1|localhost)[:/]/.test(adminUrl)
  : false;
if (adminUrl && !loopback)
  throw new Error("STAGING_TEST_ADMIN_URL must be a loopback database");

describe.skipIf(!adminUrl)("staging tools on a local database", () => {
  const dbName = `frostbound_staging_t${randomBytes(4).toString("hex")}`;
  let admin: pg.Client;
  let db: pg.Client;

  beforeAll(async () => {
    admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${dbName}`);
    const url = new URL(adminUrl!);
    url.pathname = `/${dbName}`;
    db = new pg.Client({ connectionString: url.toString() });
    await db.connect();
  });
  afterAll(async () => {
    await db?.end();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.end();
  });

  it("starts empty, so the identity guard allows a first migrate", async () => {
    const identity = await readIdentity(db);
    expect(identity.tableCount).toBe(0);
    expect(() => assessIdentity(identity, "migrate", {})).not.toThrow();
  });

  it("applies every migration in order, including 0014, and is repeatable", async () => {
    const files = await migrationFiles();
    expect(files).toHaveLength(14);
    expect(await migrate(db)).toEqual(files);
    expect(await migrate(db)).toEqual([]);
  });

  it("seeds deterministically: a second seed adds nothing", async () => {
    await seedBaseline(db);
    await seedSynthetic(db, { players: 25, santaRegistrations: 11 });
    const count = async () =>
      (
        await db.query(
          `SELECT (SELECT count(*) FROM players)::int AS p,
                (SELECT count(*) FROM secret_santa_participants)::int AS s,
                (SELECT count(*) FROM secret_santa_events)::int AS e,
                (SELECT count(*) FROM cottage_configurations)::int AS c,
                (SELECT count(*) FROM tree_state)::int AS t`,
        )
      ).rows[0];
    const first = await count();
    expect(first).toEqual({ p: 25, s: 11, e: 1, c: 25, t: 1 });
    await seedBaseline(db);
    await seedSynthetic(db, { players: 25, santaRegistrations: 11 });
    expect(await count()).toEqual(first);
  });

  it("passes every verification check, and the snapshot matches the migrations", async () => {
    const checks = await verify(db);
    const failed = checks.filter((c) => !c.ok);
    expect(failed).toEqual([]);
    expect(checks.length).toBeGreaterThan(20);
  });

  it("verification notices drift, a real player and receipt rows", async () => {
    await db.query("ALTER TABLE wishes ADD COLUMN drift_probe text");
    await db.query(
      `INSERT INTO players (id, auth_uid, college_email, avatar_id, eligibility_status, account_status, created_at, updated_at)
       VALUES ('player_real', 'player_real', 'someone@example.org', 'avatar_01', 'eligible', 'active', now(), now())`,
    );
    const failed = (await verify(db)).filter((c) => !c.ok).map((c) => c.name);
    expect(failed).toContain("schema matches the migration snapshot");
    expect(failed).toContain("no non-synthetic players");
    const identity = await readIdentity(db);
    expect(() => assessIdentity(identity, "seed", {})).toThrow(
      StagingGuardError,
    );
    // The cottage trigger created a row with no foreign key; verify flags it.
    expect(
      (await verify(db)).filter((c) => !c.ok).map((c) => c.name),
    ).not.toContain("no orphaned player references");
    await db.query("DELETE FROM players WHERE id = 'player_real'");
    expect(
      (await verify(db)).filter((c) => !c.ok).map((c) => c.name),
    ).toContain("no orphaned player references");
    await db.query(
      "DELETE FROM cottage_configurations WHERE player_id = 'player_real'",
    );
    await db.query("ALTER TABLE wishes DROP COLUMN drift_probe");
    expect((await verify(db)).filter((c) => !c.ok)).toEqual([]);
  });

  it("the Secret Santa constraints hold in the staging schema", async () => {
    await db.query(
      "INSERT INTO secret_santa_pairs (id, event_id) VALUES ('pair_t', 'santa_stg_event')",
    );
    await db.query(
      "UPDATE secret_santa_participants SET pair_id='pair_t', pair_slot=1 WHERE player_id='stg_0001'",
    );
    await expect(
      db.query(
        "UPDATE secret_santa_participants SET pair_id='pair_t', pair_slot=1 WHERE player_id='stg_0002'",
      ),
    ).rejects.toThrow(/secret_santa_one_per_slot/);
    await db.query(
      "UPDATE secret_santa_participants SET pair_id=NULL, pair_slot=NULL WHERE player_id='stg_0001'",
    );
    await db.query("DELETE FROM secret_santa_pairs WHERE id='pair_t'");
  });

  it("refuses to migrate a database that has tables but no marker", async () => {
    await db.query("DROP TABLE staging_environment");
    const identity = await readIdentity(db);
    expect(() => assessIdentity(identity, "migrate", {})).toThrow(
      /no staging marker/,
    );
    await migrate(db); // recreates the marker for the next test
  });

  it("reset drops the schema and a fresh migrate rebuilds it", async () => {
    await resetSchema(db);
    expect((await readIdentity(db)).tableCount).toBe(0);
    await migrate(db);
    expect((await verify(db)).filter((c) => !c.ok).map((c) => c.name)).toEqual(
      [],
    );
  });
});
