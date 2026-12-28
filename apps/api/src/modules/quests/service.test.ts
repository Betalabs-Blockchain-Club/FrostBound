import {
  QUEST_BANK,
  QUEST_LOCALITIES,
  markerAt,
  verifyAnswer,
  type QuestGame,
} from "@frostbound/contracts";
import { describe, expect, it } from "vitest";
import { ActivityService } from "../activities/service.js";
import { MemoryQuestRepository } from "./repository.js";
import { DailyQuestService } from "./service.js";

const NOON = new Date("2026-12-13T06:30:00Z");

/** A right answer for the games whose answer can be read off the quest. */
function answer(play: QuestGame): unknown {
  if (play.game === "sort") return play.items.map(([, bin]) => bin);
  if (play.game === "sequence")
    return play.reverse ? [...play.sequence].reverse() : play.sequence;
  if (play.game === "pairs")
    return [...new Set(play.cards)].flatMap((face) =>
      play.cards.flatMap((card, i) => (card === face ? [i] : [])),
    );
  if (play.game === "timing") {
    const taps: number[] = [];
    for (let sweep = 0; taps.length < play.hits; sweep++)
      for (let ms = 0; ms < play.periodMs / 2; ms += 5) {
        const at = (sweep * play.periodMs) / 2 + ms;
        const value = markerAt(at, play.periodMs);
        if (value < play.zone[0] || value > play.zone[1]) continue;
        if (at - (taps.at(-1) ?? -500) >= 150) taps.push(Math.ceil(at));
        break;
      }
    return taps;
  }
  return null;
}

function setup() {
  const activities = new ActivityService();
  const service = new DailyQuestService(
    activities,
    new MemoryQuestRepository(),
  );
  return { activities, service };
}

/** A player and quest of today's whose answer this test can write. */
async function playable(service: DailyQuestService) {
  const board = await service.board("p1", "kitchen", NOON);
  const quest = board.quests.find((q) => verifyAnswer(q.play, answer(q.play)))!;
  return { board, quest };
}

describe("DailyQuestService", () => {
  it("gives each player six of the locality's own, stable all day", async () => {
    const { service } = setup();
    for (const locality of QUEST_LOCALITIES) {
      const first = await service.board("p1", locality, NOON);
      expect(first.quests).toHaveLength(6);
      expect(first.quests.every((q) => q.locality === locality)).toBe(true);
      expect(first.shortage).toBeNull();
      const late = new Date("2026-12-13T18:29:00Z");
      const again = await service.board("p1", locality, late);
      expect(again.quests.map((q) => q.id)).toEqual(
        first.quests.map((q) => q.id),
      );
      const tomorrow = await service.board(
        "p1",
        locality,
        new Date("2026-12-13T18:31:00Z"),
      );
      expect(tomorrow.date).toBe("2026-12-14");
      expect(tomorrow.quests.map((q) => q.id)).not.toEqual(
        first.quests.map((q) => q.id),
      );
    }
  });

  it("tops up a day already begun when a place offers more, keeping what was given", async () => {
    let count = 3;
    const service = new DailyQuestService(
      new ActivityService(),
      new MemoryQuestRepository(),
      () => QUEST_BANK,
      () => count,
    );
    const before = await service.board("p1", "kitchen", NOON);
    expect(before.quests).toHaveLength(3);
    count = 6;
    const after = await service.board("p1", "kitchen", NOON);
    expect(after.quests).toHaveLength(6);
    expect(after.quests.slice(0, 3).map((q) => q.id)).toEqual(
      before.quests.map((q) => q.id),
    );
    expect(new Set(after.quests.map((q) => q.id)).size).toBe(6);
    expect(after.shortage).toBeNull();
    const again = await service.board("p1", "kitchen", NOON);
    expect(again.quests.map((q) => q.id)).toEqual(
      after.quests.map((q) => q.id),
    );
  });

  it("rewards a solved quest exactly once, even when asked twice at once", async () => {
    const { activities, service } = setup();
    const { quest } = await playable(service);
    const body = { answer: answer(quest.play) };
    const results = await Promise.all([
      service.complete("p1", quest.id, body, NOON),
      service.complete("p1", quest.id, body, NOON),
    ]);
    expect(results.map((r) => r.alreadyCompleted).sort()).toEqual([
      false,
      true,
    ]);
    const [grant] = quest.reward.resources;
    expect(activities.ledger.getBalanceOf("p1", grant!.resource)).toBe(
      grant!.quantity,
    );
    const board = await service.board("p1", "kitchen", NOON);
    expect(board.quests.find((q) => q.id === quest.id)!.completed).toBe(true);
  });

  it("refuses wrong answers, unassigned quests and unknown places", async () => {
    const { service } = setup();
    const { board, quest } = await playable(service);
    await expect(
      service.complete("p1", quest.id, { answer: [], points: 999 }, NOON),
    ).rejects.toMatchObject({ code: "QUEST_NOT_SOLVED" });
    const other = QUEST_BANK.find(
      (q) =>
        q.locality === "kitchen" && !board.quests.some((b) => b.id === q.id),
    )!;
    await expect(
      service.complete("p1", other.id, { answer: [] }, NOON),
    ).rejects.toMatchObject({ code: "QUEST_NOT_ASSIGNED" });
    await expect(service.board("p1", "wallet", NOON)).rejects.toMatchObject({
      code: "LOCALITY_NOT_FOUND",
    });
  });

  it("leaves the storyline quest untouched", async () => {
    const { activities, service } = setup();
    const story = () =>
      activities
        .getTodayQuests("p1", NOON)
        .quests.find((q) => q.quest.id === "quest_welcome_settler");
    const before = story();
    const { quest } = await playable(service);
    await service.complete(
      "p1",
      quest.id,
      { answer: answer(quest.play) },
      NOON,
    );
    expect(before).toBeDefined();
    expect(story()).toEqual(before);
  });
});
