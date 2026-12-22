/**
 * The one-off Snowflake grant, against a throwaway database with every
 * migration applied. Skipped without TEST_DATABASE_URL.
 */
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import pg from "pg";
import {
  applyGrants,
  GRANT_AMOUNT,
  GrantRefused,
  planGrants,
  type GrantTarget,
} from "../../apps/api/src/modules/activities/manualGrant.js";

const url = process.env.TEST_DATABASE_URL;
const migrations = new URL("../../apps/api/migrations/", import.meta.url);

const ADMIN = "admin@college.test";
const PLAYER = "player@college.test";
const BYSTANDER = "bystander@college.test";
const TARGETS: GrantTarget[] = [
  {
    label: "admin",
    email: ADMIN,
    idempotencyKey: "manual-test-grant-admin-v1",
  },
  {
    label: "player",
    email: PLAYER,
    idempotencyKey: "manual-test-grant-player-v1",
  },
];

describe("manual test Snowflake grant", { skip: !url }, () => {
  let server: pg.Pool;
  let pool: pg.Pool;
  const database = `fb_grant_${randomBytes(4).toString("hex")}`;

  before(async () => {
    server = new pg.Pool({ connectionString: url });
    await server.query(`CREATE DATABASE ${database}`);
    const target = new URL(url!);
    target.pathname = `/${database}`;
    pool = new pg.Pool({ connectionString: target.toString(), max: 5 });
    await pool.query(
      "CREATE TABLE schema_migrations (version text PRIMARY KEY)",
    );
    for (const name of readdirSync(migrations)
      .filter((file) => file.endsWith(".sql"))
      .sort())
      await pool.query(readFileSync(new URL(name, migrations), "utf8"));
  });

  after(async () => {
    await pool?.end();
    await server?.query(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
    await server?.end();
  });

  const addPlayer = (
    id: string,
    email: string,
    balance: number,
    status: [string, string] = ["eligible", "active"],
  ) =>
    pool
      .query(
        `INSERT INTO players (id, auth_uid, college_email, avatar_id,
           eligibility_status, account_status, created_at, updated_at)
         VALUES ($1, $1, $2, 'a1', $3, $4, now(), now())`,
        [id, email, status[0], status[1]],
      )
      .then(() =>
        balance
          ? pool.query(
              `INSERT INTO player_balances (player_id, resource, quantity)
               VALUES ($1, 'snowflakes', $2)`,
              [id, balance],
            )
          : undefined,
      );

  const reset = () =>
    pool.query(
      `TRUNCATE players, player_balances, resource_ledger_entries,
         resource_operations, purchase_receipts, receipt_transactions,
         receipt_publisher_outbox, cottage_decoration_purchases,
         inventory_grants CASCADE`,
    );
  const balance = async (id: string) =>
    Number(
      (
        await pool.query(
          "SELECT quantity FROM player_balances WHERE player_id = $1",
          [id],
        )
      ).rows[0]?.quantity ?? 0,
    );
  const count = async (table: string) =>
    (await pool.query(`SELECT 1 FROM ${table}`)).rowCount;
  const untouched = [
    "purchase_receipts",
    "receipt_transactions",
    "receipt_publisher_outbox",
    "cottage_decoration_purchases",
    "inventory_grants",
  ];

  it("shows current and proposed balances and changes nothing in a dry run", async () => {
    await reset();
    await addPlayer("p_admin", ADMIN, 250);
    await addPlayer("p_player", PLAYER, 0);
    const plans = await planGrants(pool, TARGETS);
    assert.deepEqual(
      plans.map((p) => [
        p.label,
        p.problem,
        p.currentBalance,
        p.proposedBalance,
        p.alreadyGranted,
      ]),
      [
        ["admin", null, 250, 250 + GRANT_AMOUNT, false],
        ["player", null, 0, GRANT_AMOUNT, false],
      ],
    );
    assert.equal(await balance("p_admin"), 250);
    assert.equal(await count("resource_ledger_entries"), 0);
    assert.equal(await count("resource_operations"), 0);
  });

  it("grants exactly 1,000 to each account through the ledger and nothing else", async () => {
    await reset();
    await addPlayer("p_admin", ADMIN, 250);
    await addPlayer("p_player", PLAYER, 0);
    await addPlayer("p_other", BYSTANDER, 77);
    const { after: plans } = await applyGrants(
      pool,
      TARGETS,
      () => new Date("2026-12-16T00:00:00Z"),
    );
    assert.equal(await balance("p_admin"), 1250);
    assert.equal(await balance("p_player"), 1000);
    assert.equal(await balance("p_other"), 77);
    assert.ok(plans.every((p) => p.alreadyGranted));
    const { rows } = await pool.query(
      `SELECT player_id, resource, delta::int, balance_after::int, source_type, reason, idempotency_key
       FROM resource_ledger_entries ORDER BY player_id`,
    );
    assert.deepEqual(rows, [
      {
        player_id: "p_admin",
        resource: "snowflakes",
        delta: 1000,
        balance_after: 1250,
        source_type: "admin_adjustment",
        reason: "Manual test grant",
        idempotency_key: "manual-test-grant-admin-v1",
      },
      {
        player_id: "p_player",
        resource: "snowflakes",
        delta: 1000,
        balance_after: 1000,
        source_type: "admin_adjustment",
        reason: "Manual test grant",
        idempotency_key: "manual-test-grant-player-v1",
      },
    ]);
    // Separate keys, one record each.
    assert.equal(await count("resource_operations"), 2);
    // No purchase, inventory, receipt or publisher row: levels (from spending),
    // inventory and purchase history are untouched, and nothing goes on chain.
    for (const table of untouched) assert.equal(await count(table), 0, table);
  });

  it("grants once however often it runs, even from a fresh process", async () => {
    await reset();
    await addPlayer("p_admin", ADMIN, 0);
    await addPlayer("p_player", PLAYER, 0);
    await applyGrants(pool, TARGETS);
    const again = await planGrants(pool, TARGETS);
    assert.ok(
      again.every(
        (p) => p.alreadyGranted && p.currentBalance === p.proposedBalance,
      ),
    );
    await applyGrants(pool, TARGETS); // a new ledger service each time
    await applyGrants(pool, TARGETS);
    assert.equal(await balance("p_admin"), 1000);
    assert.equal(await balance("p_player"), 1000);
    assert.equal(await count("resource_ledger_entries"), 2);
    // One account granted already: only the other is granted.
    await pool.query(
      "DELETE FROM resource_operations WHERE player_id = 'p_player'",
    );
    await pool.query(
      "DELETE FROM resource_ledger_entries WHERE player_id = 'p_player'",
    );
    await pool.query(
      "UPDATE player_balances SET quantity = 0 WHERE player_id = 'p_player'",
    );
    await applyGrants(pool, TARGETS);
    assert.equal(await balance("p_admin"), 1000);
    assert.equal(await balance("p_player"), 1000);
  });

  it("grants nothing at all if either account is missing, unverified or inactive", async () => {
    await reset();
    await addPlayer("p_admin", ADMIN, 5);
    // The second player does not exist.
    await assert.rejects(applyGrants(pool, TARGETS), GrantRefused);
    assert.equal(await balance("p_admin"), 5);
    assert.equal(await count("resource_ledger_entries"), 0);
    const [, missing] = await planGrants(pool, TARGETS);
    assert.match(missing!.problem!, /no player has that verified email/);
    // Present but suspended.
    await addPlayer("p_player", PLAYER, 0, ["eligible", "suspended"]);
    await assert.rejects(applyGrants(pool, TARGETS), GrantRefused);
    assert.equal(await balance("p_admin"), 5);
    assert.equal(await count("resource_ledger_entries"), 0);
    // Matching is on the verified email, case-insensitively, never by label.
    await pool.query(
      "UPDATE players SET account_status = 'active' WHERE id = 'p_player'",
    );
    const mixed = TARGETS.map((t) => ({ ...t, email: t.email.toUpperCase() }));
    assert.ok((await planGrants(pool, mixed)).every((p) => !p.problem));
  });
});
