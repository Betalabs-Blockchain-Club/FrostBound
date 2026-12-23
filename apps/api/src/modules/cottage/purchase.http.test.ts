/**
 * Snowflake purchases over real HTTP against a real, throwaway PostgreSQL
 * (own database, all migrations applied):  TEST_DATABASE_URL=postgres://... npm test
 * Prices come from the server's catalogue; the client only ever echoes one.
 */
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { ResourceLedgerService } from "../activities/ledger.js";
import { dropDatabaseWhenIdle } from "../../test-support/dropDatabase.js";

const adminUrl = process.env.TEST_DATABASE_URL;

describe.skipIf(!adminUrl)("decoration purchases over HTTP", () => {
  const name = `purchase_http_${Date.now()}`;
  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
  const own = new URL(adminUrl ?? "postgres://x@localhost/x");
  own.pathname = `/${name}`;
  let pool: pg.Pool;
  let base = "";
  let close = async () => {};
  let items: { id: string; price: number }[] = [];

  const FUNDS = 5000;
  const players = ["rich", "poor", "racer", "tamper", "rollback"];

  const call = async (
    method: string,
    path: string,
    token?: string,
    body?: unknown,
  ) => {
    const reply = await fetch(base + path, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await reply.text();
    return { status: reply.status, text, json: JSON.parse(text || "null") };
  };
  const buy = (token: string, itemId: string, key: string, extra = {}) =>
    call("POST", "/v1/me/cottage/decoration-purchases", token, {
      itemId,
      idempotencyKey: key,
      ...extra,
    });
  const balance = async (player: string) =>
    Number(
      (
        await pool.query(
          "SELECT coalesce(sum(quantity),0)::bigint AS q FROM player_balances WHERE player_id=$1 AND resource='snowflakes'",
          [`player_${player}`],
        )
      ).rows[0].q,
    );
  const rows = async (player: string) =>
    (
      await pool.query(
        "SELECT item_id, idempotency_key, snowflake_price FROM cottage_decoration_purchases WHERE player_id=$1",
        [`player_${player}`],
      )
    ).rows;

  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${name}`);
    const run = spawnSync(
      process.execPath,
      ["--import", "tsx", "src/db/migrate.ts"],
      {
        env: { ...process.env, DATABASE_URL: own.toString() },
        encoding: "utf8",
      },
    );
    expect(run.status, run.stderr).toBe(0);
    pool = new pg.Pool({ connectionString: own.toString(), max: 10 });
    const now = new Date().toISOString();
    const auth = new InMemorySessionResolver();
    for (const p of players) {
      await pool.query(
        `INSERT INTO players (id, auth_uid, college_email, display_name, avatar_id,
           eligibility_status, account_status, onboarding_completed_at, created_at, updated_at)
         VALUES ($1,$2,$3,$4,'avatar_01','eligible','active',$5,$5,$5)`,
        [`player_${p}`, `uid_${p}`, `${p}@college.edu`, p, now],
      );
      auth.registerSession(`t_${p}`, {
        playerId: `player_${p}`,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        roles: [],
      });
    }
    // Funds are credited before the server starts, so its ledger loads them.
    const seed = new ResourceLedgerService(pool);
    await seed.initialize();
    for (const p of players.filter((x) => x !== "poor"))
      await seed.credit({
        playerId: `player_${p}`,
        grants: [{ resource: "snowflakes", quantity: FUNDS }],
        sourceType: "admin_adjustment",
        sourceId: `fund_${p}`,
        reason: "Test fixture",
        idempotencyKey: `fund_${p}`,
        timestamp: now,
      });
    const server = createApiServer({
      auth,
      databasePool: pool,
      security: { userWritesPerMinute: 100_000, ipPerMinute: 100_000 },
    } as never);
    await server.ready;
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => new Promise<void>((r) => server.close(() => r()));
    const catalogue = await call("GET", "/v1/item-catalogue", "t_rich");
    expect(catalogue.status, catalogue.text.slice(0, 200)).toBe(200);
    const list = (catalogue.json.data.items ?? catalogue.json.data) as {
      id: string;
      snowflakePrice?: number;
      available?: boolean;
    }[];
    items = list
      .filter((i) => i.available !== false && (i.snowflakePrice ?? 0) > 0)
      .slice(0, 6)
      .map((i) => ({ id: i.id, price: i.snowflakePrice! }));
    expect(items.length).toBeGreaterThanOrEqual(4);
  }, 90_000);

  afterAll(async () => {
    await close();
    await pool?.end();
    await dropDatabaseWhenIdle(admin, name);
    await admin.end();
  });

  it("requires authentication", async () => {
    const reply = await buy("", items[0]!.id, "key-anon-0001");
    expect(reply.status).toBe(401);
    const forged = await buy("t_nobody", items[0]!.id, "key-anon-0002");
    expect(forged.status).toBe(401);
  });

  it("charges the catalogue price exactly once and records the purchase", async () => {
    const item = items[0]!;
    const before = await balance("rich");
    const reply = await buy("t_rich", item.id, "rich-key-0001");
    expect(reply.status, reply.text.slice(0, 200)).toBe(200);
    expect(await balance("rich")).toBe(before - item.price);
    expect(await rows("rich")).toEqual([
      {
        item_id: item.id,
        idempotency_key: "rich-key-0001",
        snowflake_price: item.price,
      },
    ]);
  });

  it("replays the same request without charging again", async () => {
    const item = items[0]!;
    const before = await balance("rich");
    const again = await buy("t_rich", item.id, "rich-key-0001");
    expect(again.status).toBe(200);
    expect(await balance("rich")).toBe(before);
    expect(await rows("rich")).toHaveLength(1);
  });

  it("refuses the same key with different data and charges nothing", async () => {
    const before = await balance("rich");
    const reply = await buy("t_rich", items[1]!.id, "rich-key-0001");
    expect(reply.status).toBe(409);
    expect(reply.json.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await balance("rich")).toBe(before);
    expect(await rows("rich")).toHaveLength(1);
  });

  it("charges the server price when the client shows a different one", async () => {
    const item = items[2]!;
    const before = await balance("tamper");
    const cheap = await buy("t_tamper", item.id, "tamper-key-01", {
      shownPrice: 1,
    });
    expect(cheap.status).toBe(409);
    expect(cheap.json.error.code).toBe("PRICE_CHANGED");
    for (const extra of [
      { price: 1 },
      { snowflakePrice: 1 },
      { quantity: 0 },
    ]) {
      const smuggled = await buy("t_tamper", item.id, "tamper-key-02", extra);
      expect(smuggled.status, JSON.stringify(extra)).toBe(400);
    }
    const negative = await buy("t_tamper", item.id, "tamper-key-03", {
      shownPrice: -5,
    });
    expect([400, 409]).toContain(negative.status);
    expect(await balance("tamper")).toBe(before);
    expect(await rows("tamper")).toHaveLength(0);
    // The honest price works.
    const fair = await buy("t_tamper", item.id, "tamper-key-04", {
      shownPrice: item.price,
    });
    expect(fair.status).toBe(200);
    expect(await balance("tamper")).toBe(before - item.price);
  });

  it("refuses a purchase the balance cannot cover and changes nothing", async () => {
    const reply = await buy("t_poor", items[3]!.id, "poor-key-0001");
    expect(reply.status).toBe(409);
    expect(reply.json.error.code).toBe("INSUFFICIENT_RESOURCES");
    expect(await balance("poor")).toBe(0);
    expect(await rows("poor")).toHaveLength(0);
  });

  it("serialises duplicate concurrent requests: one charge, one purchase", async () => {
    const item = items[3]!;
    const before = await balance("racer");
    const replies = await Promise.all(
      Array.from({ length: 8 }, () => buy("t_racer", item.id, "racer-key-001")),
    );
    expect(replies.every((r) => r.status < 500)).toBe(true);
    expect(replies.some((r) => r.status === 200)).toBe(true);
    expect(await rows("racer")).toHaveLength(1);
    expect(await balance("racer")).toBe(before - item.price);
  });

  it("rolls the whole purchase back when a later step fails in the database", async () => {
    await pool.query(
      `CREATE OR REPLACE FUNCTION fb_test_fail() RETURNS trigger LANGUAGE plpgsql AS
       $$ BEGIN RAISE EXCEPTION 'injected failure'; END $$`,
    );
    await pool.query(
      `CREATE TRIGGER fb_test_fail BEFORE INSERT ON inventory_grants
       FOR EACH ROW EXECUTE FUNCTION fb_test_fail()`,
    );
    const item = items[4]!;
    const before = await balance("rollback");
    const reply = await buy("t_rollback", item.id, "rollback-key-1");
    await pool.query("DROP TRIGGER fb_test_fail ON inventory_grants");
    expect(reply.status).toBeGreaterThanOrEqual(500);
    expect(reply.text).not.toMatch(/injected failure|trigger|postgres/i);
    expect(await balance("rollback")).toBe(before);
    expect(await rows("rollback")).toHaveLength(0);
    // With the fault gone the same key succeeds, charged once.
    const retry = await buy("t_rollback", item.id, "rollback-key-1");
    expect(retry.status).toBe(200);
    expect(await balance("rollback")).toBe(before - item.price);
  });
});
