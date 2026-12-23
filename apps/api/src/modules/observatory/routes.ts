import type { CommunityTransactionStatus } from "@frostbound/contracts";
import { sendSuccess, type RouteContext } from "../../http/router.js";
import type { ObservatoryService } from "./service.js";

export interface ObservatoryRouterDeps {
  observatory: ObservatoryService;
}

function parseStatus(
  raw: string | null,
): CommunityTransactionStatus | undefined {
  return raw === "pending" || raw === "confirmed" || raw === "failed"
    ? raw
    : undefined;
}

/**
 * The Observatory is public by design: it lists FrostBound's own purchase
 * receipts on Polygon Amoy and nothing about who made them, so it needs no
 * sign-in and exposes no controls.
 */
export async function handleObservatoryRoutes(
  ctx: RouteContext,
  deps: ObservatoryRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  if (request.method !== "GET") return false;

  if (url.pathname === "/v1/observatory/feed") {
    const limit = Number(url.searchParams.get("limit") ?? 20);
    sendSuccess(
      response,
      requestId,
      await deps.observatory.getCommunityFeed({
        status: parseStatus(url.searchParams.get("status")),
        limit: Number.isFinite(limit) ? limit : 20,
        cursor: url.searchParams.get("cursor") ?? undefined,
      }),
    );
    return true;
  }

  const tx = /^\/v1\/observatory\/transactions\/(0x[0-9a-fA-F]{64})$/.exec(
    url.pathname,
  );
  if (tx) {
    sendSuccess(
      response,
      requestId,
      await deps.observatory.getTransaction(tx[1]!),
    );
    return true;
  }
  return false;
}
