import { describe, expect, it } from "vitest";
import {
  ACTIVITY_CATALOGUE_SNAPSHOT,
  activityCatalogueFixtures,
  assertPaidActionZeroPoints,
  isValidActivityRewardRule,
  isValidResourceType,
  validateActivityCatalogue,
} from "./activities.js";

describe("activity & quest catalogue contracts", () => {
  it("validates the authoritative catalogue snapshot", () => {
    const result = validateActivityCatalogue(ACTIVITY_CATALOGUE_SNAPSHOT);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it("rejects unknown resource types and client-side or non-zero ungranted points", () => {
    expect(isValidResourceType("snowflakes")).toBe(true);
    expect(isValidResourceType("pol")).toBe(false);

    expect(
      isValidActivityRewardRule({
        resources: [{ resource: "bells", quantity: 1 }],
        pointsAwarded: 10,
        grantsLeaderboardPoints: true,
        sourceType: "free_activity",
      }),
    ).toBe(true);

    expect(
      isValidActivityRewardRule({
        resources: [{ resource: "bells", quantity: 1 }],
        pointsAwarded: 10,
        grantsLeaderboardPoints: false,
        sourceType: "free_activity",
      }),
    ).toBe(false);

    expect(() => assertPaidActionZeroPoints(0)).not.toThrow();
    expect(() => assertPaidActionZeroPoints(5)).toThrow();
  });

  it("rejects duplicate IDs or quests referencing missing activities", () => {
    const firstQuest = ACTIVITY_CATALOGUE_SNAPSHOT.quests[0]!;
    const broken = {
      ...ACTIVITY_CATALOGUE_SNAPSHOT,
      quests: [
        {
          ...firstQuest,
          requiredActivityIds: ["missing_activity"],
        },
      ],
    };
    const result = validateActivityCatalogue(broken);
    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("missing_activity"))).toBe(
      true,
    );
  });

  it("provides UI fixtures with all expected activity statuses", () => {
    const statuses = new Set(
      activityCatalogueFixtures.statuses.map((s) => s.status),
    );
    expect(statuses).toEqual(
      new Set(["available", "completed", "capped", "unavailable"]),
    );
  });

  it("validates activity completion payloads and rejects client reward overrides", async () => {
    const { validateCompletionPayload } = await import("./activities.js");
    expect(
      validateCompletionPayload({
        idempotencyKey: "req_key_01",
        evidence: { locationId: "village_square", note: "Happy winter!" },
      }),
    ).toEqual({
      valid: true,
      data: {
        idempotencyKey: "req_key_01",
        evidence: { locationId: "village_square", note: "Happy winter!" },
      },
    });

    expect(
      validateCompletionPayload({
        idempotencyKey: "req_key_02",
        rewards: [{ resource: "snowflakes", quantity: 999 }],
      }).valid,
    ).toBe(false);

    expect(
      validateCompletionPayload({
        idempotencyKey: "req_key_03",
        pointsAwarded: 5000,
      }).valid,
    ).toBe(false);
  });
});
