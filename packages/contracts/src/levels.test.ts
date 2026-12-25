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
  /** `ups` players each one level up (level 2), the rest at level 1. */
  const village = (size: number, ups: number) =>
    communityStanding(
      Array.from({ length: size }, (_, i) => (i < ups ? 2 : 1)),
    );

  it("adds up the level-ups, and averages the real levels", () => {
    expect(communityStanding([1, 3, 5])).toMatchObject({
      eligiblePlayers: 3,
      communityLevel: 6,
      averageLevel: 3,
    });
    expect(communityStanding([1, 1, 1]).communityLevel).toBe(0);
    expect(communityStanding([])).toMatchObject({ stage: 1, averageLevel: 0 });
  });

  it("has fixed targets whatever the size of the village", () => {
    for (const size of [1, 10, 67, 500])
      expect(village(size, 0).stageThresholds).toEqual([0, 30, 70, 130]);
  });

  it("passes through all four stages in order", () => {
    expect(village(200, 29).stage).toBe(1);
    expect(village(200, 30)).toMatchObject({ stage: 2, nextStageAt: 70 });
    expect(village(200, 69).stage).toBe(2);
    expect(village(200, 70).stage).toBe(3);
    expect(village(200, 129).stage).toBe(3);
    expect(village(200, 130)).toMatchObject({
      stage: 4,
      stageName: "Grand Celebration",
      nextStageAt: null,
    });
  });

  it("never falls below the best the village has reached", () => {
    const peak = village(50, 40).communityLevel;
    const after = communityStanding([1, 1, 2], peak);
    expect(after).toMatchObject({ communityLevel: 40, stage: 2 });
    expect(communityStanding([], 70).stage).toBe(3);
    expect(communityStanding([3, 3], 0).communityLevel).toBe(4);
  });

  it("never goes backwards when more villagers join", () => {
    const before = village(20, 9);
    for (const size of [21, 40, 67, 300]) {
      const after = village(size, 9);
      expect(after.communityLevel).toBe(before.communityLevel);
      expect(after.nextStageAt).toBe(before.nextStageAt);
      expect(after.stage).toBeGreaterThanOrEqual(before.stage);
    }
  });
});
