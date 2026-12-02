import type { ResourceBalance } from "@frostbound/contracts";
import { ApiRequestError } from "../../lib/api.js";
import type { ActivitiesApi, ActivityList, TodayQuests } from "./api.js";

/** What the server granted for one completion, ready to announce. */
export interface RewardNotice {
  activityTitle: string;
  rewards: ResourceBalance[];
  pointsAwarded: number;
  questTitles: string[];
  deduplicated: boolean;
}

export type ActivitiesState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      list: ActivityList;
      quests: TodayQuests;
      completingId: string | null;
      notice: RewardNotice | null;
      actionError: string | null;
    };

const LOAD_ERROR =
  "We couldn't load today's activities. Check your connection and try again.";

/**
 * State for the activities screen. Every number it exposes (balances,
 * statuses, quest progress, points, rewards) comes from an API response;
 * nothing is derived or added up on the client.
 */
export function createActivitiesStore(
  api: ActivitiesApi,
  newKey: () => string = () => `act_${crypto.randomUUID()}`,
) {
  let state: ActivitiesState = { status: "loading" };
  const listeners = new Set<() => void>();

  function set(next: ActivitiesState) {
    state = next;
    for (const listener of listeners) listener();
  }

  async function fetchAll() {
    const [list, quests] = await Promise.all([
      api.listActivities(),
      api.getTodayQuests(),
    ]);
    return { list, quests };
  }

  return {
    getState: () => state,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async load() {
      set({ status: "loading" });
      try {
        const { list, quests } = await fetchAll();
        set({
          status: "ready",
          list,
          quests,
          completingId: null,
          notice: null,
          actionError: null,
        });
      } catch {
        set({ status: "error", message: LOAD_ERROR });
      }
    },

    async complete(activityId: string) {
      if (state.status !== "ready" || state.completingId) return;
      const entry = state.list.activities.find(
        (item) => item.activity.id === activityId,
      );
      if (!entry || entry.status !== "available") return;
      set({ ...state, completingId: activityId, actionError: null });

      try {
        const result = await api.completeActivity(activityId, newKey());
        // Refetch so statuses, caps and quest progress are the server's view.
        const { list, quests } = await fetchAll();
        set({
          status: "ready",
          list,
          quests,
          completingId: null,
          actionError: null,
          notice: {
            activityTitle: entry.activity.title,
            rewards: result.event.rewards,
            pointsAwarded: result.event.pointsAwarded,
            questTitles: result.unlockedQuests.map((quest) => quest.title),
            deduplicated: result.deduplicated,
          },
        });
      } catch (error) {
        if (state.status !== "ready") return;
        const message =
          error instanceof ApiRequestError
            ? error.message
            : "That didn't go through. Please try again.";
        set({ ...state, completingId: null, actionError: message });
        // The cap or availability may have changed; show the server's view.
        try {
          const { list, quests } = await fetchAll();
          if (state.status === "ready") set({ ...state, list, quests });
        } catch {
          /* keep the current view */
        }
      }
    },

    dismissNotice() {
      if (state.status === "ready")
        set({ ...state, notice: null, actionError: null });
    },
  };
}

export type ActivitiesStore = ReturnType<typeof createActivitiesStore>;
