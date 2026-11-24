import { createServer, type Server } from "node:http";
import {
  ApiRouteError,
  requestIdFor,
  sendError,
  sendSuccess,
} from "./http/router.js";
import {
  InMemorySessionResolver,
  type PlayerSessionResolver,
} from "./middleware/auth.js";
import { handleMarketRoutes } from "./modules/market/routes.js";
import { MarketService } from "./modules/market/service.js";
import { handlePurchaseRoutes } from "./modules/purchases/routes.js";
import { PurchaseService } from "./modules/purchases/service.js";
import { handleWalletRoutes } from "./modules/wallet/routes.js";
import { WalletService } from "./modules/wallet/service.js";

export interface ApiServerDeps {
  auth?: PlayerSessionResolver | undefined;
  wallet?: WalletService | undefined;
  market?: MarketService | undefined;
  purchases?: PurchaseService | undefined;
  now?: (() => Date) | undefined;
}

export function createApiServer(deps: ApiServerDeps = {}): Server {
  const auth = deps.auth ?? new InMemorySessionResolver();
  const wallet = deps.wallet ?? new WalletService();
  const market = deps.market ?? new MarketService(wallet);
  const purchases = deps.purchases ?? new PurchaseService(market);

  return createServer((request, response) => {
    void (async () => {
      const requestId = requestIdFor(request);
      response.setHeader("x-request-id", requestId);

      try {
        const url = new URL(
          request.url ?? "/",
          `http://${request.headers.host ?? "localhost"}`,
        );

        if (request.method === "GET" && url.pathname === "/health") {
          sendSuccess(response, requestId, { status: "ok" });
          return;
        }

        const ctx = { request, response, requestId, url };

        if (
          await handleWalletRoutes(ctx, {
            wallet,
            auth,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handleMarketRoutes(ctx, {
            market,
            auth,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handlePurchaseRoutes(ctx, {
            purchases,
            auth,
          })
        ) {
          return;
        }

        throw new ApiRouteError(404, "NOT_FOUND", "Route not found");
      } catch (error) {
        if (error instanceof ApiRouteError) {
          sendError(response, requestId, error);
          return;
        }
        sendError(
          response,
          requestId,
          new ApiRouteError(
            500,
            "INTERNAL_ERROR",
            "An unexpected server error occurred",
          ),
        );
      }
    })();
  });
}
