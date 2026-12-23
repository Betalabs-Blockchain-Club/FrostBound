import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { dropDatabaseWhenIdle } from "../../test-support/dropDatabase.js";
import { ResourceLedgerService, type LedgerMutationInput } from "./ledger.js";

// Needs a throwaway server this may create databases on; never real data.
const url = process.env.TEST_DATABASE_URL;
const migrations = new URL("../../../migrations/", import.meta.url);

describe.skipIf(!url)("Snowflake debits in PostgreSQL", () => {
  const database = `fb_ledger_${randomBytes(4).toString("hex")}`;
  let server: pg.Pool;
  let pool: pg.Pool;

  beforeAll(async () => {
    server = new pg.Pool({ connectionString: url });
    await server.query(`CREATE DATABASE ${database}`);
    const target = new URL(url!);
    target.pathname = `/${database}`;
    pool = new pg.Pool({ connectionString: target.toString(), max: 8 });
    await pool.query("CREATE TABLE schema_migrations (version text)");
    for (const name of readdirSync(migrations)
      .filter((file) => file.endsWith(".sql"))
      .sort())
      await pool.query(readFileSync(new URL(name, migrations), "utf8"));
  });

  afterAll(async () => {
    await pool?.end();
    if (server) await dropDatabaseWhenIdle(server, database);
    await server?.end();
  });

  const spend = (
    playerId: string,
    key: string,
    quantity = 30,
  ): LedgerMutationInput => ({
    playerId,
    grants: [{ resource: "snowflakes", quantity }],
    sourceType: "cottage_purchase",
    sourceId: key,
    reason: "test",
    idempotencyKey: key,
    timestamp: new Date().toISOString(),
  });
  const fund = async (playerId: string, quantity: number) =>
    new ResourceLedgerService(pool).credit({
      ...spend(playerId, "fund", quantity),
      sourceType: "daily_quest",
    });
  const stored = async (playerId: string) => {
    const found = await pool.query(
      `SELECT
         (SELECT quantity::int FROM player_balances
          WHERE player_id = $1) AS balance,
         (SELECT sum(delta)::int FROM resource_ledger_entries
          WHERE player_id = $1) AS ledger,
         (SELECT count(*)::int FROM resource_ledger_entries
          WHERE player_id = $1 AND delta < 0) AS debits`,
      [playerId],
    );
    return found.rows[0];
  };

  it("lets concurrent spends take only what is there", async () => {
    await fund("p_race", 100);
    // Two services stand for two API processes: no shared memory lock.
    const services = [
      new ResourceLedgerService(pool),
      new ResourceLedgerService(pool),
    ];
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, i) =>
        services[i % 2]!.debit(spend("p_race", `race-${i}`)),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    for (const result of results)
      if (result.status === "rejected")
        expect(result.reason.code).toBe("INSUFFICIENT_RESOURCES");
    expect(await stored("p_race")).toEqual({
      balance: 10,
      ledger: 10,
      debits: 3,
    });
  });

  it("applies one retried request once", async () => {
    await fund("p_retry", 100);
    const service = new ResourceLedgerService(pool);
    const all = await Promise.all(
      Array.from({ length: 8 }, () =>
        service.debit(spend("p_retry", "same-key")),
      ),
    );
    expect(new Set(all.map((entries) => entries[0]!.id)).size).toBe(1);
    await new ResourceLedgerService(pool).debit(spend("p_retry", "same-key"));
    expect(await stored("p_retry")).toEqual({
      balance: 70,
      ledger: 70,
      debits: 1,
    });
  });

  it("leaves nothing behind when the purchase step fails", async () => {
    await fund("p_fail", 30);
    const service = new ResourceLedgerService(pool);
    await expect(
      service.debitWithTransaction(spend("p_fail", "boom"), async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await stored("p_fail")).toEqual({
      balance: 30,
      ledger: 30,
      debits: 0,
    });
    expect(service.getBalanceOf("p_fail", "snowflakes")).toBe(0);
    // The same key is still usable, down to exactly zero.
    await service.debit(spend("p_fail", "boom"));
    expect((await stored("p_fail")).balance).toBe(0);
    await expect(service.debit(spend("p_fail", "more", 1))).rejects.toThrow(
      "Insufficient",
    );
    await expect(service.debit(spend("p_nobody", "first", 1))).rejects.toThrow(
      "Insufficient",
    );
  });
});
