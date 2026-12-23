/**
 * Daily locality quests: the mini-game rules, the checks the server runs on an
 * answer, and the daily pick. Pure, so the API and the demo share it.
 */
import type { ResourceType } from "./activities.js";

export const QUEST_LOCALITIES = [
  "market",
  "kitchen",
  "workshop",
  "tree",
  "rink",
  "stable",
  "snow",
  "cottage",
  "postoffice",
  "observatory",
] as const;
export type QuestLocality = (typeof QUEST_LOCALITIES)[number];

export type QuestDifficulty = "easy" | "medium" | "hard";

export type QuestGame =
  /** Put every item in its bin. */
  | { game: "sort"; bins: string[]; items: [label: string, bin: number][] }
  /** Watch symbols, then repeat them, possibly backwards. */
  | {
      game: "sequence";
      symbols: string[];
      sequence: number[];
      reverse: boolean;
    }
  /** Choose quantities that add up exactly, within the limits. */
  | {
      game: "pick";
      unit: string;
      items: [label: string, value: number, max: number][];
      target: number;
      maxPieces: number;
      /** Items that must be used at least once. */
      must: number[];
    }
  /** Find every pair of cards within a number of turns. */
  | { game: "pairs"; cards: string[]; maxTurns: number }
  /** A press toggles a tile and its neighbours; light them all. */
  | { game: "lights"; size: number; dark: number[]; maxMoves: number }
  /**
   * Collect every `*` and stop on `E`, from `S`; `#` blocks. On ice a move
   * carries on until something stops it.
   */
  | { game: "path"; map: string[]; ice: boolean; maxMoves: number }
  /** Tap while the marker, sweeping to and fro, is inside the zone. */
  | {
      game: "timing";
      hits: number;
      periodMs: number;
      zone: [from: number, to: number];
      maxMisses: number;
    }
  /** Place every piece on a small grid so that all the rules hold. */
  | {
      game: "arrange";
      cols: number;
      rows: number;
      pieces: string[];
      rules: ArrangeRule[];
    };
export type QuestGameId = QuestGame["game"];

export type ArrangeRule =
  /** Two pieces side by side, or deliberately not. */
  | { kind: "touch" | "apart"; a: number; b: number }
  /** On the outer ring, or in a corner. */
  | { kind: "edge" | "corner"; a: number }
  | { kind: "row"; a: number; row: number }
  | { kind: "column"; a: number; column: number }
  /** `a` somewhere to the left of `b`. */
  | { kind: "leftOf"; a: number; b: number };

export interface QuestReward {
  resources: { resource: ResourceType; quantity: number }[];
}

export interface Quest {
  id: string;
  locality: QuestLocality;
  title: string;
  description: string;
  objective: string;
  difficulty: QuestDifficulty;
  play: QuestGame;
  reward: QuestReward;
  /** Days after completion before it may be offered again. */
  cooldownDays: number;
  /** Eligibility: quests already completed in this locality. */
  requiresCompletions: number;
}

export interface DailyQuest extends Quest {
  completed: boolean;
}

export interface DailyQuestBoard {
  locality: QuestLocality;
  date: string;
  resetsAt: string;
  quests: DailyQuest[];
  /** Set when the pool cannot fill three places. */
  shortage: string | null;
}

export interface QuestCompletionResult {
  questId: string;
  reward: QuestReward;
  /** True when this completion had already been rewarded. */
  alreadyCompleted: boolean;
}

export const DAILY_QUEST_COUNT = 3;

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

/** The IST calendar day, and the instant it ends. India has no summer time. */
export function istDay(now: Date): { date: string; resetsAt: string } {
  const date = new Date(now.getTime() + IST_OFFSET_MS)
    .toISOString()
    .slice(0, 10);
  const next = Date.parse(`${date}T00:00:00Z`) + 86_400_000 - IST_OFFSET_MS;
  return { date, resetsAt: new Date(next).toISOString() };
}

/* ── Checking answers ─────────────────────────────────────────────────── */

const isInt = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) &&
  (value as number) >= min &&
  (value as number) <= max;

const ints = (value: unknown, max: number, limit = 200): value is number[] =>
  Array.isArray(value) &&
  value.length <= limit &&
  value.every((entry) => isInt(entry, 0, max));

