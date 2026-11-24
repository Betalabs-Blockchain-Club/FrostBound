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
import { handleActivityRoutes } from "./modules/activities/routes.js";
import { ActivityService } from "./modules/activities/service.js";
import { handleDistributionRoutes } from "./modules/distribution/routes.js";
import { AllocationService } from "./modules/distribution/service.js";
import { MockProtectedSigner } from "./modules/distribution/signer.js";
import { handleProgressionRoutes } from "./modules/progression/routes.js";
import { ProgressionService } from "./modules/progression/service.js";
import { handleWalletRoutes } from "./modules/wallet/routes.js";
import { WalletService } from "./modules/wallet/service.js";

export interface ApiServerDeps {
  auth?: PlayerSessionResolver | undefined;
  activities?: ActivityService | undefined;
  progression?: ProgressionService | undefined;
  wallet?: WalletService | undefined;
  distribution?: AllocationService | undefined;
  now?: (() => Date) | undefined;
}

export function createApiServer(deps: ApiServerDeps = {}): Server {
  const auth = deps.auth ?? new InMemorySessionResolver();
  const activities = deps.activities ?? new ActivityService();
  const progression = deps.progression ?? new ProgressionService(activities);
  const wallet = deps.wallet ?? new WalletService();
  const distribution =
    deps.distribution ??
    new AllocationService(wallet, new MockProtectedSigner());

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
          await handleActivityRoutes(ctx, {
            activities,
            auth,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handleProgressionRoutes(ctx, {
            progression,
            auth,
            now: deps.now,
          })
        ) {
          return;
        }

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
          await handleDistributionRoutes(ctx, {
            distribution,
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
