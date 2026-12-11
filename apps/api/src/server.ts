import { createServer, type Server } from "node:http";
import type { AuthSession } from "@frostbound/contracts";
import { authenticateRequest, type AuthService } from "./auth/session.js";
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
import { MockAmoyRpcClient } from "./modules/chain-indexer/rpc.js";
import { ChainIndexerService } from "./modules/chain-indexer/service.js";
import { handleDistributionRoutes } from "./modules/distribution/routes.js";
import { AllocationService } from "./modules/distribution/service.js";
import { MockProtectedSigner } from "./modules/distribution/signer.js";
import { handleMarketRoutes } from "./modules/market/routes.js";
import { MarketService } from "./modules/market/service.js";
import { handleObservatoryRoutes } from "./modules/observatory/routes.js";
import { ObservatoryService } from "./modules/observatory/service.js";
import { handleProgressionRoutes } from "./modules/progression/routes.js";
import { ProgressionService } from "./modules/progression/service.js";
import { handlePurchaseRoutes } from "./modules/purchases/routes.js";
import { PurchaseService } from "./modules/purchases/service.js";
import { handleWalletRoutes } from "./modules/wallet/routes.js";
import { WalletService } from "./modules/wallet/service.js";
import { handleVillageRoutes } from "./modules/village/routes.js";
import { VillageStateService } from "./modules/village/service.js";
import { HttpError } from "./http.js";
import type { PlayerRepository } from "./players/repository.js";
import {
  completeOnboarding,
  getMe,
  getPublicPlayer,
  updateProfile,
  type PlayerRouteDeps,
} from "./players/routes.js";

export interface ApiServerDeps {
  /**
   * Gameplay session resolver. In production pass
   * createFirebaseSessionResolver; defaults to the dev-only in-memory one.
   */
  auth?: PlayerSessionResolver | undefined;

  /** Authentication service for player onboarding/profile routes. */
  playerAuth?: AuthService | undefined;

  /** Player storage for onboarding and profile routes. */
  players?: PlayerRepository | undefined;

  /** Browser origin allowed to call the API cross-origin. */
  allowedOrigin?: string | undefined;

  activities?: ActivityService | undefined;
  progression?: ProgressionService | undefined;
  village?: VillageStateService | undefined;
  wallet?: WalletService | undefined;
  distribution?: AllocationService | undefined;
  market?: MarketService | undefined;
  purchases?: PurchaseService | undefined;
  indexer?: ChainIndexerService | undefined;
  observatory?: ObservatoryService | undefined;
  now?: (() => Date) | undefined;
}

function applyCors(
  request: import("node:http").IncomingMessage,
  response: import("node:http").ServerResponse,
  allowedOrigin: string | undefined,
): void {
  const origin = request.headers.origin;

  if (!allowedOrigin || origin !== allowedOrigin) return;

  response.setHeader("access-control-allow-origin", origin);
  response.setHeader("vary", "Origin");
  response.setHeader(
    "access-control-allow-headers",
    "authorization, content-type, x-request-id",
  );
  response.setHeader("access-control-allow-methods", "GET, POST, PATCH");
  response.setHeader("access-control-expose-headers", "x-request-id");
  response.setHeader("access-control-max-age", "600");
}

const PUBLIC_PLAYER_PATH = /^\/v1\/players\/([A-Za-z0-9_-]{1,64})\/public$/;

const PLAYER_ROUTES = new Set([
  "GET /v1/auth/session",
  "GET /v1/me",
  "POST /v1/onboarding/complete",
  "PATCH /v1/me/profile",
]);

/** True for the FB-07/FB-08 routes; everything else goes to gameplay. */
function isPlayerRoute(method: string, path: string): boolean {
  return (
    PLAYER_ROUTES.has(`${method} ${path}`) ||
    (method === "GET" && PUBLIC_PLAYER_PATH.test(path))
  );
}

function playerAuthNotConfigured(): ApiRouteError {
  return new ApiRouteError(
    503,
    "AUTH_NOT_CONFIGURED",
    "Sign-in is not available right now",
  );
}

