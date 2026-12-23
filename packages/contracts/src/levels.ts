/*
 * Player and community levels. A player's level comes from the Snowflakes they
 * have spent on successful purchases, over their whole time in the village. The
 * community's comes from the players' levels. Nobody sets either by hand.
 */
export const PLAYER_LEVELS = [
  { level: 1, spent: 0, title: "Newcomer" },
  { level: 2, spent: 100, title: "Explorer" },
  { level: 3, spent: 300, title: "Helper" },
  { level: 4, spent: 700, title: "Veteran" },
  { level: 5, spent: 1300, title: "Christmas Legend" },
] as const;

export interface PlayerLevel {
  level: number;
  title: string;
  lifetimeSpent: number;
  /** Null at the highest level. */
  nextLevelAt: number | null;
}

export function playerLevel(lifetimeSpent: number): PlayerLevel {
  const spent = Math.max(0, Math.floor(lifetimeSpent));
  const current = [...PLAYER_LEVELS].reverse().find((l) => spent >= l.spent)!;
  const next = PLAYER_LEVELS.find((l) => l.spent > spent);
  return {
    level: current.level,
    title: current.title,
    lifetimeSpent: spent,
    nextLevelAt: next?.spent ?? null,
  };
}

/**
 * Stages are reached by the levels gained above Newcomer, per eligible player,
 * so a bigger village has to do more. Below `minimumPopulation` the village is
 * treated as that size, so a handful of people cannot race through it.
 */
export const COMMUNITY_STAGE_RULES = {
  minimumPopulation: 10,
  stages: [
    { stage: 1, name: "Dormant", gainPerPlayer: 0 },
    { stage: 2, name: "Awakening", gainPerPlayer: 0.5 },
    { stage: 3, name: "Festive", gainPerPlayer: 1.25 },
    { stage: 4, name: "Grand Celebration", gainPerPlayer: 2.25 },
  ],
} as const;

export interface CommunityStanding {
  eligiblePlayers: number;
  /** The eligible players' levels added together. */
  communityLevel: number;
  averageLevel: number;
  stage: number;
  stageName: string;
  /** Community level at which the next stage starts, for this population. */
  nextStageAt: number | null;
  /** Community level at which each stage starts, for this population. */
  stageThresholds: number[];
}

export function communityStanding(
  levels: readonly number[],
): CommunityStanding {
  const { minimumPopulation, stages } = COMMUNITY_STAGE_RULES;
  const eligiblePlayers = levels.length;
  const communityLevel = levels.reduce((sum, level) => sum + level, 0);
  const population = Math.max(eligiblePlayers, minimumPopulation);
  const stageThresholds = stages.map(
    (s) => eligiblePlayers + Math.ceil(s.gainPerPlayer * population),
  );
  let index = 0;
  while (
    index + 1 < stages.length &&
    communityLevel >= stageThresholds[index + 1]!
  )
    index++;
  return {
    eligiblePlayers,
    communityLevel,
    averageLevel: eligiblePlayers
      ? Math.round((communityLevel / eligiblePlayers) * 100) / 100
      : 0,
    stage: stages[index]!.stage,
    stageName: stages[index]!.name,
    nextStageAt: stageThresholds[index + 1] ?? null,
    stageThresholds,
  };
}

/** What things cost in the Snowflake shops. */
export const SHOP_PRICES = { small: 20, medium: 30, large: 50 } as const;

/**
 * Places an item's relative size (the 1 to 25 written beside it in the
 * catalogues, which also sets its POL price) in a Snowflake price band.
 */
export const shopPrice = (size: number): number =>
  size <= 3
    ? SHOP_PRICES.small
    : size <= 5
      ? SHOP_PRICES.medium
      : SHOP_PRICES.large;
