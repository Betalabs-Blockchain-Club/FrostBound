import type {
  ActivityDefinition,
  ISODateTime,
  ResourceBalance,
} from "./index.js";

export const RESOURCE_TYPES = [
  "decorative_supplies",
  "snowflakes",
  "bells",
  "gift_tokens",
  "ingredients",
  "lanterns",
] as const;

export type ResourceType = (typeof RESOURCE_TYPES)[number];

export interface ResourceDefinition {
  id: ResourceType;
  label: string;
  description: string;
  earnedFrom: string;
  usedFor: string;
}

export type RewardSourceType =
  "free_activity" | "daily_quest" | "milestone_quest" | "tree_contribution";

export interface ActivityRewardRule {
  resources: readonly ResourceBalance[];
  pointsAwarded: number;
  grantsLeaderboardPoints: boolean;
  sourceType: RewardSourceType;
}

export interface ActivityCatalogueEntry extends ActivityDefinition {
  description: string;
  category: "exploration" | "social" | "craft" | "community";
  locationId: string;
  maxCompletionsPerDay: number;
  maxCompletionsTotal: number | null;
  reward: ActivityRewardRule;
  requirementSummary: string;
}

export interface QuestDefinition {
  id: string;
  title: string;
  description: string;
  frequency: "daily" | "milestone";
  requiredActivityIds: readonly string[];
  targetCount: number;
  maxClaimsPerWindow: number;
  reward: ActivityRewardRule;
  enabled: boolean;
}

export interface DailyResetWindow {
  timezone: string;
  bucketDate: string;
  resetsAt: ISODateTime;
}

export interface ActivityCatalogueRules {
  paidPurchasesAwardLeaderboardPoints: false;
  rewardAuthority: "server";
  resetTimezone: string;
}

export interface ActivityCatalogueSnapshot {
  version: string;
  resources: readonly ResourceDefinition[];
  activities: readonly ActivityCatalogueEntry[];
  quests: readonly QuestDefinition[];
  rules: ActivityCatalogueRules;
}

export function isValidResourceType(value: string): value is ResourceType {
  return (RESOURCE_TYPES as readonly string[]).includes(value);
}

export function isValidActivityRewardRule(rule: ActivityRewardRule): boolean {
  if (!Number.isInteger(rule.pointsAwarded) || rule.pointsAwarded < 0) {
    return false;
  }
  if (!rule.grantsLeaderboardPoints && rule.pointsAwarded > 0) {
    return false;
  }
  if (rule.resources.length === 0 && rule.pointsAwarded === 0) {
    return false;
  }
  return rule.resources.every(
    (entry) =>
      isValidResourceType(entry.resource) &&
      Number.isInteger(entry.quantity) &&
      entry.quantity > 0,
  );
}

export function assertPaidActionZeroPoints(pointsAwarded: number): void {
  if (pointsAwarded !== 0) {
    throw new Error(
      "Paid actions and purchases must award exactly 0 leaderboard points",
    );
  }
}

