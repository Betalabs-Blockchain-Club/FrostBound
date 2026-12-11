import {
  ApiRouteError,
  readJsonBody,
  sendSuccess,
  type RouteContext,
} from "../../http/router.js";
import {
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "../../middleware/auth.js";
import type { MarketService } from "./service.js";

export interface MarketRouterDeps {
  market: MarketService;
  auth: PlayerSessionResolver;
  purchasesEnabled?: boolean | undefined;
  now?: (() => Date) | undefined;
}

export async function handleMarketRoutes(
  ctx: RouteContext,
  deps: MarketRouterDeps,
): Promise<boolean> {
  const { request, response, requestId, url } = ctx;
  const method = request.method ?? "GET";
  const now = deps.now ? deps.now() : new Date();

  if (method === "GET" && url.pathname === "/v1/catalogue") {
    const catalogue = deps.market.listCatalogue();
    sendSuccess(response, requestId, {
      ...catalogue,
      purchaseEnabled: deps.purchasesEnabled ?? false,
      items: catalogue.items.map((item) => ({
        ...item,
        enabled: item.enabled && (deps.purchasesEnabled ?? false),
      })),
    });
    return true;
  }

  if (method === "POST" && url.pathname === "/v1/purchase-quotes") {
    if (!deps.purchasesEnabled) {
      throw new ApiRouteError(
        503,
        "PURCHASES_DISABLED",
        "Purchases are not enabled for this event",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    const body = await readJsonBody(request);
    const quote = await deps.market.createQuote(player.playerId, body, now);
    sendSuccess(response, requestId, quote, 201);
    return true;
  }

  const quoteMatch = /^\/v1\/purchase-quotes\/([^/]+)$/.exec(url.pathname);
  if (method === "GET" && quoteMatch) {
    if (!deps.purchasesEnabled) {
      throw new ApiRouteError(
        503,
        "PURCHASES_DISABLED",
        "Purchases are not enabled for this event",
      );
    }
    const player = await requireEligiblePlayer(request, deps.auth);
    const quote = await deps.market.getQuoteForPlayer(
      player.playerId,
      quoteMatch[1]!,
      now,
    );
    sendSuccess(response, requestId, quote);
    return true;
  }

  return false;
}
