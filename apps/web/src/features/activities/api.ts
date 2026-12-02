import {
  activityCatalogueFixtures,
  type ActivityCompletionResult,
  type ActivityWithStatus,
  type DailyResetWindow,
  type QuestProgress,
  type ResourceBalance,
} from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../../lib/api.js";

/** `GET /v1/activities` response (FB-18). */
export interface ActivityList {
  activities: ActivityWithStatus[];
  balances: ResourceBalance[];
  resetWindow: DailyResetWindow;
  totalContributionPoints: number;
}

/** `GET /v1/quests/today` response (FB-18). */
export interface TodayQuests {
  quests: QuestProgress[];
  resetWindow: DailyResetWindow;
}

export interface ActivitiesApi {
  listActivities(): Promise<ActivityList>;
  getTodayQuests(): Promise<TodayQuests>;
  completeActivity(
    activityId: string,
    idempotencyKey: string,
  ): Promise<ActivityCompletionResult>;
}

/**
 * Client for the activities API. The request body carries only the
 * idempotency key: rewards, points and balances are decided by the server
 * (it rejects any client-supplied reward fields).
 */
export function createActivitiesApi(options: {
  getToken?: () => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): ActivitiesApi {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (options.getToken)
      headers.set("authorization", `Bearer ${await options.getToken()}`);
    if (init.body) headers.set("content-type", "application/json");
    const result = await requestApi<T>(
      path,
      { ...init, headers },
      options.fetcher,
      options.baseUrl,
    );
    return result.data;
  }

  return {
    listActivities: () => call<ActivityList>("/v1/activities"),
    getTodayQuests: () => call<TodayQuests>("/v1/quests/today"),
    completeActivity: (activityId, idempotencyKey) =>
      call<ActivityCompletionResult>(
        `/v1/activities/${encodeURIComponent(activityId)}/complete`,
        { method: "POST", body: JSON.stringify({ idempotencyKey }) },
      ),
  };
}

const clone = <T>(value: T): T => structuredClone(value);

/**
 * In-browser stand-in for the activities API, built from the shared FB-17
 * fixtures. It plays the server's role (including granting catalogue
 * rewards) so the UI can be developed and demoed without a backend. The UI
 * itself never calculates rewards; it only renders what an API returns.
 */
export function createMockActivitiesApi(
  options: { latencyMs?: number } = {},
): ActivitiesApi {
  const fixture = activityCatalogueFixtures;
  const resetWindow = clone(fixture.resetWindow);
  const balances = new Map(
    fixture.balances.map((entry) => [entry.resource, entry.quantity]),
  );
  let points = 45;
  const counts = new Map(
    fixture.statuses.map((s) => [s.activityId, s.completionsInWindow]),
  );
  const forcedUnavailable = new Set(
    fixture.statuses
      .filter((s) => s.status === "unavailable")
      .map((s) => s.activityId),
  );
  const claimedQuests = new Set<string>();
  const seenKeys = new Map<string, ActivityCompletionResult>();

  const wait = () =>
    new Promise((resolve) => setTimeout(resolve, options.latencyMs ?? 250));

  function statusOf(activityId: string): ActivityWithStatus {
    const activity = fixture.catalogue.activities.find(
      (a) => a.id === activityId,
    );
    if (!activity) throw new Error(`Unknown activity ${activityId}`);
    const done = counts.get(activityId) ?? 0;
    let status: ActivityWithStatus["status"] = "available";
    if (!activity.enabled || forcedUnavailable.has(activityId))
      status = "unavailable";
    else if (
      activity.maxCompletionsTotal !== null &&
      done >= activity.maxCompletionsTotal
    )
      status = "completed";
    else if (done >= activity.maxCompletionsPerDay)
      status = activity.maxCompletionsPerDay === 1 ? "completed" : "capped";
    return {
      activity: clone(activity),
      status,
      completionsInWindow: done,
      maxCompletionsPerDay: activity.maxCompletionsPerDay,
      totalCompletions: done,
      nextResetAt: resetWindow.resetsAt,
    };
  }

  function balanceList(): ResourceBalance[] {
    return [...balances].map(([resource, quantity]) => ({
      resource,
      quantity,
    }));
  }

  function questProgress(): QuestProgress[] {
    return fixture.catalogue.quests.map((quest) => {
      const completedActivityIds = quest.requiredActivityIds.filter(
        (id) => (counts.get(id) ?? 0) > 0,
      );
      const progressCount = Math.min(
        completedActivityIds.length,
        quest.targetCount,
      );
      const claimedInWindow = claimedQuests.has(quest.id);
      return {
        quest: clone(quest),
        completedActivityIds,
        remainingActivityIds: quest.requiredActivityIds.filter(
          (id) => !completedActivityIds.includes(id),
        ),
        progressCount,
        targetCount: quest.targetCount,
        claimedInWindow,
        claimable:
          quest.enabled &&
          !claimedInWindow &&
          progressCount >= quest.targetCount,
      };
    });
  }

  function grant(rewards: readonly ResourceBalance[]) {
    for (const reward of rewards)
      balances.set(
        reward.resource,
        (balances.get(reward.resource) ?? 0) + reward.quantity,
      );
  }

  return {
    async listActivities() {
      await wait();
      return {
        activities: fixture.catalogue.activities.map((a) => statusOf(a.id)),
        balances: balanceList(),
        resetWindow: clone(resetWindow),
        totalContributionPoints: points,
      };
    },

    async getTodayQuests() {
      await wait();
      return { quests: questProgress(), resetWindow: clone(resetWindow) };
    },

    async completeActivity(activityId, idempotencyKey) {
      await wait();
      const previous = seenKeys.get(idempotencyKey);
      if (previous) return { ...clone(previous), deduplicated: true };
      if (statusOf(activityId).status !== "available")
        throw new ApiRequestError(
          "This activity can't be completed right now",
          "ACTIVITY_NOT_AVAILABLE",
          "req_mock",
        );

      const { activity } = statusOf(activityId);
      counts.set(activityId, (counts.get(activityId) ?? 0) + 1);
      grant(activity.reward.resources);
      points += activity.reward.pointsAwarded;

      const unlockedQuests = questProgress()
        .filter((progress) => progress.claimable)
        .map((progress) => {
          claimedQuests.add(progress.quest.id);
          grant(progress.quest.reward.resources);
          points += progress.quest.reward.pointsAwarded;
          return {
            questId: progress.quest.id,
            title: progress.quest.title,
            pointsAwarded: progress.quest.reward.pointsAwarded,
            rewards: clone([...progress.quest.reward.resources]),
            ledgerEntries: [],
          };
        });

      const result: ActivityCompletionResult = {
        event: {
          id: `event_${idempotencyKey}`,
          playerId: "player_mock",
          activityId,
          completedAt: new Date().toISOString(),
          idempotencyKey,
          rewards: clone([...activity.reward.resources]),
          pointsAwarded: activity.reward.pointsAwarded,
        },
        ledgerEntries: [],
        unlockedQuests,
        balances: balanceList(),
        totalContributionPoints: points,
        deduplicated: false,
      };
      seenKeys.set(idempotencyKey, clone(result));
      return result;
    },
  };
}
