import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { DiaryService } from "./service.js";

export async function handleDiaryRoutes(
  ctx: RouteContext,
  deps: {
    diary: DiaryService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  if (url.pathname === "/v1/diary/entries" && method === "GET") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(response, requestId, {
      items: deps.diary.listEntries(player.playerId),
    });
    return true;
  }
  if (url.pathname === "/v1/diary/entries" && method === "POST") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = await deps.diary.createEntry(
      player.playerId,
      await readJsonBody(request),
      deps.now?.() ?? new Date(),
    );
    sendSuccess(response, requestId, data, 201);
    return true;
  }

  const entryMatch = /^\/v1\/diary\/entries\/([^/]+)$/.exec(url.pathname);
  if (entryMatch && (method === "PATCH" || method === "DELETE")) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const entryId = decodeURIComponent(entryMatch[1]!);
    if (method === "DELETE") {
      await deps.diary.deleteEntry(player.playerId, entryId);
      sendSuccess(response, requestId, { deleted: true });
    } else {
      const data = await deps.diary.updateEntry(
        player.playerId,
        entryId,
        await readJsonBody(request),
        deps.now?.() ?? new Date(),
      );
      sendSuccess(response, requestId, data);
    }
    return true;
  }
  return false;
}
