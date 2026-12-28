/**
 * What opens at each village stage, for the level-up pop-up. Each entry names a
 * place (checked against the stage rules in a test, so it can never promise
 * something that is not open) or a sight that appears around the village.
 */
export type ArtId =
  | "candy"
  | "ornament"
  | "tree"
  | "cocoa"
  | "reindeer"
  | "workshop"
  | "santa-sack"
  | "lights"
  | "carolers"
  | "santa"
  | "sleigh"
  | "fireworks"
  | "presents";

export interface StageUnlock {
  label: string;
  art: ArtId;
  /** The hotspot that opens at this stage; absent for a new sight. */
  place?: string;
}

export interface StageNews {
  title: string;
  line: string;
  unlocks: readonly StageUnlock[];
}

export const STAGE_NEWS: Readonly<Record<2 | 3 | 4, StageNews>> = {
  2: {
    title: "Awakening!",
    line: "The village wakes up!",
    unlocks: [
      { label: "Candy Shop", art: "candy", place: "candy-shop" },
      { label: "Ornament Shop", art: "ornament", place: "ornament-shop" },
      { label: "Tree Lot", art: "tree", place: "tree-lot" },
      { label: "Cocoa Stand", art: "cocoa", place: "hot-cocoa-stand" },
      { label: "Reindeer Stable", art: "reindeer", place: "reindeer-stable" },
      { label: "Santa's Workshop", art: "workshop", place: "santas-workshop" },
      { label: "Secret Santa", art: "santa-sack", place: "santas-sack" },
    ],
  },
  3: {
    title: "Festive!",
    line: "The village is glowing!",
    unlocks: [
      { label: "Lights Shop", art: "lights", place: "lights-shop" },
      { label: "Carolers", art: "carolers" },
      { label: "Santa's Sleigh", art: "sleigh" },
    ],
  },
  4: {
    title: "Grand Celebration!",
    line: "The celebration begins!",
    unlocks: [
      { label: "Santa & Mrs Claus", art: "santa" },
      { label: "Fireworks", art: "fireworks" },
      { label: "Heaps of presents", art: "presents" },
    ],
  },
};

/** Everything newly open after `seen`, up to and including `stage`. */
export function unlocksBetween(seen: number, stage: number): StageUnlock[] {
  const out: StageUnlock[] = [];
  for (let s = Math.max(2, seen + 1); s <= Math.min(4, stage); s++)
    out.push(...STAGE_NEWS[s as 2 | 3 | 4].unlocks);
  return out;
}

const key = (playerId: string) =>
  `frostbound.village.stage.seen.v1.${playerId}`;

/** The highest stage this player has been told about on this device. */
export function loadSeenStage(playerId: string): number {
  try {
    const n = Number(window.localStorage.getItem(key(playerId)));
    return Number.isInteger(n) && n >= 0 && n <= 4 ? n : 0;
  } catch {
    return 0;
  }
}

export function saveSeenStage(playerId: string, stage: number): void {
  try {
    const best = Math.max(stage, loadSeenStage(playerId));
    window.localStorage.setItem(key(playerId), String(best));
  } catch {
    // Storage blocked: the news is simply shown again next visit.
  }
}
