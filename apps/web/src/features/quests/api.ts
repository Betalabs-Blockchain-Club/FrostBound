import type {
  DailyQuestBoard,
  QuestCompletionResult,
  QuestLocality,
} from "@frostbound/contracts";
import { requestApi } from "../../lib/api.js";

export interface QuestApi {
  board(locality: QuestLocality): Promise<DailyQuestBoard>;
  /** Sends only the answer; the server decides whether it counts. */
  complete(questId: string, answer: unknown): Promise<QuestCompletionResult>;
}

export function createQuestApi(options: {
  getToken: () => Promise<string>;
}): QuestApi {
  const call = async <T>(path: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${await options.getToken()}`);
    return (await requestApi<T>(path, { ...init, headers })).data;
  };
  return {
    // The board sits over the 3D view, so an unreadable answer is an error
    // here rather than a crash there.
    board: async (locality) => {
      const board = await call<DailyQuestBoard>(`/v1/quests/daily/${locality}`);
      if (!Array.isArray(board?.quests))
        throw new Error("Today's quests could not be read.");
      return board;
    },
    complete: (questId, answer) =>
      call(`/v1/quests/daily/${questId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer }),
      }),
  };
}