export function neighbours(cell: number, cols: number, rows: number) {
  const [x, y] = [cell % cols, Math.floor(cell / cols)];
  const out: number[] = [];
  if (x > 0) out.push(cell - 1);
  if (x < cols - 1) out.push(cell + 1);
  if (y > 0) out.push(cell - cols);
  if (y < rows - 1) out.push(cell + cols);
  return out;
}

export function pressLight(board: boolean[], cell: number, size: number) {
  const next = [...board];
  for (const i of [cell, ...neighbours(cell, size, size)]) next[i] = !next[i];
  return next;
}

export type Direction = "U" | "D" | "L" | "R";
const STEPS: Record<Direction, [number, number]> = {
  U: [0, -1],
  D: [0, 1],
  L: [-1, 0],
  R: [1, 0],
};

export function findCell(map: string[], mark: string): [number, number] {
  const y = map.findIndex((row) => row.includes(mark));
  return [y < 0 ? -1 : map[y]!.indexOf(mark), y];
}

/** One move: where it ends, and every cell passed over on the way. */
export function move(
  map: string[],
  from: [number, number],
  direction: Direction,
  ice: boolean,
) {
  const [dx, dy] = STEPS[direction];
  let [x, y] = from;
  const passed: string[] = [];
  do {
    const next = map[y + dy]?.[x + dx];
    if (next === undefined || next === "#") break;
    x += dx;
    y += dy;
    passed.push(`${x},${y}`);
  } while (ice);
  return { at: [x, y] as [number, number], passed };
}

export function stars(map: string[]): string[] {
  return map.flatMap((row, y) =>
    [...row].flatMap((mark, x) => (mark === "*" ? [`${x},${y}`] : [])),
  );
}

/** Where the marker is, 0 to 1, this long after the start. */
export function markerAt(ms: number, periodMs: number): number {
  const phase = (ms % periodMs) / periodMs;
  return phase < 0.5 ? phase * 2 : 2 - phase * 2;
}

export function arrangeHolds(
  rule: ArrangeRule,
  cells: number[],
  cols: number,
  rows: number,
): boolean {
  const cell = cells[rule.a]!;
  const [x, y] = [cell % cols, Math.floor(cell / cols)];
  switch (rule.kind) {
    case "touch":
      return neighbours(cell, cols, rows).includes(cells[rule.b]!);
    case "apart":
      return !neighbours(cell, cols, rows).includes(cells[rule.b]!);
    case "edge":
      return x === 0 || y === 0 || x === cols - 1 || y === rows - 1;
    case "corner":
      return (x === 0 || x === cols - 1) && (y === 0 || y === rows - 1);
    case "row":
      return y === rule.row;
    case "column":
      return x === rule.column;
    case "leftOf":
      return x < cells[rule.b]! % cols;
  }
}

