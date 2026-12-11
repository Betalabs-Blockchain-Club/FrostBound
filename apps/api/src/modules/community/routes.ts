import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { CommunityService } from "./service.js";

const MODERATOR_ROLES = ["admin", "moderator"] as const;

export async function handleCommunityRoutes(
  ctx: RouteContext,
  deps: {
    community: CommunityService;
    auth: PlayerSessionResolver;
    now?: (() => Date) | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  if (method === "GET" && url.pathname === "/v1/community/feed") {
    const player = await requireEligiblePlayer(request, deps.auth);
    sendSuccess(response, requestId, {
      items: deps.community.getFeed(player.playerId),
    });
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/community/reports") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const report = deps.community.reportWish(
      player.playerId,
      await readJsonBody(request),
      deps.now?.() ?? new Date(),
    );
    sendSuccess(response, requestId, report, 201);
    return true;
  }

  const supportMatch = /^\/v1\/community\/wishes\/([^/]+)\/support$/.exec(
    url.pathname,
  );
  if (supportMatch && (method === "POST" || method === "DELETE")) {
    const player = await requireEligiblePlayer(request, deps.auth);
    let supported = method === "POST";
    if (method === "POST") {
      const body = await readJsonBody(request);
      if (
        !body ||
        typeof body !== "object" ||
        Array.isArray(body) ||
        Object.keys(body).some((key) => key !== "supported") ||
        typeof (body as Record<string, unknown>).supported !== "boolean"
      ) {
        throw new ApiRouteError(
          400,
          "VALIDATION_ERROR",
          "supported boolean is required",
        );
      }
      supported = (body as { supported: boolean }).supported;
    }
    const item = deps.community.supportWish(
      player.playerId,
      decodeURIComponent(supportMatch[1]!),
      supported,
      deps.now?.() ?? new Date(),
    );
    sendSuccess(response, requestId, item);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/admin/moderation/reports") {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(player, MODERATOR_ROLES);
    sendSuccess(response, requestId, {
      items: deps.community.listModerationQueue(),
    });
    return true;
  }

  const moderationMatch = /^\/v1\/admin\/moderation\/reports\/([^/]+)$/.exec(
    url.pathname,
  );
  if (moderationMatch && method === "POST") {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(player, MODERATOR_ROLES);
    const result = await deps.community.moderate(
      player.playerId,
      decodeURIComponent(moderationMatch[1]!),
      await readJsonBody(request),
      deps.now?.() ?? new Date(),
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  return false;
}
