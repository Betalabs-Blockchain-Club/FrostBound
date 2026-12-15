import type { AchievementDefinition } from "@frostbound/contracts";

export interface TreeMilestoneRule {
  id: string;
  stage: number;
  visualStateId: string;
  title: string;
  description: string;
}

/** The four village stages. Where each starts depends on the population. */
export const TREE_MILESTONE_RULES: readonly TreeMilestoneRule[] = [
  {
    id: "milestone_dormant",
    stage: 1,
    visualStateId: "tree_stage_1",
    title: "Dormant",
    description: "The Common Tree waits, quiet in the snowy square.",
  },
  {
    id: "milestone_awakening",
    stage: 2,
    visualStateId: "tree_stage_2",
    title: "Awakening",
    description: "Lanterns begin to light the lower boughs.",
  },
  {
    id: "milestone_festive",
    stage: 3,
    visualStateId: "tree_stage_3",
    title: "Festive",
    description: "Garlands shimmer around the square.",
  },
  {
    id: "milestone_celebration",
    stage: 4,
    visualStateId: "tree_stage_4",
    title: "Grand Celebration",
    description: "The whole village celebrates beneath the tree.",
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
    description: "Reach player level 2.",
    badgeIcon: "lantern",
    triggerType: "player_level",
    threshold: 2,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_village_luminary",
    title: "Village Luminary",
    description: "Reach player level 4.",
    badgeIcon: "star",
    triggerType: "player_level",
    threshold: 4,
    paidPurchaseEligible: false,
  },
  {
    id: "ach_shared_glow",
    title: "Shared Warmth",
    description: "Help the village reach Common Tree Stage 2 or higher.",
    badgeIcon: "bell",
    triggerType: "community_milestone",
    threshold: 2,
    paidPurchaseEligible: false,
  },
];
