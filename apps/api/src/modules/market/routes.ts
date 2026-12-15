import { sendSuccess, type RouteContext } from "../../http/router.js";
import type { PlayerSessionResolver } from "../../middleware/auth.js";
import type { MarketService } from "./service.js";

export interface MarketRouterDeps {
  market: MarketService;
  auth: PlayerSessionResolver;
  now?: (() => Date) | undefined;
}

export async function handleMarketRoutes(
  ctx: RouteContext,
  deps: MarketRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";

  if (method === "GET" && url.pathname === "/v1/catalogue") {
    sendSuccess(response, requestId, deps.market.listCatalogue());
    return true;
  }

  return false;
}
