import { describe, expect, it } from "vitest";
import type { Pool } from "pg";
import { ResourceLedgerService } from "./ledger.js";

const holding = (resource: string) =>
  new ResourceLedgerService({
    query: async (sql: string) => ({
      rows: sql.includes("FROM player_balances")
        ? [{ player_id: "p", resource, quantity: "1" }]
        : [],
    }),
  } as unknown as Pool).initialize();

describe("persisted balances", () => {
  it("refuses a retired currency and says how to archive it", async () => {
    await expect(holding("bells")).rejects.toThrow(/bells.*db:migrate/);
  });

  it("still refuses a resource nobody has heard of", async () => {
    await expect(holding("gold")).rejects.toThrow(
      /^Unknown persisted resource type: gold$/,
    );
  });

  it("loads Snowflakes", async () => {
    await expect(holding("snowflakes")).resolves.toBeUndefined();
  });
});

describe("lifetime Snowflake spending", () => {
  const grant = (quantity: number) => [
    { resource: "snowflakes" as const, quantity },
  ];
  let n = 0;
  const input = (playerId: string, quantity: number, sourceType: string) => ({
    playerId: playerId as never,
    grants: grant(quantity),
    sourceType: sourceType as never,
    sourceId: `src_${++n}`,
    reason: "test",
    idempotencyKey: `key_${n}`,
    timestamp: "2026-12-25T10:00:00.000Z",
  });

  it("counts every debit, less refunds, and ignores earning and staff corrections", async () => {
    const ledger = new ResourceLedgerService();
    await ledger.credit(input("a", 1000, "daily_quest"));
    await ledger.debit(input("a", 120, "cottage_purchase"));
    await ledger.debit(input("a", 30, "tree_spend"));
    await ledger.debit(input("a", 10, "admin_adjustment"));
    await ledger.credit(input("a", 40, "purchase_refund"));
    await ledger.credit(input("b", 500, "daily_quest"));
    await ledger.debit(input("b", 60, "community_kitchen"));
    const spent = ledger.lifetimeSnowflakeSpending();
    expect(spent.get("a" as never)).toBe(110);
    expect(spent.get("b" as never)).toBe(60);
    expect(spent.has("c" as never)).toBe(false);
  });

  it("never goes below zero", async () => {
    const ledger = new ResourceLedgerService();
    await ledger.credit(input("a", 100, "purchase_refund"));
    expect(ledger.lifetimeSnowflakeSpending().has("a" as never)).toBe(false);
  });
});
