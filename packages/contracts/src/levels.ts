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
 * Stages are reached by the Snowflakes the whole village has spent, pooled:
 * every player's lifetime spending added together, with no cap per person, so
 * a few dedicated players can carry it. The targets are fixed numbers, so a
 * new villager can only ever help: the village never goes backwards because
 * people joined.
 */
export const COMMUNITY_STAGE_RULES = {
  stages: [
    { stage: 1, name: "Dormant", spent: 0 },
    { stage: 2, name: "Awakening", spent: 3000 },
    { stage: 3, name: "Festive", spent: 8000 },
    { stage: 4, name: "Grand Celebration", spent: 18000 },
  ],
} as const;

export interface CommunityStanding {
  eligiblePlayers: number;
  /**
   * The village's progress: every player's lifetime Snowflakes spent, added
   * up. (The field keeps its old name so older clients still read it.)
   */
  communityLevel: number;
  averageLevel: number;
  stage: number;
  stageName: string;
  /** Pooled Snowflakes at which the next stage starts. */
  nextStageAt: number | null;
  /** Pooled Snowflakes at which each stage starts. */
  stageThresholds: number[];
}

/**
 * `spent` is each player's lifetime Snowflakes spent. `reached` is the most
 * the village has ever pooled. The village never
 * goes below it, so a refund or a villager leaving cannot take progress back.
 */
export function communityStanding(
  spent: readonly number[],
  reached = 0,
): CommunityStanding {
  const { stages } = COMMUNITY_STAGE_RULES;
  const levels = spent.map((s) => playerLevel(s).level);
  const eligiblePlayers = levels.length;
  const pooled = Math.max(
    reached,
    spent.reduce((sum, s) => sum + Math.max(0, Math.floor(s)), 0),
  );
  const stageThresholds: number[] = stages.map((s) => s.spent);
  let index = 0;
  while (index + 1 < stages.length && pooled >= stageThresholds[index + 1]!)
    index++;
  return {
    eligiblePlayers,
    communityLevel: pooled,
    averageLevel: eligiblePlayers
      ? Math.round(
          (levels.reduce((sum, level) => sum + level, 0) / eligiblePlayers) *
            100,
        ) / 100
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
