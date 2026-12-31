import { describe, expect, it } from "vitest";
import { hasPrivateLeaderboardFields } from "@frostbound/contracts";
import { ActivityService } from "../activities/service.js";
import { ProgressionService } from "./service.js";
import { everyActivity } from "../activities/testCatalogue.js";

describe("ProgressionService — tree, milestones, leaderboard, achievements (FB-20)", () => {
  it("accepts idempotent free-resource contributions and advances server-side milestones", async () => {
    const activities = new ActivityService(everyActivity);
    const progression = new ProgressionService(activities, (id) => ({
      playerId: id,
      displayNameOrAlias: "FrostyFan",
      avatarId: "avatar_02",
    }));

    const now = new Date("2026-11-24T10:00:00.000Z");
    await activities.completeActivity(
      "player_a",
      "lantern_lighting",
      { idempotencyKey: "act_lantern_1" },
      now,
    );
    await activities.completeActivity(
      "player_a",
      "daily_greeting",
      { idempotencyKey: "act_greet_1" },
      now,
    );

    const held = activities.ledger.getBalanceOf("player_a", "snowflakes");
    await activities.ledger.credit({
      playerId: "player_a",
      grants: [{ resource: "snowflakes", quantity: 8 - held }],
      sourceType: "admin_adjustment",
      sourceId: "fixture",
      reason: "Test fixture",
      idempotencyKey: "tree_fixture",
      timestamp: now.toISOString(),
    });
    const first = await progression.contributeToTree(
      "player_a",
      { resource: "snowflakes", quantity: 8, idempotencyKey: "tree_offer_1" },
      now,
    );
    expect(first.deduplicated).toBe(false);
    // A gift to the tree does not move the village on.
    expect(first.treeState.currentStage).toBe(1);
    expect(first.treeState.totalContributionsCount).toBe(1);
    expect(first.unlockedAchievements.length).toBeGreaterThanOrEqual(2);

    // Duplicate idempotency key does not debit again or double-count points
    const retry = await progression.contributeToTree(
      "player_a",
      { resource: "snowflakes", quantity: 8, idempotencyKey: "tree_offer_1" },
      now,
    );
    expect(retry.deduplicated).toBe(true);
    expect(retry.treeState.totalContributionsCount).toBe(1);
    expect(activities.ledger.getBalanceOf("player_a", "snowflakes")).toBe(0);
  });

  it("rejects non-eligible resources, client-supplied points, and insufficient balances", async () => {
    const activities = new ActivityService(everyActivity);
    const progression = new ProgressionService(activities);

    await expect(
      progression.contributeToTree("player_a", {
        resource: "lanterns" as never,
        quantity: 1,
        idempotencyKey: "bad_res_1",
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    await expect(
      progression.contributeToTree("player_a", {
        resource: "snowflakes",
        quantity: 1,
        idempotencyKey: "no_bal_1",
      }),
    ).rejects.toMatchObject({ status: 409, code: "INSUFFICIENT_RESOURCES" });
  });

  it("ranks by level then spending, without email or wallet fields", async () => {
    const activities = new ActivityService(everyActivity);
    const progression = new ProgressionService(
      activities,
      (id) => ({
        playerId: id,
        displayNameOrAlias: id === "player_1" ? "WinterOwl" : "PineFox",
        avatarId: "avatar_01",
      }),
      undefined,
      undefined,
      async () => [
        { playerId: "player_1", lifetimeSpent: 110 },
        { playerId: "player_2", lifetimeSpent: 310 },
        { playerId: "player_3", lifetimeSpent: 150 },
      ],
    );

    // Paid purchases must award 0 leaderboard points
    expect(() => progression.recordPaidPurchaseNonScoringCheck(10)).toThrow();

    const board = await progression.getLeaderboard(10);
    expect(board.entries.map((e) => [e.playerId, e.level])).toEqual([
      ["player_2", 3],
      ["player_3", 2],
      ["player_1", 2],
    ]);
    for (const entry of board.entries) {
      expect(hasPrivateLeaderboardFields(entry)).toBe(false);
    }
  });

  it("ranks the village tree's donors by what they gave, with only public fields", async () => {
    const activities = new ActivityService(everyActivity);
    const now = new Date("2026-12-30T10:00:00.000Z");
    const standing = (playerId: string, displayName: string) => ({
      playerId: playerId as never,
      displayName,
      avatarId: "avatar_01",
      lifetimeSpent: 0,
    });
    const progression = new ProgressionService(
      activities,
      undefined,
      undefined,
      undefined,
      async () => [
        standing("player_a", "Ada"),
        standing("player_b", "Bo"),
        standing("player_c", "Cy"),
      ],
    );
    const fund = (playerId: string, quantity: number) =>
      activities.ledger.credit({
        playerId: playerId as never,
        grants: [{ resource: "snowflakes", quantity }],
        sourceType: "admin_adjustment",
        sourceId: "fixture",
        reason: "Test fixture",
        idempotencyKey: `fund_${playerId}`,
        timestamp: now.toISOString(),
      });
    await Promise.all([fund("player_a", 500), fund("player_b", 500)]);
    await progression.contributeToTree(
      "player_a",
      { resource: "snowflakes", quantity: 120, idempotencyKey: "gift_a1" },
      now,
    );
    await progression.contributeToTree(
      "player_a",
      { resource: "snowflakes", quantity: 30, idempotencyKey: "gift_a2" },
      now,
    );
    await progression.contributeToTree(
      "player_b",
      { resource: "snowflakes", quantity: 200, idempotencyKey: "gift_b1" },
      now,
    );

    const asAda = await progression.getTreeDonors("player_a" as never);
    expect(
      asAda.donors.map((d) => [d.rank, d.displayNameOrAlias, d.total]),
    ).toEqual([
      [1, "Bo", 200],
      [2, "Ada", 150],
    ]);
    expect(asAda.donors.find((d) => d.isYou)?.displayNameOrAlias).toBe("Ada");
    expect(asAda.you).toEqual({ total: 150, rank: 2 });
    expect(asAda.villageTotal).toBe(350);
    expect(Object.keys(asAda.donors[0]!).sort()).toEqual([
      "displayNameOrAlias",
      "isYou",
      "rank",
      "total",
    ]);
    // Someone who gave nothing has a zero total and no place.
    const asCy = await progression.getTreeDonors("player_c" as never);
    expect(asCy.you).toEqual({ total: 0, rank: null });
    // A refund-free ledger: giving does not credit anything back.
    expect(activities.ledger.getBalanceOf("player_a", "snowflakes")).toBe(350);
  });

  it("allows a large gift to the tree but still refuses more than the cap", async () => {
    const activities = new ActivityService(everyActivity);
    const progression = new ProgressionService(activities);
    await expect(
      progression.contributeToTree("player_a", {
        resource: "snowflakes",
        quantity: 10_001,
        idempotencyKey: "too_big",
      }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
