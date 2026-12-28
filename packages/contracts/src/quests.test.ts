import { describe, expect, it } from "vitest";
import { QUEST_BANK } from "./questBank.js";
import {
  QUEST_LOCALITIES,
  arrangeHolds,
  chooseDailyQuests,
  istDay,
  markerAt,
  move,
  findCell,
  pressLight,
  stars,
  verifyAnswer,
  type Direction,
  type Quest,
  type QuestGame,
  type QuestHistory,
} from "./quests.js";

/** A correct answer found by searching, or null when there is none. */
export function solve(play: QuestGame): unknown {
  switch (play.game) {
    case "sort":
      return play.items.map(([, bin]) => bin);
    case "sequence":
      return play.reverse ? [...play.sequence].reverse() : play.sequence;
    case "pick": {
      const counts: number[] = [];
      const search = (i: number): number[] | null => {
        if (i === play.items.length)
          return verifyAnswer(play, counts) ? [...counts] : null;
        for (let n = 0; n <= play.items[i]![2]; n++) {
          counts[i] = n;
          const found = search(i + 1);
          if (found) return found;
        }
        return null;
      };
      return search(0);
    }
    case "pairs":
      return [...new Set(play.cards)].flatMap((face) =>
        play.cards.flatMap((card, i) => (card === face ? [i] : [])),
      );
    case "lights": {
      // Pressing a tile twice undoes it, so each is pressed once or not.
      const cells = play.size * play.size;
      let best: number[] | null = null;
      for (let mask = 0; mask < 1 << cells; mask++) {
        const presses = [...Array(cells).keys()].filter((i) => mask & (1 << i));
        if (best && presses.length >= best.length) continue;
        let board = [...Array(cells).keys()].map((i) => !play.dark.includes(i));
        for (const i of presses) board = pressLight(board, i, play.size);
        if (board.every(Boolean)) best = presses;
      }
      return best;
    }
    case "path": {
      const all = stars(play.map);
      const start = findCell(play.map, "S");
      const queue = [{ at: start, got: 0, route: "" }];
      const seen = new Set<string>();
      while (queue.length) {
        const { at, got, route } = queue.shift()!;
        if (got === (1 << all.length) - 1 && play.map[at[1]]![at[0]] === "E")
          return route;
        for (const d of "UDLR") {
          const next = move(play.map, at, d as Direction, play.ice);
          let mask = got;
          for (const cell of next.passed)
            if (all.includes(cell)) mask |= 1 << all.indexOf(cell);
          const key = `${next.at}|${mask}`;
          if (!seen.has(key)) {
            seen.add(key);
            queue.push({ at: next.at, got: mask, route: route + d });
          }
        }
      }
      return null;
    }
    case "timing": {
      const taps: number[] = [];
      let sweep = -1;
      for (let ms = 200; taps.length < play.hits && ms < 600_000; ms += 10) {
        const value = markerAt(ms, play.periodMs);
        const now = Math.floor((ms / play.periodMs) * 2);
        if (now !== sweep && value >= play.zone[0] && value <= play.zone[1]) {
          if (taps.length && ms - taps.at(-1)! < 150) continue;
          taps.push(ms);
          sweep = now;
        }
      }
      return taps;
    }
    case "arrange": {
      const cells: number[] = [];
      const search = (i: number): number[] | null => {
        if (i === play.pieces.length)
          return play.rules.every((rule) =>
            arrangeHolds(rule, cells, play.cols, play.rows),
          )
            ? [...cells]
            : null;
        for (let cell = 0; cell < play.cols * play.rows; cell++) {
          if (cells.slice(0, i).includes(cell)) continue;
          cells[i] = cell;
          const found = search(i + 1);
          if (found) return found;
        }
        return null;
      };
      return search(0);
    }
  }
}

const day = (n: number) =>
  new Date(Date.UTC(2026, 11, 1 + n)).toISOString().slice(0, 10);

