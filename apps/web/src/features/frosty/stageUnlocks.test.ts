import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isLocationLocked,
  type VillageStage,
} from "../village3d/stages/stages.js";
import {
  STAGE_NEWS,
  loadSeenStage,
  saveSeenStage,
  unlocksBetween,
} from "./stageUnlocks.js";

describe("what opens at each village stage", () => {
  it("only promises places that really open at that stage", () => {
    for (const stage of [2, 3, 4] as const)
      for (const unlock of STAGE_NEWS[stage].unlocks) {
        if (!unlock.place) continue;
        expect(
          isLocationLocked((stage - 1) as VillageStage, unlock.place),
          unlock.label,
        ).toBe(true);
        expect(isLocationLocked(stage, unlock.place), unlock.label).toBe(false);
      }
  });

  it("lists every place that opens, so nothing new is left out", () => {
    const ids = [
      "candy-shop",
      "ornament-shop",
      "tree-lot",
      "hot-cocoa-stand",
      "reindeer-stable",
      "santas-workshop",
      "santas-sack",
      "lights-shop",
    ];
    const listed = [2, 3, 4].flatMap((s) =>
      STAGE_NEWS[s as 2 | 3 | 4].unlocks.map((u) => u.place),
    );
    for (const id of ids) expect(listed).toContain(id);
  });

  it("adds up the stages a player skipped", () => {
    expect(unlocksBetween(1, 2)).toEqual(STAGE_NEWS[2].unlocks);
    expect(unlocksBetween(0, 3)).toHaveLength(
      STAGE_NEWS[2].unlocks.length + STAGE_NEWS[3].unlocks.length,
    );
    expect(unlocksBetween(3, 4)).toEqual(STAGE_NEWS[4].unlocks);
    expect(unlocksBetween(4, 4)).toEqual([]);
  });

  it("keeps the text short: a line and a short label for each picture", () => {
    for (const stage of [2, 3, 4] as const) {
      expect(
        STAGE_NEWS[stage].line.split(/[.!?]/).filter(Boolean),
      ).toHaveLength(1);
      for (const unlock of STAGE_NEWS[stage].unlocks)
        expect(unlock.label.length).toBeLessThanOrEqual(20);
    }
  });
});

describe("the stage the player has been told about", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("starts at none and only ever rises", () => {
    expect(loadSeenStage("p1")).toBe(0);
    saveSeenStage("p1", 3);
    saveSeenStage("p1", 2);
    expect(loadSeenStage("p1")).toBe(3);
    expect(loadSeenStage("p2")).toBe(0);
  });
});
