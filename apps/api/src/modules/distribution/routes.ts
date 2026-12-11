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
import type { AllocationService } from "./service.js";

export interface DistributionRouterDeps {
  distribution: AllocationService;
  auth: PlayerSessionResolver;
  distributionEnabled?: boolean | undefined;
}

function requireAdmin(player: AuthenticatedPlayer): void {
  if (!player.roles.includes("admin")) {
    throw new ApiRouteError(
      403,
      "ADMIN_REQUIRED",
      "Administrator role is required for this operation",
    );
  }
}

export async function handleDistributionRoutes(
  ctx: RouteContext,
  deps: DistributionRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  if (method === "GET" && url.pathname === "/v1/wallet/claim") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const status = deps.distribution.getClaimStatus(player.playerId);
    sendSuccess(response, requestId, status);
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/wallet/claim") {
    if (!deps.distributionEnabled) {
      throw new ApiRouteError(
        503,
        "DISTRIBUTION_DISABLED",
        "POL distribution is not enabled for this event",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    const alreadyHad = Boolean(
      deps.distribution.store.getClaimByPlayer(player.playerId),
    );
    const claim = await deps.distribution.requestClaim(player.playerId);
    sendSuccess(response, requestId, { claim }, alreadyHad ? 200 : 201);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/admin/distributions") {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireAdmin(player);
    sendSuccess(response, requestId, {
      paused: deps.distribution.store.isPaused(),
      policy: deps.distribution.policy,
      claims: deps.distribution.store.listClaims(),
      auditLogs: deps.distribution.store.listAudits(),
    });
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/admin/distributions/pause") {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireAdmin(player);
    const body = (await readJsonBody(request)) as {
      paused?: unknown;
      reason?: unknown;
    };
    if (typeof body.paused !== "boolean") {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "paused boolean is required",
      );
    }
    if (typeof body.reason !== "string" || body.reason.trim().length < 3) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "reason string (min 3 chars) is required for audited admin actions",
      );
    }
    const result = deps.distribution.setPaused(
      player.playerId,
      body.paused,
      body.reason.trim(),
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  const reconcileMatch =
    /^\/v1\/admin\/distributions\/([^/]+)\/reconcile$/.exec(url.pathname);
  if (method === "POST" && reconcileMatch) {
    const player = await requireEligiblePlayer(request, deps.auth);
    requireAdmin(player);
    const body = (await readJsonBody(request)) as { reason?: unknown };
    if (typeof body.reason !== "string" || body.reason.trim().length < 3) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "reason string (min 3 chars) is required for audited admin actions",
      );
    }
    const operationId = reconcileMatch[1]!;
    const result = await deps.distribution.reconcileClaim(
      player.playerId,
      operationId,
      body.reason.trim(),
    );
    sendSuccess(response, requestId, result);
    return true;
  }

  return false;
}