function playerStorageNotConfigured(): ApiRouteError {
  return new ApiRouteError(
    503,
    "PLAYER_STORAGE_NOT_CONFIGURED",
    "Player storage is not available right now",
  );
}

function createPlayerDeps(deps: ApiServerDeps): PlayerRouteDeps {
  if (!deps.playerAuth) throw playerAuthNotConfigured();
  if (!deps.players) throw playerStorageNotConfigured();

  return {
    auth: deps.playerAuth,
    players: deps.players,
    ...(deps.now ? { now: deps.now } : {}),
  };
}

async function handlePlayerRoutes(
  request: import("node:http").IncomingMessage,
  deps: ApiServerDeps,
): Promise<unknown | null> {
  const method = request.method ?? "GET";
  const path = new URL(request.url ?? "/", "http://localhost").pathname;

  if (!isPlayerRoute(method, path)) return null;

  if (!deps.playerAuth) throw playerAuthNotConfigured();

  if (method === "GET" && path === "/v1/auth/session") {
    const result = await authenticateRequest(request, deps.playerAuth);

    if (!result.ok) {
      const { status, code, message } = result.failure;
      throw new ApiRouteError(status, code, message);
    }

    const data: AuthSession = {
      authenticated: true,
      eligibilityStatus: "eligible",
    };

    return data;
  }

  const playerDeps = createPlayerDeps(deps);

  if (method === "GET" && path === "/v1/me") {
    return getMe(request, playerDeps);
  }

  if (method === "POST" && path === "/v1/onboarding/complete") {
    return completeOnboarding(request, playerDeps);
  }

  if (method === "PATCH" && path === "/v1/me/profile") {
    return updateProfile(request, playerDeps);
  }

  const publicMatch = method === "GET" && PUBLIC_PLAYER_PATH.exec(path);

  if (publicMatch && publicMatch[1]) {
    return getPublicPlayer(request, publicMatch[1], playerDeps);
  }

  return null;
}

export function createApiServer(deps: ApiServerDeps = {}): Server {
  const auth = deps.auth ?? new InMemorySessionResolver();
  const activities = deps.activities ?? new ActivityService();
  const progression = deps.progression ?? new ProgressionService(activities);
  const village =
    deps.village ??
    new VillageStateService(progression, deps.now ?? (() => new Date()));
  const wallet = deps.wallet ?? new WalletService();
  const distribution =
    deps.distribution ??
    new AllocationService(wallet, new MockProtectedSigner());
  const market = deps.market ?? new MarketService(wallet);
  const purchases = deps.purchases ?? new PurchaseService(market);
  const indexer =
    deps.indexer ?? new ChainIndexerService(new MockAmoyRpcClient());
  const observatory = deps.observatory ?? new ObservatoryService(indexer);

  return createServer((request, response) => {
    void (async () => {
      const requestId = requestIdFor(request);
      response.setHeader("x-request-id", requestId);
      applyCors(request, response, deps.allowedOrigin);

      try {
        if (request.method === "OPTIONS") {
          response.writeHead(204);
          response.end();
          return;
        }

        if (request.url?.startsWith("/v1/")) {
          response.setHeader("cache-control", "no-store");
        }

        const url = new URL(
          request.url ?? "/",
          `http://${request.headers.host ?? "localhost"}`,
        );

        if (request.method === "GET" && url.pathname === "/health") {
          sendSuccess(response, requestId, { status: "ok" });
          return;
        }

        // Player authentication, onboarding and profile routes.
        const playerResult = await handlePlayerRoutes(request, deps);

        if (playerResult !== null) {
          sendSuccess(response, requestId, playerResult);
          return;
        }

        // Gameplay routes.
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

        if (await handleVillageRoutes(ctx, { village })) {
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
        if (response.headersSent) {
          response.end();
          return;
        }

        if (error instanceof ApiRouteError) {
          sendError(response, requestId, error);
          return;
        }

        // Player routes (FB-08) raise HttpError; same envelope, same codes.
        if (error instanceof HttpError) {
          sendError(
            response,
            requestId,
            new ApiRouteError(
              error.status,
              error.code,
              error.message,
              error.details,
            ),
          );
          return;
        }

        // Adapt unexpected errors to the gameplay router's error format.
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
