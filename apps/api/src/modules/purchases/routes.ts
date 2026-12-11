import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type AuthenticatedPlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { PurchaseService } from "./service.js";

export interface PurchaseRouterDeps {
  purchases: PurchaseService;
  auth: PlayerSessionResolver;
  purchasesEnabled?: boolean | undefined;
}

function requireAdmin(player: AuthenticatedPlayer): void {
  if (!player.roles.includes("admin")) {
    throw new ApiRouteError(
      403,
      "ADMIN_REQUIRED",
      "Administrator role is required",
    );
  }
}

export async function handlePurchaseRoutes(
  ctx: RouteContext,
  deps: PurchaseRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  if (method === "POST" && url.pathname === "/v1/purchases/submit-hash") {
    if (!deps.purchasesEnabled) {
      throw new ApiRouteError(
        503,
        "PURCHASES_DISABLED",
        "Purchases are not enabled for this event",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const purchase = await deps.purchases.submitHashHint(player.playerId, body);
    sendSuccess(response, requestId, purchase);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/purchases") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const items = deps.purchases.listPurchasesForPlayer(player.playerId);
    sendSuccess(response, requestId, { items, nextCursor: null });
    return true;
  }

  const purchaseMatch = /^\/v1\/purchases\/([^/]+)$/.exec(url.pathname);
  if (method === "GET" && purchaseMatch) {
    const player = await requireEligiblePlayer(request, deps.auth);
    const purchase = deps.purchases.getPurchaseForPlayer(
      player.playerId,
      purchaseMatch[1]!,
    );
    sendSuccess(response, requestId, purchase);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/admin/purchases/unmatched") {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireAdmin(player);
    sendSuccess(response, requestId, {
      items: deps.purchases.listUnmatched(),
      nextCursor: null,
    });
    return true;
  }

  const adminReconcileMatch =
    /^\/v1\/admin\/purchases\/([^/]+)\/reconcile$/.exec(url.pathname);
  if (method === "POST" && adminReconcileMatch) {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireAdmin(player);
    const body = (await readJsonBody(request)) as {
      status?: unknown;
      reason?: unknown;
    };
    if (body.status !== "MANUAL_REVIEW" && body.status !== "FAILED") {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "status must be MANUAL_REVIEW or FAILED",
      );
    }
    if (typeof body.reason !== "string" || body.reason.trim().length < 3) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "reason (min 3 chars) is required",
      );
    }
    const result = await deps.purchases.adminReconcile(
      player.playerId,
      adminReconcileMatch[1]!,
      body.status,
      body.reason.trim(),
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  return false;
}
