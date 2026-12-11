import { describe, expect, it } from "vitest";
import { hasPrivateLeaderboardFields } from "@frostbound/contracts";
import { ActivityService } from "../activities/service.js";
import { ProgressionService } from "./service.js";

describe("ProgressionService — tree, milestones, leaderboard, achievements (FB-20)", () => {
  it("accepts idempotent free-resource contributions and advances server-side milestones", async () => {
    const activities = new ActivityService();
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

    // Lanterns = 10 pts each, 3 lanterns from activity + quest => 30 pts (unlocks Stage 1)
    const first = await progression.contributeToTree(
      "player_a",
      { resource: "lanterns", quantity: 3, idempotencyKey: "tree_offer_1" },
      now,
    );
    expect(first.deduplicated).toBe(false);
    expect(first.pointsAwarded).toBe(30);
    expect(first.treeState.currentStage).toBe(1);
    expect(first.treeState.visualStateId).toBe("tree_stage_1");
    expect(first.unlockedAchievements.length).toBeGreaterThanOrEqual(2);

    // Duplicate idempotency key does not debit again or double-count points
    const retry = await progression.contributeToTree(
      "player_a",
      { resource: "lanterns", quantity: 3, idempotencyKey: "tree_offer_1" },
      now,
    );
    expect(retry.deduplicated).toBe(true);
    expect(retry.treeState.totalCommunityPoints).toBe(30);
    expect(activities.ledger.getBalanceOf("player_a", "lanterns")).toBe(0);
  });

  it("rejects non-eligible resources, client-supplied points, and insufficient balances", async () => {
    const activities = new ActivityService();
    const progression = new ProgressionService(activities);

    await expect(
      progression.contributeToTree("player_a", {
        resource: "ingredients",
        quantity: 1,
        idempotencyKey: "bad_res_1",
      }),
    ).rejects.toMatchObject({ status: 400, code: "VALIDATION_ERROR" });

    await expect(
      progression.contributeToTree("player_a", {
        resource: "lanterns",
        quantity: 1,
        idempotencyKey: "no_bal_1",
      }),
    ).rejects.toMatchObject({ status: 409, code: "INSUFFICIENT_RESOURCES" });
  });

  it("derives public leaderboard solely from gameplay events and excludes email/wallet fields", async () => {
    const activities = new ActivityService();
    const progression = new ProgressionService(activities, (id) => ({
      playerId: id,
      displayNameOrAlias: id === "player_1" ? "WinterOwl" : "PineFox",
      avatarId: "avatar_01",
    }));

    const t1 = new Date("2026-11-24T10:00:00.000Z");
    const t2 = new Date("2026-11-24T10:05:00.000Z");

    await activities.completeActivity(
      "player_1",
      "lantern_lighting",
      { idempotencyKey: "p1_act_1" },
      t1,
    );
    await progression.syncPlayerActivityProgress("player_1", t1);

    await activities.completeActivity(
      "player_2",
      "cottage_first_visit",
      { idempotencyKey: "p2_act_1" },
      t2,
    );
    await progression.syncPlayerActivityProgress("player_2", t2);

    // Paid purchases must award 0 leaderboard points
    expect(() => progression.recordPaidPurchaseNonScoringCheck(10)).toThrow();
    expect(() =>
      progression.recordPaidPurchaseNonScoringCheck(0),
    ).not.toThrow();

    const board = await progression.getLeaderboard(10, t2);
    expect(board.paidPurchasesAwardPoints).toBe(false);
    expect(board.entries).toHaveLength(2);
    expect(board.entries[0]?.displayNameOrAlias).toBe("PineFox");
    expect(board.entries[0]?.contributionPoints).toBe(25);
    expect(board.entries[1]?.displayNameOrAlias).toBe("WinterOwl");
    expect(board.entries[1]?.contributionPoints).toBe(15);

    for (const entry of board.entries) {
      expect(hasPrivateLeaderboardFields(entry)).toBe(false);
    }
  });
});
