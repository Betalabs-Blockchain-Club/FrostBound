/**
 * How decorated the village is, as one number: the stage, plus part of the
 * way to the next while the community is between stages. Every decoration has
 * a rank, and is shown once the village's progress reaches it, so a stage, an
 * administrator's override and a level in between all use the same rule.
 */
import { stageFraction, type CommunityProgress } from "../npc/crowd.js";
import type { VillageStage } from "../stages/stages.js";

/**
 * How far a stage's decorations grow towards the next stage's while the
 * community is still between thresholds. Less than all of the way, so that
 * each stage stays recognisably itself.
 */
export const GROWTH_WITHIN_STAGE = 0.5;

export function decorProgress(
  stage: VillageStage | null,
  progress: CommunityProgress | null,
): number {
  if (stage === null) return 1;
  if (stage === 4) return 4;
  // An administrator's stage, or a preview, is that stage as designed.
  if (!progress || progress.manual || progress.stage !== stage) return stage;
  return stage + GROWTH_WITHIN_STAGE * stageFraction(progress);
}

/** How many of a category's motifs are standing at the end of each stage. */
export type Quota = readonly [number, number, number, number];

/** The rank at which the `index`th motif (from 0) appears. */
export function rankOf(index: number, quota: Quota): number {
  if (index < quota[0]) return 1;
  for (let s = 1; s < 4; s++) {
    const from = quota[s - 1]!;
    const to = quota[s]!;
    if (index < to) return s + (index - from + 1) / (to - from);
  }
  return Infinity;
}

/** Motifs of a category visible at `progress`. */
export function visibleMotifs(quota: Quota, progress: number): number {
  const p = Math.min(4, Math.max(1, progress));
  const s = Math.min(3, Math.floor(p));
  const from = quota[s - 1]!;
  const to = quota[s]!;
  return Math.floor(from + (to - from) * (p - s) + 1e-9);
}
