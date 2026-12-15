import { describe, expect, it } from "vitest";
import {
  hasPrivateLeaderboardFields,
  sanitizeLeaderboardEntry,
  validateTreeContributionPayload,
} from "./progression.js";

describe("progression & leaderboard contracts (FB-20)", () => {
  it("validates tree contribution payloads and rejects client-supplied points or non-eligible resources", () => {
    expect(
      validateTreeContributionPayload({
        resource: "snowflakes",
        quantity: 2,
        idempotencyKey: "tree_key_01",
      }),
    ).toEqual({
      valid: true,
      data: {
        resource: "snowflakes",
        quantity: 2,
        idempotencyKey: "tree_key_01",
      },
    });

    expect(
      validateTreeContributionPayload({
        resource: "pol",
        quantity: 1,
        idempotencyKey: "tree_key_02",
      }).valid,
    ).toBe(false);

    expect(
      validateTreeContributionPayload({
        resource: "snowflakes",
        quantity: 1,
        idempotencyKey: "tree_key_03",
        pointsAwarded: 999,
      }).valid,
    ).toBe(false);
  });

  it("strips private email and wallet fields from public leaderboard entries", () => {
    const raw = {
      rank: 1,
      playerId: "player_1",
      displayNameOrAlias: "Snowfall",
      avatarId: "avatar_01",
      level: 2,
      title: "Explorer",
      lifetimeSpent: 120,
      achievementCount: 2,
      email: "student@college.edu",
      walletAddress: "0x1234",
    };
    expect(hasPrivateLeaderboardFields(raw)).toBe(true);
    const sanitized = sanitizeLeaderboardEntry(raw);
    expect(hasPrivateLeaderboardFields(sanitized)).toBe(false);
    expect(Object.keys(sanitized)).toEqual([
      "rank",
      "playerId",
      "displayNameOrAlias",
      "avatarId",
      "level",
      "title",
      "lifetimeSpent",
      "achievementCount",
    ]);
  });
});