describe("the quest bank", () => {
  it("gives every locality its own ten distinct quests", () => {
    expect(QUEST_BANK).toHaveLength(100);
    for (const locality of QUEST_LOCALITIES) {
      const own = QUEST_BANK.filter((q) => q.locality === locality);
      expect(own, locality).toHaveLength(10);
      expect(new Set(own.map((q) => q.play.game)).size).toBeGreaterThanOrEqual(
        4,
      );
      for (const quest of own) expect(quest.id).toMatch(`${locality}.`);
    }
    for (const read of [
      (q: Quest) => q.id,
      (q: Quest) => q.title,
      (q: Quest) => JSON.stringify(q.play),
    ])
      expect(new Set(QUEST_BANK.map(read)).size).toBe(QUEST_BANK.length);
  });

  it("has a solution for every quest within its limits", () => {
    for (const quest of QUEST_BANK) {
      const answer = solve(quest.play);
      expect(answer, quest.id).not.toBeNull();
      expect(verifyAnswer(quest.play, answer), quest.id).toBe(true);
    }
  });

  it("states the limit it enforces", () => {
    for (const { id, objective, play } of QUEST_BANK) {
      const limit =
        play.game === "pairs"
          ? play.maxTurns
          : play.game === "lights" || play.game === "path"
            ? play.maxMoves
            : null;
      if (limit !== null)
        expect(objective, id).toMatch(
          new RegExp(`\\b${limit} (turns|presses|moves|steps)\\b`),
        );
    }
  });

  it("refuses empty, wrong and malformed answers", () => {
    for (const quest of QUEST_BANK)
      for (const bad of [null, [], "", {}, [-1], [999], "XX", [1.5]])
        expect(verifyAnswer(quest.play, bad), quest.id).toBe(false);
  });
});

describe("the daily pick", () => {
  it("ends the day at midnight IST", () => {
    expect(istDay(new Date("2026-12-01T18:29:59Z")).date).toBe("2026-12-01");
    expect(istDay(new Date("2026-12-01T18:30:00Z")).date).toBe("2026-12-02");
    expect(istDay(new Date("2026-12-01T10:00:00Z")).resetsAt).toBe(
      "2026-12-01T18:30:00.000Z",
    );
  });

  it("offers six of the locality's own, varied, and never a copy of yesterday", () => {
    for (const locality of QUEST_LOCALITIES) {
      const history: QuestHistory = { assigned: [], completed: [] };
      const offered = new Set<string>();
      for (let n = 0; n < 14; n++) {
        const ids = chooseDailyQuests(
          QUEST_BANK,
          locality,
          "p1",
          day(n),
          history,
        );
        const picked = ids.map((id) => QUEST_BANK.find((q) => q.id === id)!);
        expect(new Set(ids).size).toBe(6);
        expect(picked.every((q) => q.locality === locality)).toBe(true);
        const kinds = new Set(
          QUEST_BANK.filter((q) => q.locality === locality).map(
            (q) => q.play.game,
          ),
        ).size;
        expect(
          new Set(picked.map((q) => q.play.game)).size,
        ).toBeGreaterThanOrEqual(Math.min(3, kinds));
        const yesterday = history.assigned.at(-1)?.questIds ?? [];
        // Ten quests a place and six a day: some repeats are unavoidable (two
        // at the least), but the day is never simply yesterday's again.
        expect(ids.filter((id) => yesterday.includes(id)).length).toBeLessThan(
          6,
        );
        for (const id of ids) offered.add(id);
        history.assigned.push({ date: day(n), questIds: ids });
        history.completed.push({ date: day(n), questId: ids[0]! });
      }
      // The whole pool comes round over a fortnight.
      expect(offered.size).toBe(
        QUEST_BANK.filter((q) => q.locality === locality).length,
      );
    }
  });

  it("holds hard quests back until two are done", () => {
    for (let player = 0; player < 30; player++) {
      const ids = chooseDailyQuests(
        QUEST_BANK,
        "kitchen",
        `p${player}`,
        day(0),
        { assigned: [], completed: [] },
      );
      for (const id of ids)
        expect(QUEST_BANK.find((q) => q.id === id)!.difficulty).not.toBe(
          "hard",
        );
    }
  });
});
