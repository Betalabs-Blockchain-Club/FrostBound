import {
  type ActivityCompletionResult,
  type ActivityWithStatus,
  type DailyResetWindow,
  type QuestProgress,
  type ResourceBalance,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";
import { requestHumanToken } from "../../lib/humanCheck.js";
import { signalHeaders } from "../../lib/humanSignals.js";
import { createPlayTickets } from "../../lib/playTickets.js";

/** `GET /v1/activities` response (FB-18). */
export interface ActivityList {
  activities: ActivityWithStatus[];
  balances: ResourceBalance[];
  resetWindow: DailyResetWindow;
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
  /** Tells the server a card was opened, so its reward can be claimed. */
  openCard?(activityId: string): Promise<void>;
  /** Reports a hidden control being touched. */
  tripwire?(): Promise<void>;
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

  const tickets = createPlayTickets(
    (kind, id, headers) =>
      call("/v1/play/start", {
        method: "POST",
        headers,
        body: JSON.stringify({ kind, id }),
      }),
    { signals: signalHeaders, humanToken: requestHumanToken },
  );

  return {
    openCard: (activityId) => tickets.open("activity", activityId),
    tripwire: async () => {
      await call("/v1/play/tripwire", { method: "POST", body: "{}" });
    },
    listActivities: () => call<ActivityList>("/v1/activities"),
    getTodayQuests: () => call<TodayQuests>("/v1/quests/today"),
    completeActivity: (activityId, idempotencyKey) =>
      tickets.claim("activity", activityId, (headers) =>
        call<ActivityCompletionResult>(
          `/v1/activities/${encodeURIComponent(activityId)}/complete`,
          {
            method: "POST",
            headers,
            body: JSON.stringify({ idempotencyKey }),
          },
        ),
      ),
  };
}
