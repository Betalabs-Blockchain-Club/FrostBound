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
import type { Pool } from "pg";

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
    private readonly onTreeStateChange?: (state: TreeState, now: Date) => void,
    private readonly pool?: Pool,
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [tree, contributions, stats, achievements] = await Promise.all([
      this.pool.query<{
        total_community_points: string;
        total_contributions_count: string;
      }>(
        "SELECT total_community_points, total_contributions_count FROM tree_state WHERE singleton = true",
      ),
      this.pool.query<{
        player_id: string;
        idempotency_key: string;
        data: TreeContributionResult;
      }>("SELECT player_id, idempotency_key, data FROM tree_contributions"),
      this.pool.query<{
        player_id: string;
        activity_completions: number;
        tree_contributions: number;
        first_point_at: Date;
      }>(
        `SELECT player_id, activity_completions, tree_contributions, first_point_at
         FROM player_progression_stats`,
      ),
      this.pool.query<{
        player_id: string;
        achievement_id: string;
        unlocked_at: Date;
      }>(
        "SELECT player_id, achievement_id, unlocked_at FROM achievement_unlocks",
      ),
    ]);

    this.totalCommunityPoints = Number(
      tree.rows[0]?.total_community_points ?? 0,
    );
    this.totalContributionsCount = Number(
      tree.rows[0]?.total_contributions_count ?? 0,
    );
    this.contributionsByKey.clear();
    for (const row of contributions.rows) {
      this.contributionsByKey.set(
        `${row.player_id}:${row.idempotency_key}`,
        row.data,
      );
    }
    this.playerStats.clear();
    for (const row of stats.rows) {
      this.playerStats.set(row.player_id, {
        activityCompletions: row.activity_completions,
        treeContributions: row.tree_contributions,
        firstPointAt: row.first_point_at.toISOString(),
      });
    }
    this.unlockedAchievements.clear();
    for (const row of achievements.rows) {
      const unlocked =
        this.unlockedAchievements.get(row.player_id) ??
        new Map<string, string>();
      unlocked.set(row.achievement_id, row.unlocked_at.toISOString());
      this.unlockedAchievements.set(row.player_id, unlocked);
    }
    this.onTreeStateChange?.(this.getTreeState(), new Date());
  }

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
  async syncPlayerActivityProgress(
    playerId: PlayerId,
    now: Date = new Date(),
  ): Promise<PlayerAchievement[]> {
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
      await this.activities.ledger.debit({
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
      this.onTreeStateChange?.(this.getTreeState(), now);
      const totalContributionPoints = this.activities.addGameplayPoints(
        playerId,
        pointsAwarded,
      );

      const stats = this.getOrCreateStats(playerId, timestamp);
      stats.treeContributions += 1;

      const beforeIds = new Set(
        this.unlockedAchievements.get(playerId)?.keys() ?? [],
      );
      const allAchievements = await this.evaluateAchievements(playerId, now);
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
      await this.persistContribution(result, idempotencyKey, timestamp);
      return result;
    });
  }

  async evaluateAchievements(
    playerId: PlayerId,
    now: Date = new Date(),
  ): Promise<PlayerAchievement[]> {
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

    const result = AUTHORITATIVE_ACHIEVEMENTS.map((achievement) => {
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
    if (this.pool) {
      for (const [achievementId, unlockedAt] of unlockedMap) {
        await this.pool.query(
          `INSERT INTO achievement_unlocks (player_id, achievement_id, unlocked_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (player_id, achievement_id) DO NOTHING`,
          [playerId, achievementId, unlockedAt],
        );
      }
      await this.persistPlayerStats(playerId, stats);
    }
    return result;
  }

  async getLeaderboard(
    limit = 25,
    now: Date = new Date(),
  ): Promise<LeaderboardSnapshot> {
    const candidateIds = new Set<PlayerId>(this.playerStats.keys());
    const boundedLimit = Math.min(Math.max(1, limit), 100);

    const rows = await Promise.all(
      Array.from(candidateIds).map(async (playerId) => {
        const achievements = await this.evaluateAchievements(playerId, now);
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
      }),
    );
    const rankedRows = rows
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

    const entries: LeaderboardEntry[] = rankedRows.map((row, index) =>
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

  private async persistContribution(
    result: TreeContributionResult,
    idempotencyKey: string,
    timestamp: string,
  ): Promise<void> {
    if (!this.pool) return;
    const stats = this.playerStats.get(result.playerId);
    if (!stats) return;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO tree_contributions
           (id, player_id, idempotency_key, resource, quantity, points_awarded,
            data, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
         ON CONFLICT (player_id, idempotency_key) DO NOTHING`,
        [
          result.contributionId,
          result.playerId,
          idempotencyKey,
          result.resource,
          result.quantity,
          result.pointsAwarded,
          JSON.stringify(result),
          timestamp,
        ],
      );
      await client.query(
        `UPDATE tree_state
         SET total_community_points = $1,
             total_contributions_count = $2,
             updated_at = $3
         WHERE singleton = true`,
        [this.totalCommunityPoints, this.totalContributionsCount, timestamp],
      );
      await client.query(
        `INSERT INTO player_progression_stats
           (player_id, activity_completions, tree_contributions, first_point_at)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (player_id) DO UPDATE SET
           activity_completions = EXCLUDED.activity_completions,
           tree_contributions = EXCLUDED.tree_contributions`,
        [
          result.playerId,
          stats.activityCompletions,
          stats.treeContributions,
          stats.firstPointAt,
        ],
      );
      await client.query(
        `INSERT INTO player_gameplay_points (player_id, points)
         VALUES ($1, $2)
         ON CONFLICT (player_id) DO UPDATE SET points = EXCLUDED.points`,
        [result.playerId, result.totalContributionPoints],
      );
      for (const [achievementId, unlockedAt] of this.unlockedAchievements.get(
        result.playerId,
      ) ?? []) {
        await client.query(
          `INSERT INTO achievement_unlocks (player_id, achievement_id, unlocked_at)
           VALUES ($1, $2, $3)
           ON CONFLICT (player_id, achievement_id) DO NOTHING`,
          [result.playerId, achievementId, unlockedAt],
        );
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  private async persistPlayerStats(
    playerId: PlayerId,
    stats: PlayerProgressionStats,
  ): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO player_progression_stats
         (player_id, activity_completions, tree_contributions, first_point_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (player_id) DO UPDATE SET
         activity_completions = EXCLUDED.activity_completions,
         tree_contributions = EXCLUDED.tree_contributions`,
      [
        playerId,
        stats.activityCompletions,
        stats.treeContributions,
        stats.firstPointAt,
      ],
    );
  }
}
