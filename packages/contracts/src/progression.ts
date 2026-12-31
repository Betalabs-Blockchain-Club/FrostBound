import type { ResourceType } from "./activities.js";
import type { ISODateTime, PlayerId, ResourceBalance } from "./index.js";

export const TREE_ELIGIBLE_RESOURCES = ["snowflakes"] as const;

/** The most Snowflakes one gift to the village tree may carry. */
export const MAX_TREE_GIFT = 10_000;

/** One line of the Top Donors board: public name and total only. */
export interface TreeDonor {
  rank: number;
  displayNameOrAlias: string;
  total: number;
  isYou: boolean;
}

export interface TreeDonors {
  donors: TreeDonor[];
  /** What the asking player has given in all, and their place (null if none). */
  you: { total: number; rank: number | null };
  /** Everything given to the tree by every player. */
  villageTotal: number;
}

export type TreeEligibleResource = (typeof TREE_ELIGIBLE_RESOURCES)[number];

export interface TreeMilestone {
  id: string;
  stage: number;
  visualStateId: string;
  title: string;
  description: string;
  thresholdPoints: number;
  unlocked: boolean;
}

export interface TreeState {
  stageMode?: "manual" | "automatic";
  automaticStage?: number;
  eligiblePlayers: number;
  communityLevel: number;
  averageLevel: number;
  /** Community level at which the next stage starts; null at the last. */
  nextStageAt: number | null;
  totalContributionsCount: number;
  currentStage: number;
  visualStateId: string;
  milestones: readonly TreeMilestone[];
  nextMilestone: TreeMilestone | null;
}

export interface TreeContributionRequest {
  resource: TreeEligibleResource;
  quantity: number;
  idempotencyKey: string;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  badgeIcon: string;
  triggerType:
    | "activity_count"
    | "tree_contributions"
    | "community_milestone"
    | "player_level";
  threshold: number;
  paidPurchaseEligible: false;
}

export interface PlayerAchievement {
  achievement: AchievementDefinition;
  unlocked: boolean;
  unlockedAt: ISODateTime | null;
  progress: number;
  target: number;
}

export interface TreeContributionResult {
  contributionId: string;
  playerId: PlayerId;
  resource: ResourceType;
  quantity: number;
  deduplicated: boolean;
  treeState: TreeState;
  balances: ResourceBalance[];
  unlockedAchievements: PlayerAchievement[];
}

/** Public-only leaderboard projection. Never includes email or wallet address. */
export interface LeaderboardEntry {
  rank: number;
  playerId: PlayerId;
  displayNameOrAlias: string;
  avatarId: string;
  level: number;
  title: string;
  lifetimeSpent: number;
  achievementCount: number;
}

export interface LeaderboardSnapshot {
  generatedAt: ISODateTime;
  scoringRule: string;
  tieBreakRule: string;
  entries: readonly LeaderboardEntry[];
  /** Every eligible player, however many entries this page holds. */
  total?: number;
  /** How many players come before the first entry. */
  offset?: number;
}

export function isTreeEligibleResource(
  value: string,
): value is TreeEligibleResource {
  return (TREE_ELIGIBLE_RESOURCES as readonly string[]).includes(value);
}

const FORBIDDEN_TREE_KEYS = [
  "points",
  "pointsAwarded",
  "playerId",
  "stage",
] as const;

export function validateTreeContributionPayload(
  payload: unknown,
):
  | { valid: true; data: TreeContributionRequest }
  | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }
  const record = payload as Record<string, unknown>;
  for (const key of FORBIDDEN_TREE_KEYS) {
    if (key in record) {
      return {
        valid: false,
        error: `Field "${key}" is server-authoritative and cannot be supplied by the client`,
      };
    }
  }

  if (
    typeof record.resource !== "string" ||
    !isTreeEligibleResource(record.resource)
  ) {
    return {
      valid: false,
      error: `resource must be one of: ${TREE_ELIGIBLE_RESOURCES.join(", ")}`,
    };
  }

  if (
    typeof record.quantity !== "number" ||
    !Number.isInteger(record.quantity) ||
    record.quantity < 1 ||
    record.quantity > MAX_TREE_GIFT
  ) {
    return {
      valid: false,
      error: `quantity must be an integer between 1 and ${MAX_TREE_GIFT}`,
    };
  }

  const rawKey = record.idempotencyKey;
  if (
    typeof rawKey !== "string" ||
    !/^[A-Za-z0-9._:-]{4,128}$/.test(rawKey.trim())
  ) {
    return {
      valid: false,
      error:
        "idempotencyKey must be a 4-128 character alphanumeric/._:- string",
    };
  }

  return {
    valid: true,
    data: {
      resource: record.resource,
      quantity: record.quantity,
      idempotencyKey: rawKey.trim(),
    },
  };
}

const PRIVATE_LEADERBOARD_KEYS = [
  "email",
  "collegeEmail",
  "walletAddress",
  "address",
  "authUid",
] as const;

export function sanitizeLeaderboardEntry(
  raw: Record<string, unknown> & LeaderboardEntry,
): LeaderboardEntry {
  return {
    rank: raw.rank,
    playerId: raw.playerId,
    displayNameOrAlias: raw.displayNameOrAlias,
    avatarId: raw.avatarId,
    level: raw.level,
    title: raw.title,
    lifetimeSpent: raw.lifetimeSpent,
    achievementCount: raw.achievementCount,
  };
}

export function hasPrivateLeaderboardFields(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  return PRIVATE_LEADERBOARD_KEYS.some((key) => key in entry);
}
