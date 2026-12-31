import { randomUUID } from "node:crypto";
import {
  assertPaidActionZeroPoints,
  communityStanding,
  playerLevel,
  type PlayerLevel,
  sanitizeLeaderboardEntry,
  validateTreeContributionPayload,
  type LeaderboardEntry,
  type LeaderboardSnapshot,
  type PlayerAchievement,
  type PlayerId,
  type TreeContributionResult,
  type TreeDonors,
  type TreeMilestone,
  type TreeState,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ActivityService } from "../activities/service.js";
import { AUTHORITATIVE_ACHIEVEMENTS, TREE_MILESTONE_RULES } from "./config.js";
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

export interface Standing {
  playerId: PlayerId;
  lifetimeSpent: number;
  displayName?: string;
  avatarId?: string;
}
export type StandingsProvider = () => Promise<Standing[]>;

export class ProgressionService {
  private totalContributionsCount = 0;
  /** The most Snowflakes the village has pooled (the column keeps its old name); progress never falls below it. */
  private peakLevelUps = 0;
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
    /** Every eligible player and what they have spent. */
    private readonly standings: StandingsProvider = async () => [],
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [tree, contributions, stats, achievements] = await Promise.all([
      this.pool.query<{
        total_contributions_count: string;
      }>(
        "SELECT total_contributions_count FROM tree_state WHERE singleton = true",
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

    this.totalContributionsCount = Number(
      tree.rows[0]?.total_contributions_count ?? 0,
    );
    try {
      const peak = await this.pool.query<{ peak_level_ups: string }>(
        "SELECT peak_level_ups FROM tree_state WHERE singleton = true",
      );
      this.peakLevelUps = Number(peak.rows[0]?.peak_level_ups ?? 0);
    } catch (error) {
      // Migration 0016 not applied yet: the peak is kept in memory only.
      if ((error as { code?: string }).code !== "42703") throw error;
      console.warn("tree_state.peak_level_ups missing: apply migration 0016");
    }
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
    await this.getTreeState();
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

  async getPlayerLevel(playerId: PlayerId): Promise<PlayerLevel> {
    const own = (await this.standings()).find((s) => s.playerId === playerId);
    return playerLevel(own?.lifetimeSpent ?? 0);
  }

  /** An administrator's chosen stage, when there is one. */
  stageOverride: () => number | null = () => null;

  private async savePeak(peak: number): Promise<void> {
    try {
      await this.pool?.query(
        `UPDATE tree_state
         SET peak_level_ups = GREATEST(peak_level_ups, $1)
         WHERE singleton = true`,
        [peak],
      );
    } catch {
      console.warn("The village's best progress could not be saved");
    }
  }

  async getTreeState(): Promise<TreeState> {
    const levels = (await this.standings()).map((s) => s.lifetimeSpent);
    // Remember the best the village has done: refunds and leavers cannot undo it.
    const reachedNow = communityStanding(levels).communityLevel;
    if (reachedNow > this.peakLevelUps) {
      this.peakLevelUps = reachedNow;
      void this.savePeak(reachedNow);
    }
    const standing = communityStanding(levels, this.peakLevelUps);
    const chosen = this.stageOverride();
    const shown = (chosen ?? standing.stage) as typeof standing.stage;
    const milestones: TreeMilestone[] = TREE_MILESTONE_RULES.map(
      (rule, index) => ({
        ...rule,
        thresholdPoints: standing.stageThresholds[index]!,
        unlocked: shown >= rule.stage,
      }),
    );
    const current = milestones.find((m) => m.stage === shown) ?? milestones[0]!;
    const state: TreeState = {
      eligiblePlayers: standing.eligiblePlayers,
      communityLevel: standing.communityLevel,
      averageLevel: standing.averageLevel,
      nextStageAt: standing.nextStageAt,
      totalContributionsCount: this.totalContributionsCount,
      currentStage: shown,
      stageMode: chosen === null ? "automatic" : "manual",
      automaticStage: standing.stage,
      visualStateId: current.visualStateId,
      milestones,
      nextMilestone: milestones.find((m) => !m.unlocked) ?? null,
    };
    this.onTreeStateChange?.(state, new Date());
    return state;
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
          treeState: await this.getTreeState(),
          balances: this.activities.ledger.getBalances(playerId),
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
      this.totalContributionsCount += 1;
      await this.getTreeState();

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
        deduplicated: false,
        treeState: await this.getTreeState(),
        balances: this.activities.ledger.getBalances(playerId),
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

    const treeState = await this.getTreeState();
    const spent = (await this.standings()).find((s) => s.playerId === playerId);
    const level = playerLevel(spent?.lifetimeSpent ?? 0).level;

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
        case "player_level":
          progress = level;
          break;
        case "community_milestone":
          progress = treeState.automaticStage ?? treeState.currentStage;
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

  /** Top donors to the village tree: public name and total, nothing else. */
  async getTreeDonors(playerId: PlayerId, limit = 10): Promise<TreeDonors> {
    const gifts = this.activities.ledger.treeDonations();
    const names = new Map(
      (await this.standings()).map((row) => [row.playerId, row] as const),
    );
    const ranked = [...gifts.entries()]
      .filter(([id, total]) => total > 0 && names.has(id))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const nameOf = (id: PlayerId): string => {
      const row = names.get(id);
      return (
        row?.displayName ??
        this.resolvePublicProfile(id)?.displayNameOrAlias ??
        `Villager ${id.slice(-4)}`
      );
    };
    const place = ranked.findIndex(([id]) => id === playerId);
    return {
      donors: ranked
        .slice(0, Math.min(Math.max(1, limit), 25))
        .map(([id, total], index) => ({
          rank: index + 1,
          displayNameOrAlias: nameOf(id),
          total,
          isYou: id === playerId,
        })),
      you: {
        total: gifts.get(playerId) ?? 0,
        rank: place >= 0 ? place + 1 : null,
      },
      villageTotal: ranked.reduce((sum, [, total]) => sum + total, 0),
    };
  }

  async getLeaderboard(
    limit = 25,
    now: Date = new Date(),
    offset = 0,
  ): Promise<LeaderboardSnapshot> {
    const boundedLimit = Math.min(Math.max(1, limit), 100);
    const start = Number.isInteger(offset) && offset > 0 ? offset : 0;
    const rows = (await this.standings()).map((standing) => ({
      ...standing,
      ...playerLevel(standing.lifetimeSpent),
      achievementCount:
        this.unlockedAchievements.get(standing.playerId)?.size ?? 0,
    }));
    rows.sort(
      (a, b) =>
        b.level - a.level ||
        b.lifetimeSpent - a.lifetimeSpent ||
        b.achievementCount - a.achievementCount ||
        a.playerId.localeCompare(b.playerId),
    );
    const entries: LeaderboardEntry[] = rows
      .slice(start, start + boundedLimit)
      .map((row, index) => {
        const profile = this.resolvePublicProfile(row.playerId);
        return sanitizeLeaderboardEntry({
          rank: start + index + 1,
          playerId: row.playerId,
          displayNameOrAlias:
            row.displayName ??
            profile?.displayNameOrAlias ??
            `Villager ${row.playerId.slice(-4)}`,
          avatarId: row.avatarId ?? profile?.avatarId ?? "avatar_01",
          level: row.level,
          title: row.title,
          lifetimeSpent: row.lifetimeSpent,
          achievementCount: row.achievementCount,
        });
      });
    return {
      generatedAt: now.toISOString(),
      scoringRule:
        "Player level comes from Snowflakes spent on successful purchases.",
      tieBreakRule:
        "By level, then lifetime Snowflakes spent, then achievements.",
      entries,
      total: rows.length,
      offset: start,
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
          0, // no points are awarded any more
          JSON.stringify(result),
          timestamp,
        ],
      );
      await client.query(
        `UPDATE tree_state
         SET total_contributions_count = $1,
             updated_at = $2
         WHERE singleton = true`,
        [this.totalContributionsCount, timestamp],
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
