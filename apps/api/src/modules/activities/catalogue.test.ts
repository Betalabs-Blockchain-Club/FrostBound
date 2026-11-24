import { describe, expect, it } from "vitest";
import {
  ActivityCatalogueRegistry,
  computeDailyResetWindow,
  defaultActivityCatalogue,
} from "./catalogue.js";

describe("server activity catalogue & daily reset window", () => {
  it("resolves authoritative activity and quest rules by stable ID", () => {
    const greeting = defaultActivityCatalogue.getActivity("daily_greeting");
    expect(greeting?.reward.pointsAwarded).toBe(10);
    expect(greeting?.maxCompletionsPerDay).toBe(1);

    const quest = defaultActivityCatalogue.getQuest("quest_daily_warmth");
    expect(quest?.requiredActivityIds).toEqual([
      "daily_greeting",
      "lantern_lighting",
    ]);
    expect(quest?.reward.pointsAwarded).toBe(30);
  });

  it("computes Asia/Kolkata daily buckets across UTC midnight boundary", () => {
    // 2026-11-24T18:29:59Z is 2026-11-24 23:59:59 IST
    const beforeReset = computeDailyResetWindow(
      new Date("2026-11-24T18:29:59.000Z"),
      "Asia/Kolkata",
    );
    expect(beforeReset.bucketDate).toBe("2026-11-24");
    expect(beforeReset.resetsAt).toBe("2026-11-24T18:30:00.000Z");

    // 2026-11-24T18:30:00Z is 2026-11-25 00:00:00 IST
    const afterReset = computeDailyResetWindow(
      new Date("2026-11-24T18:30:00.000Z"),
      "Asia/Kolkata",
    );
    expect(afterReset.bucketDate).toBe("2026-11-25");
    expect(afterReset.resetsAt).toBe("2026-11-25T18:30:00.000Z");
  });

  it("fails closed when constructed with an invalid catalogue", () => {
    const base = defaultActivityCatalogue.getCatalogue();
    expect(
      () =>
        new ActivityCatalogueRegistry({
          ...base,
          rules: {
            ...base.rules,
            paidPurchasesAwardLeaderboardPoints: true as never,
          },
        }),
    ).toThrow(/Invalid activity catalogue/);
  });
});
