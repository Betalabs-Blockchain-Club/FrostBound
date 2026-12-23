/**
 * How many villagers the village holds, as a function of how far the community
 * has come. Pure: the same inputs give the same crowd on every screen.
 */
import type { VillageStage } from "../stages/stages.js";

/** Visible villagers at the start and the end of each stage, on a desktop. */
export const STAGE_CROWD: Readonly<
  Record<VillageStage, readonly [number, number]>
> = {
  1: [8, 12],
  2: [20, 30],
  3: [45, 60],
  4: [80, 100],
};

/** Phones draw fewer people; the village still looks lived in. */
export const MOBILE_SHARE = 0.6;

/** Most villagers the simulation will ever hold, by device. */
export const CROWD_CEILING = { desktop: 104, mobile: 64 } as const;

export interface CommunityProgress {
  /** The stage the village is shown at, whoever chose it. */
  stage: VillageStage;
  /** An administrator set the stage; the community level no longer says. */
  manual: boolean;
  communityLevel: number;
  /** Community level at which each stage starts. */
  thresholds: readonly number[];
}

/**
 * How far through its stage the village is, 0 to 1. The last stage has no
 * next threshold, so it fills over as many levels as the stage before it did.
 * A stage chosen by an administrator has no progress to measure, so it shows
 * the middle of its range.
 */
export function stageFraction(progress: CommunityProgress): number {
  if (progress.manual) return 0.5;
  const { stage, communityLevel, thresholds } = progress;
  const from = thresholds[stage - 1];
  if (from === undefined) return 0.5;
  const to =
    thresholds[stage] ??
    from + Math.max(1, from - (thresholds[stage - 2] ?? 0));
  return Math.min(1, Math.max(0, (communityLevel - from) / (to - from)));
}

/** Villagers in the village for a stage and how far through it the village is. */
export function crowdTarget(
  stage: VillageStage,
  fraction: number,
  mobile: boolean,
): number {
  const [low, high] = STAGE_CROWD[stage];
  const desktop = low + (high - low) * Math.min(1, Math.max(0, fraction));
  return Math.round(mobile ? desktop * MOBILE_SHARE : desktop);
}

export const crowdFor = (progress: CommunityProgress, mobile: boolean) =>
  crowdTarget(progress.stage, stageFraction(progress), mobile);

/** What the server's community level says, or `null` while it is unknown. */
export function progressOf(village: {
  currentStage: number;
  stageMode?: "manual" | "automatic" | undefined;
  communityLevel: number;
  milestones?:
    | readonly { thresholdPoints: number; stage?: number | undefined }[]
    | undefined;
}): CommunityProgress | null {
  const stage = village.currentStage;
  if (![1, 2, 3, 4].includes(stage)) return null;
  return {
    stage: stage as VillageStage,
    manual: village.stageMode === "manual",
    communityLevel: village.communityLevel,
    thresholds: (village.milestones ?? []).map((m) => m.thresholdPoints),
  };
}
