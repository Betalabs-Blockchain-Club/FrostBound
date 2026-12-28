import { describe, expect, it } from "vitest";
import { communityStanding, playerLevel } from "./levels.js";

describe("player levels", () => {
  it.each([
    [0, 1, "Newcomer"],
    [99, 1, "Newcomer"],
    [100, 2, "Explorer"],
    [299, 2, "Explorer"],
    [300, 3, "Helper"],
    [699, 3, "Helper"],
    [700, 4, "Veteran"],
    [1299, 4, "Veteran"],
    [1300, 5, "Christmas Legend"],
    [99999, 5, "Christmas Legend"],
  ])("puts %i spent at level %i", (spent, level, title) => {
    expect(playerLevel(spent)).toMatchObject({ level, title });
  });

  it("points at the next threshold, and none at the top", () => {
    expect(playerLevel(120).nextLevelAt).toBe(300);
    expect(playerLevel(1300).nextLevelAt).toBeNull();
  });
});

describe("community level", () => {
  /** A village whose players have spent these amounts, pooled. */
  const pooled = (...spent: number[]) => communityStanding(spent);

  it("pools every player's spending, and averages the real levels", () => {
    expect(pooled(0, 300, 1300)).toMatchObject({
      eligiblePlayers: 3,
      communityLevel: 1600,
      averageLevel: 3,
    });
    expect(pooled(0, 0, 0).communityLevel).toBe(0);
    expect(communityStanding([])).toMatchObject({ stage: 1, averageLevel: 0 });
  });

  it("has fixed targets whatever the size of the village", () => {
    for (const size of [1, 10, 67, 500])
      expect(communityStanding(Array(size).fill(0)).stageThresholds).toEqual([
        0, 3000, 8000, 18000,
      ]);
  });

  it("passes through all four stages in order", () => {
    expect(pooled(2999).stage).toBe(1);
    expect(pooled(3000)).toMatchObject({ stage: 2, nextStageAt: 8000 });
    expect(pooled(7999).stage).toBe(2);
    expect(pooled(8000).stage).toBe(3);
    expect(pooled(17999).stage).toBe(3);
    expect(pooled(18000)).toMatchObject({
      stage: 4,
      stageName: "Grand Celebration",
      nextStageAt: null,
    });
  });

  it("lets a few dedicated players carry the village, with no cap each", () => {
    expect(pooled(20000).stage).toBe(4);
    expect(pooled(6000, 6000, 6000).stage).toBe(4);
    expect(pooled(1500, 1500).stage).toBe(2);
  });

  it("never falls below the best the village has reached", () => {
    const peak = pooled(2500, 1000).communityLevel;
    const after = communityStanding([100], peak);
    expect(after).toMatchObject({ communityLevel: 3500, stage: 2 });
    expect(communityStanding([], 8000).stage).toBe(3);
  });

  it("never goes backwards when more villagers join", () => {
    const before = pooled(1000, 1000);
    for (const extra of [0, 20, 500]) {
      const after = communityStanding([1000, 1000, ...Array(extra).fill(0)]);
      expect(after.communityLevel).toBe(before.communityLevel);
      expect(after.nextStageAt).toBe(before.nextStageAt);
      expect(after.stage).toBeGreaterThanOrEqual(before.stage);
    }
  });
});
