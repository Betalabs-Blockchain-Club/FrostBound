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
