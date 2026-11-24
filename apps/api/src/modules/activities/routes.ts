import {
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { ActivityService } from "./service.js";

export interface ActivityRouterDeps {
  activities: ActivityService;
  auth: PlayerSessionResolver;
  now?: (() => Date) | undefined;
}

export async function handleActivityRoutes(
  ctx: RouteContext,
  deps: ActivityRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now ? deps.now() : new Date();

  if (method === "GET" && url.pathname === "/v1/activities") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = deps.activities.listActivities(player.playerId, now);
    sendSuccess(response, requestId, data);
    return true;
  }

  const completeMatch = /^\/v1\/activities\/([a-z0-9_]+)\/complete$/.exec(
    url.pathname,
  );
  if (method === "POST" && completeMatch) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const activityId = completeMatch[1]!;
    const data = await deps.activities.completeActivity(
      player.playerId,
      activityId,
      body,
      now,
    );
    sendSuccess(response, requestId, data, data.deduplicated ? 200 : 201);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/quests/today") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = deps.activities.getTodayQuests(player.playerId, now);
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/activities/ledger") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const limit = Number(url.searchParams.get("limit") ?? 50);
    const cursor = url.searchParams.get("cursor") ?? undefined;
    const data = deps.activities.ledger.getLedgerEntries(
      player.playerId,
      limit,
      cursor,
    );
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/inventory") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = {
      playerId: player.playerId,
      resources: deps.activities.ledger.getBalances(player.playerId),
      ownedItems: [],
      totalContributionPoints: deps.activities.getContributionPoints(
        player.playerId,
      ),
    };
    sendSuccess(response, requestId, data);
    return true;
  }

  return false;
}
