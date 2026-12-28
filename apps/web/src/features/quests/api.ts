import type {
  DailyQuestBoard,
  QuestCompletionResult,
  QuestLocality,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";
import { requestHumanToken } from "../../lib/humanCheck.js";
import { signalHeaders } from "../../lib/humanSignals.js";
import { createPlayTickets } from "../../lib/playTickets.js";

export interface QuestApi {
  board(locality: QuestLocality): Promise<DailyQuestBoard>;
  /** Sends only the answer; the server decides whether it counts. */
  complete(questId: string, answer: unknown): Promise<QuestCompletionResult>;
  /** Tells the server a quest was opened, so its reward can be claimed. */
  openCard?(questId: string): Promise<void>;
  /** Reports a hidden control being touched. */
  tripwire?(): Promise<void>;
}

export function createQuestApi(options: {
  getToken: () => Promise<string>;
}): QuestApi {
  const call = async <T>(path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${await options.getToken()}`);
    return (await requestApi<T>(path, { ...init, headers })).data;
  };
  const tickets = createPlayTickets(
    (kind, id, headers) =>
      call("/v1/play/start", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        body: JSON.stringify({ kind, id }),
      }),
    { signals: signalHeaders, humanToken: requestHumanToken },
  );
  return {
    openCard: (questId) => tickets.open("daily_quest", questId),
    tripwire: async () => {
      await call("/v1/play/tripwire", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
    },
    // The board sits over the 3D view, so an unreadable answer is an error
    // here rather than a crash there.
    board: async (locality) => {
      const board = await call<DailyQuestBoard>(`/v1/quests/daily/${locality}`);
      if (!Array.isArray(board?.quests))
        throw new Error("Today's quests could not be read.");
      return board;
    },
    complete: (questId, answer) =>
      tickets.claim("daily_quest", questId, (ticket) =>
        call(`/v1/quests/daily/${questId}/complete`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...ticket },
          body: JSON.stringify({ answer }),
        }),
      ),
  };
}
