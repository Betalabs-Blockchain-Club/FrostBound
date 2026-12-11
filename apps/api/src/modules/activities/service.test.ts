import { describe, expect, it } from "vitest";
import { ResourceLedgerService } from "./ledger.js";
import { ActivityService } from "./service.js";

describe("ActivityService & ResourceLedgerService (FB-18)", () => {
  it("completes activities with server-authoritative rewards and records auditable ledger entries", async () => {
    const service = new ActivityService();
    const now = new Date("2026-11-24T10:00:00.000Z");

    const result = await service.completeActivity(
      "player_1",
      "daily_greeting",
      { idempotencyKey: "key_greeting_1" },
      now,
    );

    expect(result.deduplicated).toBe(false);
    expect(result.event.pointsAwarded).toBe(10);
    expect(result.balances).toEqual([
      { resource: "snowflakes", quantity: 2 },
      { resource: "bells", quantity: 1 },
    ]);
    expect(result.totalContributionPoints).toBe(10);

    const ledgerPage = service.ledger.getLedgerEntries("player_1");
    expect(ledgerPage.items).toHaveLength(2);
    expect(ledgerPage.items[0]?.sourceType).toBe("free_activity");
    expect(ledgerPage.items[0]?.sourceId).toBe("daily_greeting");
    expect(ledgerPage.items[0]?.reason).toContain("Share a village greeting");
  });

  it("prevents duplicate rewards on sequential or concurrent retries with the same idempotencyKey", async () => {
    const service = new ActivityService();
    const now = new Date("2026-11-24T10:00:00.000Z");

    const [first, second] = await Promise.all([
      service.completeActivity(
        "player_1",
        "daily_greeting",
        { idempotencyKey: "same_key_1" },
        now,
      ),
      service.completeActivity(
        "player_1",
        "daily_greeting",
        { idempotencyKey: "same_key_1" },
        now,
      ),
    ]);

    expect(first.deduplicated).toBe(false);
    expect(second.deduplicated).toBe(true);
    expect(second.event.id).toBe(first.event.id);
    expect(service.getContributionPoints("player_1")).toBe(10);
    expect(service.ledger.getBalanceOf("player_1", "snowflakes")).toBe(2);
  });

  it("enforces daily caps in Asia/Kolkata and resets on the next IST calendar day", async () => {
    const service = new ActivityService();
    const day1 = new Date("2026-11-24T18:15:00.000Z"); // 23:45 IST Nov 24

    await service.completeActivity(
      "player_1",
      "pinecone_forage",
      { idempotencyKey: "forage_1" },
      day1,
    );
    await service.completeActivity(
      "player_1",
      "pinecone_forage",
      { idempotencyKey: "forage_2" },
      day1,
    );

    await expect(
      service.completeActivity(
        "player_1",
        "pinecone_forage",
        { idempotencyKey: "forage_3" },
        day1,
      ),
    ).rejects.toMatchObject({ status: 409, code: "DAILY_CAP_REACHED" });

    // Next IST day: 2026-11-24T18:31:00Z = 00:01 IST Nov 25
    const day2 = new Date("2026-11-24T18:31:00.000Z");
    const day2Result = await service.completeActivity(
      "player_1",
      "pinecone_forage",
      { idempotencyKey: "forage_4" },
      day2,
    );
    expect(day2Result.deduplicated).toBe(false);
    expect(service.ledger.getBalanceOf("player_1", "decorative_supplies")).toBe(
      6,
    );
  });

  it("enforces one-time lifetime caps and automatically awards completed daily quests once", async () => {
    const service = new ActivityService();
    const now = new Date("2026-11-24T10:00:00.000Z");

    await service.completeActivity(
      "player_1",
      "cottage_first_visit",
      { idempotencyKey: "once_1" },
      now,
    );
    await expect(
      service.completeActivity(
        "player_1",
        "cottage_first_visit",
        { idempotencyKey: "once_2" },
        new Date("2026-11-25T10:00:00.000Z"),
      ),
    ).rejects.toMatchObject({ status: 409, code: "ACTIVITY_CAP_REACHED" });

    await service.completeActivity(
      "player_1",
      "daily_greeting",
      { idempotencyKey: "greeting_1" },
      now,
    );
    const lanternResult = await service.completeActivity(
      "player_1",
      "lantern_lighting",
      { idempotencyKey: "lantern_1" },
      now,
    );

    expect(lanternResult.unlockedQuests).toHaveLength(1);
    expect(lanternResult.unlockedQuests[0]?.questId).toBe("quest_daily_warmth");
    expect(lanternResult.unlockedQuests[0]?.pointsAwarded).toBe(30);

    const questView = service.getTodayQuests("player_1", now);
    const warmth = questView.quests.find(
      (q) => q.quest.id === "quest_daily_warmth",
    );
    expect(warmth?.claimedInWindow).toBe(true);
    expect(warmth?.progressCount).toBe(2);
  });

  it("rejects client reward/balance manipulation and prevents negative debits", async () => {
    const service = new ActivityService();
    await expect(
      service.completeActivity("player_1", "daily_greeting", {
        idempotencyKey: "tamper_1",
        rewards: [{ resource: "snowflakes", quantity: 999 }],
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    const ledger = new ResourceLedgerService();
    await expect(
      ledger.debit({
        playerId: "player_1",
        grants: [{ resource: "lanterns", quantity: 1 }],
        sourceType: "tree_spend",
        sourceId: "common_tree",
        reason: "Attempt overspend",
        idempotencyKey: "spend_1",
        timestamp: "2026-11-24T10:00:00.000Z",
      }),
    ).rejects.toThrow(/Insufficient lanterns/);
  });
});
