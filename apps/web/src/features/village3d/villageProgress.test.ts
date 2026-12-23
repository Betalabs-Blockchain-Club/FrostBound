import { describe, expect, it } from "vitest";
import type { TreeState } from "@frostbound/contracts";
import { villageProgress } from "./VillageProgress.js";

const village = (patch: Partial<TreeState>) =>
  ({
    currentStage: 2,
    communityLevel: 15,
    nextStageAt: 20,
    milestones: [0, 10, 20, 30].map((thresholdPoints) => ({ thresholdPoints })),
    ...patch,
  }) as unknown as TreeState;

describe("village progression display", () => {
  it("measures from the current stage to the next", () => {
    expect(villageProgress(village({}))).toMatchObject({
      name: "Awakening",
      percent: 50,
      remaining: 5,
      nextName: "Festive",
      complete: false,
    });
  });

  it("never overflows, and is complete at stage 4", () => {
    expect(villageProgress(village({ communityLevel: 99 }))!.percent).toBe(100);
    expect(
      villageProgress(
        village({ currentStage: 4, communityLevel: 99, nextStageAt: null }),
      ),
    ).toMatchObject({ complete: true, percent: 100, remaining: 0 });
  });

  it("keeps community progress honest under a manual stage", () => {
    expect(
      villageProgress(
        village({
          currentStage: 3,
          automaticStage: 2,
          stageMode: "manual",
        }),
      ),
    ).toMatchObject({ name: "Festive", percent: 50, manual: true });
  });

  it("shows nothing without real numbers", () => {
    expect(villageProgress({ currentStage: 2 } as TreeState)).toBeNull();
  });
});
