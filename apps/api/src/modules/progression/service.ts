import { randomUUID } from "node:crypto";
import {
  assertPaidActionZeroPoints,
  sanitizeLeaderboardEntry,
  validateTreeContributionPayload,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type PlayerAchievement,
  type PlayerId,
  type TreeContributionResult,
  type TreeMilestone,
  type TreeState,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ActivityService } from "../activities/service.js";
import {
  AUTHORITATIVE_ACHIEVEMENTS,
  TREE_MILESTONE_RULES,
  TREE_RESOURCE_POINTS,
} from "./config.js";

export interface PublicProfileSummary {
  playerId: PlayerId;
  displayNameOrAlias: string;
  avatarId: string;
}

export type PublicProfileResolver = (
  playerId: PlayerId,
) => PublicProfileSummary | undefined;

interface PlayerProgressionStats {
  activityCompletions: number;
  treeContributions: number;
  firstPointAt: string;
}

export class ProgressionService {
  private totalCommunityPoints = 0;
  private totalContributionsCount = 0;
  private readonly contributionsByKey = new Map<
    string,
    TreeContributionResult
  >();
  private readonly playerStats = new Map<PlayerId, PlayerProgressionStats>();
  private readonly unlockedAchievements = new Map<
    PlayerId,
    Map<string, string>
  >();

  constructor(
    private readonly activities: ActivityService,
    private readonly resolvePublicProfile: PublicProfileResolver = () =>
      undefined,
  ) {}

  private getOrCreateStats(
    playerId: PlayerId,
    timestamp: string,
  ): PlayerProgressionStats {
    let stats = this.playerStats.get(playerId);
    if (!stats) {
      stats = {
        activityCompletions: 0,
        treeContributions: 0,
        firstPointAt: timestamp,
      };
      this.playerStats.set(playerId, stats);
    }
    return stats;
  }

  /**
   * Records a paid purchase event into progression audit checks: always
   * enforces 0 leaderboard points and 0 achievement credit.
   */
  recordPaidPurchaseNonScoringCheck(pointsAttempted: number): void {
    assertPaidActionZeroPoints(pointsAttempted);
  }

  /** Syncs activity completions into achievement/leaderboard stats when queried or triggered. */
  syncPlayerActivityProgress(
    playerId: PlayerId,
    now: Date = new Date(),
  ): PlayerAchievement[] {
    const summary = this.activities.listActivities(playerId, now);
    const totalActivityCount = summary.activities.reduce(
      (sum, item) => sum + item.totalCompletions,
      0,
    );
    const stats = this.getOrCreateStats(playerId, now.toISOString());
    stats.activityCompletions = Math.max(
      stats.activityCompletions,
      totalActivityCount,
    );
    return this.evaluateAchievements(playerId, now);
  }

  getTreeState(): TreeState {
    const milestones: TreeMilestone[] = TREE_MILESTONE_RULES.map((rule) => ({
      ...rule,
      unlocked: this.totalCommunityPoints >= rule.thresholdPoints,
    }));

    const unlockedMilestones = milestones.filter((m) => m.unlocked);
    const current =
      unlockedMilestones[unlockedMilestones.length - 1] ?? milestones[0]!;
    const nextMilestone = milestones.find((m) => !m.unlocked) ?? null;

    return {
      totalCommunityPoints: this.totalCommunityPoints,
      totalContributionsCount: this.totalContributionsCount,
      currentStage: current.stage,
      visualStateId: current.visualStateId,
      milestones,
      nextMilestone,
    };
  }

