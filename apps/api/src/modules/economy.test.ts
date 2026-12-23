/** Snowflakes are the only currency, and only quests earn them. */
import { describe, expect, it } from "vitest";
import {
  AUTHORITATIVE_ACTIVITIES,
  ACTIVITY_CATALOGUE_SNAPSHOT,
  QUEST_BANK,
  RESOURCE_TYPES,
} from "@frostbound/contracts";
import { ResourceLedgerService } from "./activities/ledger.js";

describe("the snowflake economy", () => {
  it("has exactly one currency", () => {
    expect(RESOURCE_TYPES).toEqual(["snowflakes"]);
  });

  it("pays for no activity, visit or composite of them", () => {
    for (const rule of [
      ...AUTHORITATIVE_ACTIVITIES,
      ...ACTIVITY_CATALOGUE_SNAPSHOT.quests,
    ])
      expect(rule.reward.resources, rule.id).toEqual([]);
  });

  it("sets each daily quest's snowflake reward by difficulty", () => {
    const amounts = new Set<number>();
    for (const quest of QUEST_BANK) {
      expect(quest.reward.resources.map((r) => r.resource)).toEqual([
        "snowflakes",
      ]);
      amounts.add(quest.reward.resources[0]!.quantity);
    }
    expect([...amounts].sort()).toEqual([20, 30, 50]);
  });

  it("cannot be overspent by simultaneous purchases", async () => {
    const ledger = new ResourceLedgerService();
    const move = (key: string, quantity: number) => ({
      playerId: "player_a",
      grants: [{ resource: "snowflakes" as const, quantity }],
      sourceType: "admin_adjustment" as const,
      sourceId: key,
      reason: "test",
      idempotencyKey: key,
      timestamp: "2026-12-13T00:00:00.000Z",
    });
    await ledger.credit(move("start", 10));
    const results = await Promise.allSettled(
      ["a", "b", "c"].map((key) =>
        ledger.debitWithTransaction(move(key, 7), async () => undefined),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(ledger.getBalanceOf("player_a", "snowflakes")).toBe(3);
  });
});