export function validateActivityCatalogue(
  catalogue: ActivityCatalogueSnapshot,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (catalogue.rules.paidPurchasesAwardLeaderboardPoints !== false) {
    errors.push("paidPurchasesAwardLeaderboardPoints must be false");
  }
  if (catalogue.rules.rewardAuthority !== "server") {
    errors.push("rewardAuthority must be server");
  }

  const seenResourceIds = new Set<string>();
  for (const resource of catalogue.resources) {
    if (!isValidResourceType(resource.id)) {
      errors.push(`Invalid resource ID: ${resource.id}`);
    }
    if (seenResourceIds.has(resource.id)) {
      errors.push(`Duplicate resource ID: ${resource.id}`);
    }
    seenResourceIds.add(resource.id);
  }

  const activityIds = new Set<string>();
  for (const activity of catalogue.activities) {
    if (!/^[a-z0-9_]+$/.test(activity.id)) {
      errors.push(`Activity ID must be snake_case: ${activity.id}`);
    }
    if (activityIds.has(activity.id)) {
      errors.push(`Duplicate activity ID: ${activity.id}`);
    }
    activityIds.add(activity.id);

    if (
      !Number.isInteger(activity.maxCompletionsPerDay) ||
      activity.maxCompletionsPerDay < 1
    ) {
      errors.push(`Invalid maxCompletionsPerDay on ${activity.id}`);
    }
    if (activity.repeat === "once" && activity.maxCompletionsTotal !== 1) {
      errors.push(
        `One-time activity ${activity.id} must have maxCompletionsTotal = 1`,
      );
    }
    if (
      activity.maxCompletionsTotal !== null &&
      (!Number.isInteger(activity.maxCompletionsTotal) ||
        activity.maxCompletionsTotal < 1)
    ) {
      errors.push(`Invalid maxCompletionsTotal on ${activity.id}`);
    }
    if (!isValidActivityRewardRule(activity.reward)) {
      errors.push(`Invalid reward rule on activity ${activity.id}`);
    }
  }

  const questIds = new Set<string>();
  for (const quest of catalogue.quests) {
    if (!/^[a-z0-9_]+$/.test(quest.id)) {
      errors.push(`Quest ID must be snake_case: ${quest.id}`);
    }
    if (questIds.has(quest.id) || activityIds.has(quest.id)) {
      errors.push(`Duplicate quest or colliding ID: ${quest.id}`);
    }
    questIds.add(quest.id);

    if (quest.requiredActivityIds.length === 0) {
      errors.push(`Quest ${quest.id} must reference at least one activity`);
    }
    for (const refId of quest.requiredActivityIds) {
      if (!activityIds.has(refId)) {
        errors.push(`Quest ${quest.id} references unknown activity ${refId}`);
      }
    }
    if (
      !Number.isInteger(quest.targetCount) ||
      quest.targetCount < 1 ||
      quest.targetCount > quest.requiredActivityIds.length
    ) {
      errors.push(`Invalid targetCount on quest ${quest.id}`);
    }
    if (
      !Number.isInteger(quest.maxClaimsPerWindow) ||
      quest.maxClaimsPerWindow < 1
    ) {
      errors.push(`Invalid maxClaimsPerWindow on quest ${quest.id}`);
    }
    if (!isValidActivityRewardRule(quest.reward)) {
      errors.push(`Invalid reward rule on quest ${quest.id}`);
    }
  }

  return { valid: errors.length === 0, errors };
}

export const AUTHORITATIVE_RESOURCES: readonly ResourceDefinition[] = [
  {
    id: "decorative_supplies",
    label: "Decorative Supplies",
    description: "Warm garlands, ribbons, and woodcraft for cottage anchors.",
    earnedFrom: "Quests and craft activities",
    usedFor: "Eligible cottage decoration slots",
  },
  {
    id: "snowflakes",
    label: "Snowflakes",
    description: "Sparkling winter tokens gathered across the snowy village.",
    earnedFrom: "Exploration and village activities",
    usedFor: "Free decorations and winter unlocks",
  },
  {
    id: "bells",
    label: "Bells",
    description: "Festive village bells earned through consistent daily play.",
    earnedFrom: "Daily quests and milestones",
    usedFor: "Non-paid unlocks and Common Tree offerings",
  },
  {
    id: "gift_tokens",
    label: "Gift Tokens",
    description: "Small tokens shared with neighbours in festive activities.",
    earnedFrom: "Participation and quests",
    usedFor: "Eligible virtual gifts",
  },
  {
    id: "ingredients",
    label: "Ingredients",
    description: "Spices, berries, and cocoa for cozy holiday recipes.",
    earnedFrom: "Free activities",
    usedFor: "Optional Kitchen recipes",
  },
  {
    id: "lanterns",
    label: "Lanterns",
    description: "Warm glowing lanterns that brighten the Common Tree.",
    earnedFrom: "Shared activities",
    usedFor: "Village lighting milestones",
  },
];

