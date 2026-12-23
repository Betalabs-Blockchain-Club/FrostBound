import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { DailyQuestService } from "./service.js";

export async function handleDailyQuestRoutes(
  ctx: RouteContext,
  deps: {
    quests: DailyQuestService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const board = /^\/v1\/quests\/daily\/([a-z]+)$/.exec(url.pathname);
  const complete = /^\/v1\/quests\/daily\/([a-z]+\.[a-z-]+)\/complete$/.exec(
    url.pathname,
  );
  const now = deps.now ? deps.now() : new Date();

  if (method === "GET" && board) {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      await deps.quests.board(player.playerId, board[1]!, now),
    );
    return true;
  }
  if (method === "POST" && complete) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    sendSuccess(
      response,
      requestId,
      await deps.quests.complete(player.playerId, complete[1]!, body, now),
    );
    return true;
  }
  return false;
}
