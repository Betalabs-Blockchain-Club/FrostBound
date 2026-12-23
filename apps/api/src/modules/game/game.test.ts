import { describe, expect, it } from "vitest";
import { QUEST_BANK } from "@frostbound/contracts";
import { GameSettingsService } from "./settings.js";
import { ProgressionService } from "../progression/service.js";

describe("game settings", () => {
  it("overrides the village stage both ways and returns to automatic", async () => {
    const game = new GameSettingsService();
    const progression = new ProgressionService({
      ledger: {},
    } as never);
    progression.stageOverride = () => game.get().stage?.stage ?? null;
    const automatic = await progression.getTreeState();
    expect(automatic.stageMode).toBe("automatic");

    for (const stage of [4, 2, 1]) {
      await game.change("admin", "stage", "village", { stage }, "event night");
      const tree = await progression.getTreeState();
      expect(tree).toMatchObject({ currentStage: stage, stageMode: "manual" });
    }
    await game.change("admin", "stage", "village", null, "event over");
    expect(await progression.getTreeState()).toMatchObject({
      currentStage: automatic.currentStage,
      stageMode: "automatic",
    });
    const [last, previous] = game.history();
    expect(last).toMatchObject({ actorId: "admin", next: null });
    expect(last!.previous).toMatchObject({ stage: 1 });
    expect(previous!.previous).toMatchObject({ stage: 2 });
    expect(previous!.next).toMatchObject({ stage: 1 });
  });

  it("edits, disables and adds quests", async () => {
    const game = new GameSettingsService();
    const [first, second] = QUEST_BANK;
    await game.change("a", "quests", first!.id, { reward: 4 }, "tuning");
    await game.change("a", "quests", second!.id, { enabled: false }, "broken");
    await game.change(
      "a",
      "quests",
      "custom_one",
      {
        templateId: second!.id,
        locality: second!.locality,
        title: "New quest",
        objective: "Do it",
      },
      "new",
    );
    const bank = game.questBank();
    expect(
      bank.find((q) => q.id === first!.id)!.reward.resources[0]!.quantity,
    ).toBe(4);
    expect(bank.some((q) => q.id === second!.id)).toBe(false);
    expect(bank.find((q) => q.id === "custom_one")!.title).toBe("New quest");
  });

  it("controls rotation", async () => {
    const game = new GameSettingsService(
      undefined,
      () => new Date("2026-12-14T00:00:00Z"),
    );
    expect(game.dailyCount("bakery")).toBe(3);
    await game.change(
      "a",
      "rotation",
      "bakery",
      { enabled: false, count: 3 },
      "x",
    );
    expect(game.dailyCount("bakery")).toBe(0);
  });
});
