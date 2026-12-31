import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { ProgressionService } from "./service.js";

export interface ProgressionRouterDeps {
  progression: ProgressionService;
  auth: PlayerSessionResolver;
  now?: (() => Date) | undefined;
}

export async function handleProgressionRoutes(
  ctx: RouteContext,
  deps: ProgressionRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now ? deps.now() : new Date();

  if (method === "GET" && url.pathname === "/v1/tree/state") {
    sendSuccess(response, requestId, await deps.progression.getTreeState());
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/tree/donors") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      await deps.progression.getTreeDonors(player.playerId),
    );
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/community/level") {
    sendSuccess(response, requestId, await deps.progression.getTreeState());
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/me/level") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(
      response,
      requestId,
      await deps.progression.getPlayerLevel(player.playerId),
    );
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/tree/contributions") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const data = await deps.progression.contributeToTree(
      player.playerId,
      body,
      now,
    );
    sendSuccess(response, requestId, data, data.deduplicated ? 200 : 201);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/leaderboards") {
    const limit = Number(url.searchParams.get("limit") ?? 25);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const data = await deps.progression.getLeaderboard(
      Number.isFinite(limit) ? limit : 25,
      now,
      Number.isFinite(offset) ? Math.trunc(offset) : 0,
    );
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/achievements/me") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const achievements = await deps.progression.evaluateAchievements(
      player.playerId,
      now,
    );
    sendSuccess(response, requestId, { achievements });
    return true;
  }

  return false;
}
