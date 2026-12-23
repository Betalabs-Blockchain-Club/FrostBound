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
  const village = (size: number, level: number, raised: number) =>
    communityStanding(
      Array.from({ length: size }, (_, i) => (i < raised ? level : 1)),
    );

  it("adds up the players' levels", () => {
    expect(communityStanding([1, 3, 5])).toMatchObject({
      eligiblePlayers: 3,
      communityLevel: 9,
      averageLevel: 3,
    });
    expect(communityStanding([])).toMatchObject({ stage: 1, averageLevel: 0 });
  });

  it("passes through all four stages in order", () => {
    expect(village(20, 2, 9).stage).toBe(1);
    expect(village(20, 2, 10).stage).toBe(2);
    expect(village(20, 3, 12).stage).toBe(2);
    expect(village(20, 3, 13).stage).toBe(3);
    expect(village(20, 5, 11).stage).toBe(3);
    expect(village(20, 5, 12)).toMatchObject({
      stage: 4,
      stageName: "Grand Celebration",
      nextStageAt: null,
    });
  });

  it("asks more of a bigger village, and of a tiny one not too little", () => {
    expect(village(10, 2, 5).stage).toBe(2);
    expect(village(100, 2, 5).stage).toBe(1);
    expect(village(1, 5, 1).stage).toBe(1);
  });
});