  async contributeToTree(
    playerId: PlayerId,
    rawBody: unknown,
    now: Date = new Date(),
  ): Promise<TreeContributionResult> {
    const validation = validateTreeContributionPayload(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    const { resource, quantity, idempotencyKey } = validation.data;
    const dedupeKey = `${playerId}:${idempotencyKey}`;

    return this.activities.ledger.withPlayerLock(playerId, async () => {
      const existing = this.contributionsByKey.get(dedupeKey);
      if (existing) {
        return {
          ...existing,
          treeState: this.getTreeState(),
          balances: this.activities.ledger.getBalances(playerId),
          totalContributionPoints:
            this.activities.getContributionPoints(playerId),
          deduplicated: true,
        };
      }

      const timestamp = now.toISOString();
      this.activities.ledger.debit({
        playerId,
        grants: [{ resource, quantity }],
        sourceType: "tree_spend",
        sourceId: "common_tree",
        reason: `Contributed ${quantity} ${resource} to the Common Christmas Tree`,
        idempotencyKey: `tree:${idempotencyKey}`,
        timestamp,
      });

      const pointsAwarded = TREE_RESOURCE_POINTS[resource] * quantity;
      this.totalCommunityPoints += pointsAwarded;
      this.totalContributionsCount += 1;
      const totalContributionPoints = this.activities.addGameplayPoints(
        playerId,
        pointsAwarded,
      );

      const stats = this.getOrCreateStats(playerId, timestamp);
      stats.treeContributions += 1;

      const beforeIds = new Set(
        this.unlockedAchievements.get(playerId)?.keys() ?? [],
      );
      const allAchievements = this.evaluateAchievements(playerId, now);
      const newlyUnlocked = allAchievements.filter(
        (item) => item.unlocked && !beforeIds.has(item.achievement.id),
      );

      const result: TreeContributionResult = {
        contributionId: `tree_${randomUUID()}`,
        playerId,
        resource,
        quantity,
        pointsAwarded,
        deduplicated: false,
        treeState: this.getTreeState(),
        balances: this.activities.ledger.getBalances(playerId),
        totalContributionPoints,
        unlockedAchievements: newlyUnlocked,
      };

      this.contributionsByKey.set(dedupeKey, result);
      return result;
    });
  }

  evaluateAchievements(
    playerId: PlayerId,
    now: Date = new Date(),
  ): PlayerAchievement[] {
    const timestamp = now.toISOString();
    const summary = this.activities.listActivities(playerId, now);
    const activityCompletions = summary.activities.reduce(
      (sum, item) => sum + item.totalCompletions,
      0,
    );
    const stats = this.getOrCreateStats(playerId, timestamp);
    stats.activityCompletions = Math.max(
      stats.activityCompletions,
      activityCompletions,
    );

    const treeState = this.getTreeState();
    const pointsTotal = this.activities.getContributionPoints(playerId);

    let unlockedMap = this.unlockedAchievements.get(playerId);
    if (!unlockedMap) {
      unlockedMap = new Map<string, string>();
      this.unlockedAchievements.set(playerId, unlockedMap);
    }

    return AUTHORITATIVE_ACHIEVEMENTS.map((achievement) => {
      let progress = 0;
      switch (achievement.triggerType) {
        case "activity_count":
          progress = stats.activityCompletions;
          break;
        case "tree_contributions":
          progress = stats.treeContributions;
          break;
        case "points_total":
          progress = pointsTotal;
          break;
        case "community_milestone":
          progress = treeState.currentStage;
          break;
      }

      const existingTime = unlockedMap.get(achievement.id);
      const isUnlocked =
        existingTime !== undefined || progress >= achievement.threshold;
      if (isUnlocked && !existingTime) {
        unlockedMap.set(achievement.id, timestamp);
      }

      return {
        achievement,
        unlocked: isUnlocked,
        unlockedAt: unlockedMap.get(achievement.id) ?? null,
        progress: Math.min(progress, achievement.threshold),
        target: achievement.threshold,
      };
    });
  }

  getLeaderboard(limit = 25, now: Date = new Date()): LeaderboardSnapshot {
    const candidateIds = new Set<PlayerId>(this.playerStats.keys());
    const boundedLimit = Math.min(Math.max(1, limit), 100);

    const rows = Array.from(candidateIds)
      .map((playerId) => {
        const achievements = this.evaluateAchievements(playerId, now);
        const achievementCount = achievements.filter((a) => a.unlocked).length;
        const points = this.activities.getContributionPoints(playerId);
        const stats = this.playerStats.get(playerId);
        const profile = this.resolvePublicProfile(playerId);
        const fallbackAlias = `Villager ${playerId.slice(-4)}`;

        return {
          playerId,
          displayNameOrAlias: profile?.displayNameOrAlias ?? fallbackAlias,
          avatarId: profile?.avatarId ?? "avatar_01",
          contributionPoints: points,
          achievementCount,
          firstPointAt: stats?.firstPointAt ?? now.toISOString(),
        };
      })
      .filter((row) => row.contributionPoints > 0)
      .sort((a, b) => {
        if (b.contributionPoints !== a.contributionPoints) {
          return b.contributionPoints - a.contributionPoints;
        }
        if (b.achievementCount !== a.achievementCount) {
          return b.achievementCount - a.achievementCount;
        }
        if (a.firstPointAt !== b.firstPointAt) {
          return a.firstPointAt.localeCompare(b.firstPointAt);
        }
        return a.playerId.localeCompare(b.playerId);
      })
      .slice(0, boundedLimit);

    const entries: LeaderboardEntry[] = rows.map((row, index) =>
      sanitizeLeaderboardEntry({
        rank: index + 1,
        playerId: row.playerId,
        displayNameOrAlias: row.displayNameOrAlias,
        avatarId: row.avatarId,
        contributionPoints: row.contributionPoints,
        achievementCount: row.achievementCount,
      }),
    );

    return {
      generatedAt: now.toISOString(),
      scoringRule:
        "Points derive exclusively from server-verified free activities, quests, and Common Tree offerings. Paid purchases award 0 points.",
      tieBreakRule:
        "Ordered by contribution points, then unlocked achievements, then earliest progression timestamp.",
      paidPurchasesAwardPoints: false,
      entries,
    };
  }
}
