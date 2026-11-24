import type { ChainTransaction } from "@frostbound/contracts";
import { sendSuccess, type RouteContext } from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { ChainIndexerService } from "../chain-indexer/service.js";
import type { ObservatoryService } from "./service.js";

export interface ObservatoryRouterDeps {
  observatory: ObservatoryService;
  indexer: ChainIndexerService;
  auth: PlayerSessionResolver;
}

function parsePurpose(
  raw: string | null,
): ChainTransaction["purpose"] | undefined {
  if (raw === "allocation" || raw === "purchase" || raw === "other") {
    return raw;
  }
  return undefined;
}

function parseStatus(
  raw: string | null,
): ChainTransaction["status"] | undefined {
  if (
    raw === "pending" ||
    raw === "confirmed" ||
    raw === "failed" ||
    raw === "reorged"
  ) {
    return raw;
  }
  return undefined;
}

export async function handleObservatoryRoutes(
  ctx: RouteContext,
  deps: ObservatoryRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  if (method === "GET" && url.pathname === "/v1/observatory/feed") {
    const data = deps.observatory.getPublicFeed({
      purpose: parsePurpose(url.searchParams.get("purpose")),
      status: parseStatus(url.searchParams.get("status")),
      limit: Number(url.searchParams.get("limit") ?? 25),
      cursor: url.searchParams.get("cursor") ?? undefined,
    });
    sendSuccess(response, requestId, data);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/observatory/me") {
    const player = await requireEligiblePlayer(request, deps.auth);
    const data = deps.observatory.getPersonalTransactions(player.playerId, {
      purpose: parsePurpose(url.searchParams.get("purpose")),
      status: parseStatus(url.searchParams.get("status")),
      query: url.searchParams.get("q") ?? undefined,
      limit: Number(url.searchParams.get("limit") ?? 25),
      cursor: url.searchParams.get("cursor") ?? undefined,
    });
    sendSuccess(response, requestId, data);
    return true;
  }

  const txMatch = /^\/v1\/observatory\/transactions\/(0x[0-9a-fA-F]{64})$/.exec(
    url.pathname,
  );
  if (method === "GET" && txMatch) {
    const player = await deps.auth.resolve(request);
    const detail = deps.observatory.getTransactionDetail(
      txMatch[1]!,
      player?.playerId,
    );
    sendSuccess(response, requestId, detail);
    return true;
  }

  if (method === "GET" && url.pathname === "/v1/observatory/health") {
    sendSuccess(response, requestId, deps.indexer.getHealth());
    return true;
  }

  return false;
}
