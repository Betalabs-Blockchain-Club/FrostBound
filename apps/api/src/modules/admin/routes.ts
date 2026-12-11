import { sendSuccess, type RouteContext } from "../../http/router.js";
import {
  requireEligiblePlayer,
  requireStaffRole,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { AdminAuditService } from "./audit.js";
import type { AllocationService } from "../distribution/service.js";
import type { PurchaseService } from "../purchases/service.js";

const STAFF_ROLES = ["admin", "moderator"] as const;

export async function handleAdminRoutes(
  ctx: RouteContext,
  deps: {
    auth: PlayerSessionResolver;
    audit: AdminAuditService;
    distribution?: AllocationService | undefined;
    purchases?: PurchaseService | undefined;
  },
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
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
    const distributionEvents =
      deps.distribution?.store.listAudits().map((event) => ({
        id: event.id,
        actorId: event.actorId,
        action: `distribution_${event.action}`,
        target: event.target,
        reason: event.reason,
        timestamp: event.timestamp,
      })) ?? [];
    const purchaseEvents =
      deps.purchases?.listAuditEvents().map((event) => ({
        id: event.id,
        actorId: event.actorId,
        action: `purchase_${event.action}`,
        target: event.purchaseId,
        reason: event.reason,
        timestamp: event.timestamp,
      })) ?? [];
    const items = [
      ...deps.audit.list(),
      ...distributionEvents,
      ...purchaseEvents,
    ].sort((left, right) => right.timestamp.localeCompare(left.timestamp));
    sendSuccess(response, requestId, { items });
  }
  return true;
}
