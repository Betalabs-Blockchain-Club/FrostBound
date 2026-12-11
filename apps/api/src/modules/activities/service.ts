import { randomUUID } from "node:crypto";
import {
  validateCompletionPayload,
  type ActivityCatalogueEntry,
  type ActivityCompletionResult,
  type ActivityEvent,
  type ActivityWithStatus,
  type DailyResetWindow,
  type PlayerId,
  type QuestProgress,
  type ResourceBalance,
  type UnlockedQuestAward,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import {
  ActivityCatalogueRegistry,
  computeDailyResetWindow,
  defaultActivityCatalogue,
} from "./catalogue.js";
import { ResourceLedgerService } from "./ledger.js";
import type { Pool } from "pg";

interface StoredActivityCompletion {
  event: ActivityEvent;
  bucketDate: string;
}

interface StoredQuestClaim {
  questId: string;
  bucketDate: string;
  event: ActivityEvent;
}

export class ActivityService {
  private readonly eventsByPlayer = new Map<
    PlayerId,
    StoredActivityCompletion[]
  >();
  private readonly questClaimsByPlayer = new Map<
    PlayerId,
    StoredQuestClaim[]
  >();
  private readonly completionResultsByKey = new Map<
    string,
    ActivityCompletionResult
  >();
  private readonly pointsByPlayer = new Map<PlayerId, number>();

  constructor(
    readonly catalogue: ActivityCatalogueRegistry = defaultActivityCatalogue,
    readonly ledger: ResourceLedgerService = new ResourceLedgerService(),
    private readonly pool?: Pool,
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [completions, claims, points] = await Promise.all([
      this.pool.query<{
        player_id: string;
        activity_id: string;
        idempotency_key: string;
        bucket_date: string;
        data: {
          event: ActivityEvent;
          bucketDate: string;
          result: ActivityCompletionResult;
        };
      }>(
        `SELECT player_id, activity_id, idempotency_key, bucket_date, data
         FROM activity_completions`,
      ),
      this.pool.query<{
        player_id: string;
        quest_id: string;
        bucket_date: string;
        data: StoredQuestClaim;
      }>("SELECT player_id, quest_id, bucket_date, data FROM quest_claims"),
      this.pool.query<{ player_id: string; points: string }>(
        "SELECT player_id, points FROM player_gameplay_points",
      ),
    ]);

    this.eventsByPlayer.clear();
    this.questClaimsByPlayer.clear();
    this.completionResultsByKey.clear();
    this.pointsByPlayer.clear();
    for (const row of completions.rows) {
      const { event, bucketDate, result } = row.data;
      this.getPlayerEvents(row.player_id).push({ event, bucketDate });
      this.completionResultsByKey.set(
        `${row.player_id}:${row.activity_id}:${row.idempotency_key}`,
        result,
      );
    }
    for (const row of claims.rows) {
      this.getPlayerQuestClaims(row.player_id).push(row.data);
    }
    for (const row of points.rows) {
      this.pointsByPlayer.set(row.player_id, Number(row.points));
    }
  }

  private getPlayerEvents(playerId: PlayerId): StoredActivityCompletion[] {
    let list = this.eventsByPlayer.get(playerId);
    if (!list) {
      list = [];
      this.eventsByPlayer.set(playerId, list);
    }
    return list;
  }

  private getPlayerQuestClaims(playerId: PlayerId): StoredQuestClaim[] {
    let list = this.questClaimsByPlayer.get(playerId);
    if (!list) {
      list = [];
      this.questClaimsByPlayer.set(playerId, list);
    }
    return list;
  }

  getContributionPoints(playerId: PlayerId): number {
    return this.pointsByPlayer.get(playerId) ?? 0;
  }

  /**
   * Adds gameplay-derived contribution points. Used exclusively by trusted
   * backend gameplay modules (activities, quests, tree contributions).
   */
  addGameplayPoints(playerId: PlayerId, points: number): number {
    if (!Number.isInteger(points) || points < 0) {
      throw new Error("Gameplay points delta must be a non-negative integer");
    }
    const next = (this.pointsByPlayer.get(playerId) ?? 0) + points;
    this.pointsByPlayer.set(playerId, next);
    return next;
  }

  listActivities(
    playerId: PlayerId,
    now: Date = new Date(),
  ): {
    activities: ActivityWithStatus[];
    balances: ResourceBalance[];
    resetWindow: DailyResetWindow;
    totalContributionPoints: number;
  } {
    const resetWindow = computeDailyResetWindow(
      now,
      this.catalogue.getCatalogue().rules.resetTimezone,
    );
    const playerEvents = this.getPlayerEvents(playerId);

    const activities: ActivityWithStatus[] = this.catalogue
      .getCatalogue()
      .activities.map((activity) => {
        const completionsTotal = playerEvents.filter(
          (entry) => entry.event.activityId === activity.id,
        ).length;
        const completionsInWindow = playerEvents.filter(
          (entry) =>
            entry.event.activityId === activity.id &&
            entry.bucketDate === resetWindow.bucketDate,
        ).length;

        let status: ActivityWithStatus["status"] = "available";
        if (!activity.enabled) {
          status = "unavailable";
        } else if (
          activity.maxCompletionsTotal !== null &&
          completionsTotal >= activity.maxCompletionsTotal
        ) {
          status = "completed";
        } else if (completionsInWindow >= activity.maxCompletionsPerDay) {
          status = activity.maxCompletionsPerDay === 1 ? "completed" : "capped";
        }

        return {
          activity,
          status,
          completionsInWindow,
          maxCompletionsPerDay: activity.maxCompletionsPerDay,
          totalCompletions: completionsTotal,
          nextResetAt: resetWindow.resetsAt,
        };
      });

    return {
      activities,
      balances: this.ledger.getBalances(playerId),
      resetWindow,
      totalContributionPoints: this.getContributionPoints(playerId),
    };
  }

  getTodayQuests(
    playerId: PlayerId,
    now: Date = new Date(),
  ): { quests: QuestProgress[]; resetWindow: DailyResetWindow } {
    const resetWindow = computeDailyResetWindow(
      now,
      this.catalogue.getCatalogue().rules.resetTimezone,
    );
    const playerEvents = this.getPlayerEvents(playerId);
    const questClaims = this.getPlayerQuestClaims(playerId);

    const quests: QuestProgress[] = this.catalogue
      .getCatalogue()
      .quests.map((quest) => {
        const completedSet = new Set(
          playerEvents
            .filter(
              (entry) =>
                quest.frequency === "milestone" ||
                entry.bucketDate === resetWindow.bucketDate,
            )
            .map((entry) => entry.event.activityId),
        );

        const completedActivityIds = quest.requiredActivityIds.filter((id) =>
          completedSet.has(id),
        );
        const remainingActivityIds = quest.requiredActivityIds.filter(
          (id) => !completedSet.has(id),
        );
        const claimsInWindow = questClaims.filter(
          (claim) =>
            claim.questId === quest.id &&
            (quest.frequency === "milestone" ||
              claim.bucketDate === resetWindow.bucketDate),
        ).length;
        const claimedInWindow = claimsInWindow >= quest.maxClaimsPerWindow;
        const progressCount = Math.min(
          completedActivityIds.length,
          quest.targetCount,
        );

        return {
          quest,
          completedActivityIds,
          remainingActivityIds,
          progressCount,
          targetCount: quest.targetCount,
          claimedInWindow,
          claimable:
            quest.enabled &&
            !claimedInWindow &&
            progressCount >= quest.targetCount,
        };
      });

    return { quests, resetWindow };
  }

  async completeActivity(
    playerId: PlayerId,
    activityId: string,
    rawBody: unknown,
    now: Date = new Date(),
  ): Promise<ActivityCompletionResult> {
    const validation = validateCompletionPayload(rawBody);
    if (!validation.valid) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", validation.error);
    }

    const activity = this.catalogue.getActivity(activityId);
    if (!activity) {
      throw new ApiRouteError(
        404,
        "ACTIVITY_NOT_FOUND",
        `Unknown activity: ${activityId}`,
      );
    }
    if (!activity.enabled) {
      throw new ApiRouteError(
        409,
        "ACTIVITY_UNAVAILABLE",
        `Activity ${activityId} is currently disabled`,
      );
    }
    if (
      validation.data.evidence?.locationId &&
      validation.data.evidence.locationId !== activity.locationId
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        `Activity ${activityId} must be completed at location ${activity.locationId}`,
      );
    }

    const { idempotencyKey } = validation.data;
    const dedupeCompositeKey = `${playerId}:${activityId}:${idempotencyKey}`;

    return this.ledger.withPlayerLock(playerId, async () => {
      const existingResult =
        this.completionResultsByKey.get(dedupeCompositeKey);
      if (existingResult) {
        return {
          ...existingResult,
          balances: this.ledger.getBalances(playerId),
          totalContributionPoints: this.getContributionPoints(playerId),
          deduplicated: true,
        };
      }

      const resetWindow = computeDailyResetWindow(
        now,
        this.catalogue.getCatalogue().rules.resetTimezone,
      );
      const playerEvents = this.getPlayerEvents(playerId);

      this.assertCapsAllowCompletion(
        activity,
        playerEvents,
        resetWindow.bucketDate,
      );

      const timestamp = now.toISOString();
      const event: ActivityEvent = {
        id: `act_${randomUUID()}`,
        playerId,
        activityId: activity.id,
        completedAt: timestamp,
        idempotencyKey,
        rewards: activity.reward.resources.map((r) => ({ ...r })),
        pointsAwarded: activity.reward.pointsAwarded,
      };

      const ledgerEntries = await this.ledger.credit({
        playerId,
        grants: activity.reward.resources,
        sourceType: activity.reward.sourceType,
        sourceId: activity.id,
        reason: `Completed activity: ${activity.title}`,
        idempotencyKey: `activity:${activity.id}:${idempotencyKey}`,
        timestamp,
      });

      this.addGameplayPoints(playerId, activity.reward.pointsAwarded);
      playerEvents.push({ event, bucketDate: resetWindow.bucketDate });

      const unlockedQuests = await this.evaluateAndAwardQuests(
        playerId,
        activity.id,
        resetWindow.bucketDate,
        timestamp,
      );

      const result: ActivityCompletionResult = {
        event,
        ledgerEntries,
        unlockedQuests,
        balances: this.ledger.getBalances(playerId),
        totalContributionPoints: this.getContributionPoints(playerId),
        deduplicated: false,
      };

      this.completionResultsByKey.set(dedupeCompositeKey, result);
      if (this.pool) {
        await this.pool.query(
          `INSERT INTO activity_completions (
             id, player_id, activity_id, bucket_date, idempotency_key, data,
             completed_at
           ) VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           ON CONFLICT (player_id, activity_id, idempotency_key) DO NOTHING`,
          [
            event.id,
            playerId,
            activity.id,
            resetWindow.bucketDate,
            idempotencyKey,
            JSON.stringify({
              event,
              bucketDate: resetWindow.bucketDate,
              result,
            }),
            timestamp,
          ],
        );
        await this.saveContributionPoints(playerId);
      }
      return result;
    });
  }

  private assertCapsAllowCompletion(
    activity: ActivityCatalogueEntry,
    playerEvents: readonly StoredActivityCompletion[],
    bucketDate: string,
  ): void {
    const totalCount = playerEvents.filter(
      (entry) => entry.event.activityId === activity.id,
    ).length;

    if (
      activity.maxCompletionsTotal !== null &&
      totalCount >= activity.maxCompletionsTotal
    ) {
      throw new ApiRouteError(
        409,
        "ACTIVITY_CAP_REACHED",
        `Activity ${activity.id} has reached its lifetime limit`,
      );
    }

    const dailyCount = playerEvents.filter(
      (entry) =>
        entry.event.activityId === activity.id &&
        entry.bucketDate === bucketDate,
    ).length;

    if (dailyCount >= activity.maxCompletionsPerDay) {
      throw new ApiRouteError(
        409,
        "DAILY_CAP_REACHED",
        `Activity ${activity.id} has reached its daily limit for ${bucketDate}`,
      );
    }
  }

  private async evaluateAndAwardQuests(
    playerId: PlayerId,
    completedActivityId: string,
    bucketDate: string,
    timestamp: string,
  ): Promise<UnlockedQuestAward[]> {
    const unlocked: UnlockedQuestAward[] = [];
    const playerEvents = this.getPlayerEvents(playerId);
    const questClaims = this.getPlayerQuestClaims(playerId);

    for (const quest of this.catalogue.listEnabledQuests()) {
      if (!quest.requiredActivityIds.includes(completedActivityId)) {
        continue;
      }

      const existingClaims = questClaims.filter(
        (claim) =>
          claim.questId === quest.id &&
          (quest.frequency === "milestone" || claim.bucketDate === bucketDate),
      ).length;
      if (existingClaims >= quest.maxClaimsPerWindow) {
        continue;
      }

      const completedSet = new Set(
        playerEvents
          .filter(
            (entry) =>
              quest.frequency === "milestone" ||
              entry.bucketDate === bucketDate,
          )
          .map((entry) => entry.event.activityId),
      );
      const matchedCount = quest.requiredActivityIds.filter((id) =>
        completedSet.has(id),
      ).length;

      if (matchedCount < quest.targetCount) {
        continue;
      }

      const questKey = `quest:${quest.id}:${quest.frequency === "milestone" ? "global" : bucketDate}`;
      const ledgerEntries = await this.ledger.credit({
        playerId,
        grants: quest.reward.resources,
        sourceType: quest.reward.sourceType,
        sourceId: quest.id,
        reason: `Completed quest: ${quest.title}`,
        idempotencyKey: questKey,
        timestamp,
      });

      this.addGameplayPoints(playerId, quest.reward.pointsAwarded);

      const questEvent: ActivityEvent = {
        id: `qst_${randomUUID()}`,
        playerId,
        activityId: quest.id,
        completedAt: timestamp,
        idempotencyKey: questKey,
        rewards: quest.reward.resources.map((r) => ({ ...r })),
        pointsAwarded: quest.reward.pointsAwarded,
      };
      questClaims.push({ questId: quest.id, bucketDate, event: questEvent });
      if (this.pool) {
        const claim: StoredQuestClaim = {
          questId: quest.id,
          bucketDate,
          event: questEvent,
        };
        await this.pool.query(
          `INSERT INTO quest_claims
             (id, player_id, quest_id, bucket_date, idempotency_key, data, claimed_at)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
           ON CONFLICT (player_id, quest_id, bucket_date, idempotency_key)
           DO NOTHING`,
          [
            questEvent.id,
            playerId,
            quest.id,
            quest.frequency === "milestone" ? "global" : bucketDate,
            questKey,
            JSON.stringify(claim),
            timestamp,
          ],
        );
      }

      unlocked.push({
        questId: quest.id,
        title: quest.title,
        pointsAwarded: quest.reward.pointsAwarded,
        rewards: quest.reward.resources.map((r) => ({ ...r })),
        ledgerEntries,
      });
    }

    return unlocked;
  }

  async saveContributionPoints(playerId: PlayerId): Promise<void> {
    if (!this.pool) return;
    await this.pool.query(
      `INSERT INTO player_gameplay_points (player_id, points)
       VALUES ($1, $2)
       ON CONFLICT (player_id) DO UPDATE SET points = EXCLUDED.points`,
      [playerId, this.getContributionPoints(playerId)],
    );
  }
}