/** Whether `answer` meets the quest's completion criteria. Never throws. */
export function verifyAnswer(play: QuestGame, answer: unknown): boolean {
  switch (play.game) {
    case "sort":
      return (
        ints(answer, play.bins.length - 1) &&
        answer.length === play.items.length &&
        play.items.every(([, bin], i) => answer[i] === bin)
      );
    case "sequence": {
      const wanted = play.reverse
        ? [...play.sequence].reverse()
        : play.sequence;
      return (
        ints(answer, play.symbols.length - 1) &&
        answer.length === wanted.length &&
        wanted.every((symbol, i) => answer[i] === symbol)
      );
    }
    case "pick": {
      if (!ints(answer, 99) || answer.length !== play.items.length)
        return false;
      const pieces = answer.reduce((sum, n) => sum + n, 0);
      return (
        pieces <= play.maxPieces &&
        play.items.every(([, , max], i) => answer[i]! <= max) &&
        play.must.every((i) => answer[i]! > 0) &&
        play.items.reduce((sum, [, v], i) => sum + v * answer[i]!, 0) ===
          play.target
      );
    }
    case "pairs": {
      // The turns taken, as pairs of card positions.
      if (!ints(answer, play.cards.length - 1) || answer.length % 2)
        return false;
      if (answer.length / 2 > play.maxTurns) return false;
      const found = new Set<number>();
      for (let i = 0; i < answer.length; i += 2) {
        const [a, b] = [answer[i]!, answer[i + 1]!];
        if (a === b || found.has(a) || found.has(b)) return false;
        if (play.cards[a] !== play.cards[b]) continue;
        found.add(a).add(b);
      }
      return found.size === play.cards.length;
    }
    case "lights": {
      const cells = play.size * play.size;
      if (!ints(answer, cells - 1) || answer.length > play.maxMoves)
        return false;
      let board = Array.from({ length: cells }, (_, i) =>
        play.dark.includes(i) ? false : true,
      );
      for (const cell of answer) board = pressLight(board, cell, play.size);
      return board.every(Boolean);
    }
    case "path": {
      if (typeof answer !== "string" || !/^[UDLR]*$/.test(answer)) return false;
      if (answer.length > play.maxMoves) return false;
      const left = new Set(stars(play.map));
      let at = findCell(play.map, "S");
      for (const step of answer) {
        const result = move(play.map, at, step as Direction, play.ice);
        result.passed.forEach((cell) => left.delete(cell));
        at = result.at;
      }
      return left.size === 0 && play.map[at[1]]?.[at[0]] === "E";
    }
    case "timing": {
      // Tap times in milliseconds from the start, one per sweep at best.
      if (!ints(answer, 600_000)) return false;
      let hits = 0;
      let sweep = -1;
      for (const [i, ms] of answer.entries()) {
        if (i > 0 && ms - answer[i - 1]! < 150) return false;
        const value = markerAt(ms, play.periodMs);
        const now = Math.floor((ms / play.periodMs) * 2);
        if (value >= play.zone[0] && value <= play.zone[1] && now !== sweep) {
          hits += 1;
          sweep = now;
        }
      }
      return hits >= play.hits && answer.length - hits <= play.maxMisses;
    }
    case "arrange":
      return (
        ints(answer, play.cols * play.rows - 1) &&
        answer.length === play.pieces.length &&
        new Set(answer).size === answer.length &&
        play.rules.every((rule) =>
          arrangeHolds(rule, answer, play.cols, play.rows),
        )
      );
  }
}

/* ── The daily pick ───────────────────────────────────────────────────── */

/** A small stable hash: the same player, place and day always agree. */
function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++)
    h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

export interface QuestHistory {
  /** Earlier assignments in this locality. */
  assigned: { date: string; questIds: string[] }[];
  /** Earlier completions in this locality. */
  completed: { date: string; questId: string }[];
}

const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * Three quests from this locality only. Repeats are pushed back rather than
 * banned, so a small pool still fills the day.
 */
export function chooseDailyQuests(
  bank: readonly Quest[],
  locality: QuestLocality,
  playerId: string,
  date: string,
  history: QuestHistory,
): string[] {
  const done = history.completed.filter((c) => c.date < date);
  const eligible = bank.filter(
    (quest) =>
      quest.locality === locality && done.length >= quest.requiresCompletions,
  );
  const staleness = (quest: Quest) => {
    let penalty = 0;
    for (const day of history.assigned) {
      const age = daysBetween(day.date, date);
      if (age > 0 && age <= 7 && day.questIds.includes(quest.id))
        penalty += 80 / age;
    }
    for (const completion of done) {
      if (completion.questId !== quest.id) continue;
      const age = daysBetween(completion.date, date);
      penalty += age < quest.cooldownDays ? 1000 : 10 / age;
    }
    return penalty;
  };
  const chosen: Quest[] = [];
  while (chosen.length < DAILY_QUEST_COUNT) {
    const cost = (quest: Quest) =>
      staleness(quest) +
      (chosen.some((c) => c.play.game === quest.play.game) ? 40 : 0) +
      (chosen.some((c) => c.difficulty === quest.difficulty) ? 8 : 0) +
      hash(`${playerId}|${date}|${quest.id}`) * 6;
    const next = eligible
      .filter((quest) => !chosen.includes(quest))
      .map((quest) => [quest, cost(quest)] as const)
      .sort((a, b) => a[1] - b[1])[0];
    if (!next) break;
    chosen.push(next[0]);
  }
  return chosen.map((quest) => quest.id);
}
