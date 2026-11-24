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
import { MockAmoyRpcClient } from "./modules/chain-indexer/rpc.js";
import { ChainIndexerService } from "./modules/chain-indexer/service.js";
import { handleObservatoryRoutes } from "./modules/observatory/routes.js";
import { ObservatoryService } from "./modules/observatory/service.js";

export interface ApiServerDeps {
  auth?: PlayerSessionResolver | undefined;
  indexer?: ChainIndexerService | undefined;
  observatory?: ObservatoryService | undefined;
}

export function createApiServer(deps: ApiServerDeps = {}): Server {
  const auth = deps.auth ?? new InMemorySessionResolver();
  const indexer =
    deps.indexer ?? new ChainIndexerService(new MockAmoyRpcClient());
  const observatory = deps.observatory ?? new ObservatoryService(indexer);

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
          await handleObservatoryRoutes(ctx, {
            observatory,
            indexer,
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
