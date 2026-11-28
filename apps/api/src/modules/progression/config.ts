import type {
  AchievementDefinition,
  TreeEligibleResource,
} from "@frostbound/contracts";

export const TREE_RESOURCE_POINTS: Record<TreeEligibleResource, number> = {
  lanterns: 10,
  bells: 6,
  snowflakes: 4,
};

export interface TreeMilestoneRule {
  id: string;
  stage: number;
  visualStateId: string;
  title: string;
  description: string;
  thresholdPoints: number;
}

export const TREE_MILESTONE_RULES: readonly TreeMilestoneRule[] = [
  {
    id: "milestone_seedling",
    stage: 0,
    visualStateId: "tree_stage_0",
    title: "Quiet Pine",
    description: "The Common Christmas Tree stands ready in the snowy square.",
    thresholdPoints: 0,
  },
  {
    id: "milestone_first_glow",
    stage: 1,
    visualStateId: "tree_stage_1",
    title: "First Warm Glow",
    description: "Lanterns begin illuminating the lower boughs.",
    thresholdPoints: 30,
  },
  {
    id: "milestone_festive_garland",
    stage: 2,
    visualStateId: "tree_stage_2",
    title: "Garland & Bells",
    description: "Bells and frosted garlands shimmer around the square.",
    thresholdPoints: 100,
  },
  {
    id: "milestone_starlight",
    stage: 3,
    visualStateId: "tree_stage_3",
    title: "Starlight Canopy",
    description: "Snowflake ornaments light the upper branches.",
    thresholdPoints: 250,
  },
  {
    id: "milestone_winter_beacon",
    stage: 4,
    visualStateId: "tree_stage_4",
    title: "Winter Village Beacon",
    description: "The Common Tree shines across the entire village!",
    thresholdPoints: 500,
  },
];

export const AUTHORITATIVE_ACHIEVEMENTS: readonly AchievementDefinition[] = [
  {
    id: "ach_first_spark",
    title: "First Winter Spark",
    description: "Complete your first free village activity.",
    badgeIcon: "sparkles",
    triggerType: "activity_count",
    threshold: 1,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_tree_tender",
    title: "Tree Tender",
    description: "Make your first free-resource offering to the Common Tree.",
    badgeIcon: "pine",
    triggerType: "tree_contributions",
    threshold: 1,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_hearth_keeper",
    title: "Hearth Keeper",
    description: "Earn 50 contribution points from free gameplay events.",
    badgeIcon: "lantern",
    triggerType: "points_total",
    threshold: 50,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_village_luminary",
    title: "Village Luminary",
    description: "Earn 150 contribution points from free gameplay events.",
    badgeIcon: "star",
    triggerType: "points_total",
    threshold: 150,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_shared_glow",
    title: "Shared Warmth",
    description: "Help the village reach Common Tree Stage 1 or higher.",
    badgeIcon: "bell",
    triggerType: "community_milestone",
    threshold: 1,
    paidPurchaseEligible: false,
  },
];