export const AUTHORITATIVE_ACTIVITIES: readonly ActivityCatalogueEntry[] = [
  {
    id: "daily_greeting",
    title: "Share a village greeting",
    description:
      "Leave a warm seasonal greeting at the Village Square bulletin board.",
    category: "social",
    locationId: "village_square",
    repeat: "daily",
    maxCompletionsPerDay: 1,
    maxCompletionsTotal: null,
    enabled: true,
    requirementSummary: "Visit Village Square and submit today's greeting.",
    reward: {
      resources: [
        { resource: "snowflakes", quantity: 2 },
        { resource: "bells", quantity: 1 },
      ],
      pointsAwarded: 10,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
  {
    id: "snowfall_walk",
    title: "Explore the snowy boardwalk",
    description:
      "Take a calm winter stroll along the Frozen Lake shoreline to collect snowflakes.",
    category: "exploration",
    locationId: "frozen_lake",
    repeat: "daily",
    maxCompletionsPerDay: 1,
    maxCompletionsTotal: null,
    enabled: true,
    requirementSummary: "Check in at the Frozen Lake boardwalk.",
    reward: {
      resources: [{ resource: "snowflakes", quantity: 3 }],
      pointsAwarded: 10,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
  {
    id: "lantern_lighting",
    title: "Light a pathway lantern",
    description:
      "Kindle a lantern along the path leading up to the Common Christmas Tree.",
    category: "community",
    locationId: "common_tree",
    repeat: "daily",
    maxCompletionsPerDay: 1,
    maxCompletionsTotal: null,
    enabled: true,
    requirementSummary: "Light one lantern near the Common Tree today.",
    reward: {
      resources: [
        { resource: "lanterns", quantity: 2 },
        { resource: "bells", quantity: 1 },
      ],
      pointsAwarded: 15,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
  {
    id: "pinecone_forage",
    title: "Gather winter craft supplies",
    description:
      "Collect pine cones and winter spices in the Pine Woods for cottage crafts.",
    category: "craft",
    locationId: "pine_woods",
    repeat: "daily",
    maxCompletionsPerDay: 2,
    maxCompletionsTotal: null,
    enabled: true,
    requirementSummary:
      "Forage in the Pine Woods (up to 2 times per day in Asia/Kolkata).",
    reward: {
      resources: [
        { resource: "decorative_supplies", quantity: 2 },
        { resource: "ingredients", quantity: 1 },
      ],
      pointsAwarded: 10,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
  {
    id: "cottage_first_visit",
    title: "Arrive at your winter cottage",
    description:
      "Step inside your assigned cottage and inspect its predefined decoration anchors.",
    category: "exploration",
    locationId: "player_cottage",
    repeat: "once",
    maxCompletionsPerDay: 1,
    maxCompletionsTotal: 1,
    enabled: true,
    requirementSummary: "One-time onboarding arrival at your cottage.",
    reward: {
      resources: [
        { resource: "decorative_supplies", quantity: 4 },
        { resource: "snowflakes", quantity: 2 },
      ],
      pointsAwarded: 25,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
  {
    id: "village_welcome_tour",
    title: "Meet Frosty at the square",
    description:
      "Complete Frosty's short introduction to the village without needing a wallet.",
    category: "exploration",
    locationId: "village_square",
    repeat: "once",
    maxCompletionsPerDay: 1,
    maxCompletionsTotal: 1,
    enabled: true,
    requirementSummary: "One-time welcome walkthrough at Village Square.",
    reward: {
      resources: [
        { resource: "gift_tokens", quantity: 2 },
        { resource: "bells", quantity: 2 },
      ],
      pointsAwarded: 25,
      grantsLeaderboardPoints: true,
      sourceType: "free_activity",
    },
  },
];

export const AUTHORITATIVE_QUESTS: readonly QuestDefinition[] = [
  {
    id: "quest_daily_warmth",
    title: "Daily Village Warmth",
    description:
      "Share a village greeting and light a pathway lantern in the same day.",
    frequency: "daily",
    requiredActivityIds: ["daily_greeting", "lantern_lighting"],
    targetCount: 2,
    maxClaimsPerWindow: 1,
    enabled: true,
    reward: {
      resources: [
        { resource: "bells", quantity: 2 },
        { resource: "gift_tokens", quantity: 1 },
        { resource: "lanterns", quantity: 1 },
      ],
      pointsAwarded: 30,
      grantsLeaderboardPoints: true,
      sourceType: "daily_quest",
    },
  },
  {
    id: "quest_daily_crafter",
    title: "Daily Cottage Crafter",
    description:
      "Gather craft supplies in the Pine Woods and explore the Frozen Lake boardwalk.",
    frequency: "daily",
    requiredActivityIds: ["pinecone_forage", "snowfall_walk"],
    targetCount: 2,
    maxClaimsPerWindow: 1,
    enabled: true,
    reward: {
      resources: [
        { resource: "decorative_supplies", quantity: 3 },
        { resource: "snowflakes", quantity: 2 },
      ],
      pointsAwarded: 25,
      grantsLeaderboardPoints: true,
      sourceType: "daily_quest",
    },
  },
  {
    id: "quest_welcome_settler",
    title: "Welcome to FrostBound",
    description:
      "Visit your cottage and complete Frosty's welcome tour in the square.",
    frequency: "milestone",
    requiredActivityIds: ["cottage_first_visit", "village_welcome_tour"],
    targetCount: 2,
    maxClaimsPerWindow: 1,
    enabled: true,
    reward: {
      resources: [
        { resource: "bells", quantity: 3 },
        { resource: "gift_tokens", quantity: 2 },
        { resource: "lanterns", quantity: 2 },
      ],
      pointsAwarded: 50,
      grantsLeaderboardPoints: true,
      sourceType: "milestone_quest",
    },
  },
];

export const ACTIVITY_CATALOGUE_SNAPSHOT: ActivityCatalogueSnapshot = {
  version: "2026.11.1",
  resources: AUTHORITATIVE_RESOURCES,
  activities: AUTHORITATIVE_ACTIVITIES,
  quests: AUTHORITATIVE_QUESTS,
  rules: {
    paidPurchasesAwardLeaderboardPoints: false,
    rewardAuthority: "server",
    resetTimezone: "Asia/Kolkata",
  },
};

export interface ActivityUiFixtureState {
  catalogue: ActivityCatalogueSnapshot;
  resetWindow: DailyResetWindow;
  balances: readonly ResourceBalance[];
  statuses: ReadonlyArray<{
    activityId: string;
    status: "available" | "completed" | "capped" | "unavailable";
    completionsInWindow: number;
    maxCompletionsPerDay: number;
  }>;
}

/** UI fixture catalogue for contributor UI development (FB-19 and downstream). */
export const activityCatalogueFixtures: ActivityUiFixtureState = {
  catalogue: ACTIVITY_CATALOGUE_SNAPSHOT,
  resetWindow: {
    timezone: "Asia/Kolkata",
    bucketDate: "2026-11-24",
    resetsAt: "2026-11-24T18:30:00.000Z",
  },
  balances: [
    { resource: "decorative_supplies", quantity: 6 },
    { resource: "snowflakes", quantity: 7 },
    { resource: "bells", quantity: 3 },
    { resource: "gift_tokens", quantity: 2 },
    { resource: "ingredients", quantity: 1 },
    { resource: "lanterns", quantity: 2 },
  ],
  statuses: [
    {
      activityId: "daily_greeting",
      status: "completed",
      completionsInWindow: 1,
      maxCompletionsPerDay: 1,
    },
    {
      activityId: "snowfall_walk",
      status: "available",
      completionsInWindow: 0,
      maxCompletionsPerDay: 1,
    },
    {
      activityId: "lantern_lighting",
      status: "available",
      completionsInWindow: 0,
      maxCompletionsPerDay: 1,
    },
    {
      activityId: "pinecone_forage",
      status: "capped",
      completionsInWindow: 2,
      maxCompletionsPerDay: 2,
    },
    {
      activityId: "cottage_first_visit",
      status: "completed",
      completionsInWindow: 1,
      maxCompletionsPerDay: 1,
    },
    {
      activityId: "village_welcome_tour",
      status: "unavailable",
      completionsInWindow: 0,
      maxCompletionsPerDay: 1,
    },
  ],
};

export type LedgerSourceType =
  | RewardSourceType
  | "tree_spend"
  | "admin_adjustment"
  | "community_gift"
  | "community_kitchen"
  | "cottage_purchase";

export interface ResourceLedgerEntry {
  id: string;
  playerId: string;
  resource: ResourceType;
  delta: number;
  balanceAfter: number;
  sourceType: LedgerSourceType;
  sourceId: string;
  reason: string;
  idempotencyKey: string;
  createdAt: ISODateTime;
}

export interface ActivityCompletionRequest {
  idempotencyKey: string;
  evidence?: {
    note?: string;
    locationId?: string;
  };
}

export interface ActivityWithStatus {
  activity: ActivityCatalogueEntry;
  status: "available" | "completed" | "capped" | "unavailable";
  completionsInWindow: number;
  maxCompletionsPerDay: number;
  totalCompletions: number;
  nextResetAt: ISODateTime;
}

export interface QuestProgress {
  quest: QuestDefinition;
  completedActivityIds: string[];
  remainingActivityIds: string[];
  progressCount: number;
  targetCount: number;
  claimedInWindow: boolean;
  claimable: boolean;
}

export interface UnlockedQuestAward {
  questId: string;
  title: string;
  pointsAwarded: number;
  rewards: ResourceBalance[];
  ledgerEntries: ResourceLedgerEntry[];
}

export interface ActivityCompletionResult {
  event: import("./index.js").ActivityEvent;
  ledgerEntries: ResourceLedgerEntry[];
  unlockedQuests: UnlockedQuestAward[];
  balances: ResourceBalance[];
  totalContributionPoints: number;
  deduplicated: boolean;
}

const FORBIDDEN_CLIENT_REWARD_KEYS = [
  "rewards",
  "points",
  "pointsAwarded",
  "balance",
  "balances",
  "delta",
  "playerId",
] as const;

export function validateCompletionPayload(
  payload: unknown,
):
  | { valid: true; data: ActivityCompletionRequest }
  | { valid: false; error: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { valid: false, error: "Request body must be a JSON object" };
  }

  const record = payload as Record<string, unknown>;
  for (const forbidden of FORBIDDEN_CLIENT_REWARD_KEYS) {
    if (forbidden in record) {
      return {
        valid: false,
        error: `Field "${forbidden}" is server-authoritative and cannot be supplied by the client`,
      };
    }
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

  let evidence: ActivityCompletionRequest["evidence"];
  if (record.evidence !== undefined) {
    if (
      !record.evidence ||
      typeof record.evidence !== "object" ||
      Array.isArray(record.evidence)
    ) {
      return { valid: false, error: "evidence must be an object" };
    }
    const ev = record.evidence as Record<string, unknown>;
    evidence = {};
    if (ev.note !== undefined) {
      if (typeof ev.note !== "string" || ev.note.length > 280) {
        return {
          valid: false,
          error: "evidence.note must be a string up to 280 characters",
        };
      }
      evidence.note = ev.note.trim();
    }
    if (ev.locationId !== undefined) {
      if (
        typeof ev.locationId !== "string" ||
        !/^[a-z0-9_]+$/.test(ev.locationId)
      ) {
        return { valid: false, error: "evidence.locationId is invalid" };
      }
      evidence.locationId = ev.locationId;
    }
  }

  return {
    valid: true,
    data: {
      idempotencyKey: rawKey.trim(),
      ...(evidence ? { evidence } : {}),
    },
  };
}
