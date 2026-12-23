import { ApiRouteError } from "../../http/router.js";
import { readJsonBody } from "../../http/router.js";
import type { CottageService } from "../cottage/service.js";
import { sendSuccess, type RouteContext } from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { AdminAuditService } from "./audit.js";

const STAFF_ROLES = ["admin", "moderator"] as const;

export async function handleAdminRoutes(
  ctx: RouteContext,
  deps: {
    auth: PlayerSessionResolver;
    audit: AdminAuditService;
    cottage: CottageService;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  if (request.method === "GET" && url.pathname === "/v1/admin/purchases") {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, ["admin"]);
    const playerId = url.searchParams.get("playerId") ?? "";
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(playerId))
      throw new ApiRouteError(400, "VALIDATION_ERROR", "playerId is required");
    sendSuccess(response, requestId, {
      purchases: await deps.cottage.listPurchases(playerId),
    });
    return true;
  }
  // Refunds are the only thing that can take a level down; all are recorded.
  if (request.method === "POST" && url.pathname === "/v1/admin/refunds") {
    const staff = await requireEligiblePlayer(request, deps.auth);
    requireStaffRole(staff, ["admin"]);
    const body = (await readJsonBody(request)) as Record<string, unknown>;
    const { playerId, sourcePurchaseId, reason } = body ?? {};
    if (
      typeof playerId !== "string" ||
      typeof sourcePurchaseId !== "string" ||
      typeof reason !== "string" ||
      reason.trim().length < 3 ||
      reason.trim().length > 500 ||
      playerId.length > 128 ||
      sourcePurchaseId.length > 128
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "playerId, sourcePurchaseId and a reason are required",
      );
    sendSuccess(
      response,
      requestId,
      await deps.cottage.refundPurchase({
        playerId,
        sourcePurchaseId,
        reason: reason.trim(),
        actorId: staff.playerId,
      }),
    );
    return true;
  }
  if (
    request.method !== "GET" ||
    (url.pathname !== "/v1/admin/context" && url.pathname !== "/v1/admin/audit")
  ) {
    return false;
  }

  const player = await requireEligiblePlayer(request, deps.auth);
  requireStaffRole(player, STAFF_ROLES);

  if (url.pathname === "/v1/admin/context") {
    sendSuccess(response, requestId, {
      roles: player.roles,
      modules: ["moderation", "audit"],
    });
  } else {
    const items = [...deps.audit.list()].sort((left, right) =>
      right.timestamp.localeCompare(left.timestamp),
    );
    sendSuccess(response, requestId, { items });
  }
  return true;
}
