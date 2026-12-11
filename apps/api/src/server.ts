import { createServer, type Server } from "node:http";
import type { AuthSession } from "@frostbound/contracts";
import type { OptionalFeatureFlags } from "@frostbound/contracts";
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
import { ResourceLedgerService } from "./modules/activities/ledger.js";
import { AdminAuditService } from "./modules/admin/audit.js";
import { handleAdminRoutes } from "./modules/admin/routes.js";
import { handleCommunityRoutes } from "./modules/community/routes.js";
import { CommunityService } from "./modules/community/service.js";
import { normalizeOptionalFeatures } from "./config/features.js";
import { handleFeatureRoutes } from "./modules/features/routes.js";
import { handleKitchenRoutes } from "./modules/kitchen/routes.js";
import { KitchenService } from "./modules/kitchen/service.js";
import { handleCottageRoutes } from "./modules/cottage/routes.js";
import { CottageService } from "./modules/cottage/service.js";
import { handleDiaryRoutes } from "./modules/diary/routes.js";
import { DiaryService } from "./modules/diary/service.js";
import { handleInventoryRoutes } from "./modules/inventory/routes.js";
import { InventoryService } from "./modules/inventory/service.js";
import { MockAmoyRpcClient } from "./modules/chain-indexer/rpc.js";
import { ChainIndexerService } from "./modules/chain-indexer/service.js";
import { handleDistributionRoutes } from "./modules/distribution/routes.js";
import { AllocationService } from "./modules/distribution/service.js";
import { MockProtectedSigner } from "./modules/distribution/signer.js";
import { handleMarketRoutes } from "./modules/market/routes.js";
import { MarketService } from "./modules/market/service.js";
import { handleObservatoryRoutes } from "./modules/observatory/routes.js";
import { ObservatoryService } from "./modules/observatory/service.js";
import { handlePostOfficeRoutes } from "./modules/post-office/routes.js";
import { PostOfficeService } from "./modules/post-office/service.js";
import { handleProgressionRoutes } from "./modules/progression/routes.js";
import { ProgressionService } from "./modules/progression/service.js";
import { handlePurchaseRoutes } from "./modules/purchases/routes.js";
import {
  InMemoryInventoryGrantSink,
  PostgresInventoryGrantSink,
  PurchaseService,
  type InventoryGrantSink,
} from "./modules/purchases/service.js";
import { handleVillageRoutes } from "./modules/village/routes.js";
import { VillageStateService } from "./modules/village/service.js";
import { handleWishesRoutes } from "./modules/wishes/routes.js";
import { WishesService } from "./modules/wishes/service.js";
import { handleVisitorRoutes } from "./modules/visitors/routes.js";
import { handleWalletRoutes } from "./modules/wallet/routes.js";
import { WalletService } from "./modules/wallet/service.js";
import type { EmbeddedWalletAuthService } from "./modules/wallet/embeddedAuth.js";
import { HttpError } from "./http.js";
import type { PlayerRepository } from "./players/repository.js";
import type { Pool } from "pg";
import {
  completeOnboarding,
  getMe,
  getPublicPlayer,
  updateProfile,
  type PlayerRouteDeps,
} from "./players/routes.js";

export interface ApiServerDeps {
  /** PostgreSQL connection pool used by production persistence adapters. */
  databasePool?: Pool | undefined;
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
  wallet?: WalletService | undefined;
  embeddedWalletAuth?: EmbeddedWalletAuthService | undefined;
  paymentRouterAddress?: string | undefined;
  distribution?: AllocationService | undefined;
  market?: MarketService | undefined;
  purchases?: PurchaseService | undefined;
  indexer?: ChainIndexerService | undefined;
  observatory?: ObservatoryService | undefined;
  inventory?: InventoryGrantSink | undefined;
  inventoryService?: InventoryService | undefined;
  cottage?: CottageService | undefined;
  diary?: DiaryService | undefined;
  wishes?: WishesService | undefined;
  community?: CommunityService | undefined;
  adminAudit?: AdminAuditService | undefined;
  postOffice?: PostOfficeService | undefined;
  kitchen?: KitchenService | undefined;
  optionalFeatures?: Partial<OptionalFeatureFlags> | undefined;
  villageState?: VillageStateService | undefined;
  now?: (() => Date) | undefined;
}

export type FrostBoundApiServer = Server & { ready: Promise<void> };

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
  response.setHeader(
    "access-control-allow-methods",
    "GET, POST, PATCH, PUT, DELETE",
  );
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

export function createApiServer(deps: ApiServerDeps = {}): FrostBoundApiServer {
  const auth = deps.auth ?? new InMemorySessionResolver();
  const ledger = new ResourceLedgerService(deps.databasePool);
  const activities =
    deps.activities ??
    new ActivityService(undefined, ledger, deps.databasePool);
  const villageState = deps.villageState ?? new VillageStateService(deps.now);
  const progression =
    deps.progression ??
    new ProgressionService(
      activities,
      undefined,
      (state, now) => {
        villageState.syncTreeState(state, now);
      },
      deps.databasePool,
    );
  const wallet = deps.wallet ?? new WalletService({ pool: deps.databasePool });
  const distribution =
    deps.distribution ??
    new AllocationService(wallet, new MockProtectedSigner());
  const market =
    deps.market ?? new MarketService(wallet, { pool: deps.databasePool });
  const inventoryGrants =
    deps.inventory ??
    deps.purchases?.inventory ??
    (deps.databasePool
      ? new PostgresInventoryGrantSink(deps.databasePool)
      : new InMemoryInventoryGrantSink());
  const inventory =
    deps.inventoryService ?? new InventoryService(inventoryGrants, market);
  const cottage =
    deps.cottage ??
    new CottageService(
      inventory,
      deps.databasePool,
      activities.ledger,
      inventoryGrants,
    );
  const diary = deps.diary ?? new DiaryService(deps.databasePool);
  const wishes = deps.wishes ?? new WishesService(deps.databasePool);
  const adminAudit =
    deps.adminAudit ??
    deps.community?.audit ??
    deps.postOffice?.audit ??
    new AdminAuditService();
  const community = deps.community ?? new CommunityService(wishes, adminAudit);
  const postOffice =
    deps.postOffice ??
    new PostOfficeService(
      activities.ledger,
      async (playerId) => {
        const record = await deps.players?.findById(playerId);
        return Boolean(
          record &&
          record.accountStatus === "active" &&
          record.onboardingCompletedAt,
        );
      },
      adminAudit,
    );
  const kitchen = deps.kitchen ?? new KitchenService(activities.ledger);
  const purchases =
    deps.purchases ??
    new PurchaseService(
      market,
      inventoryGrants,
      undefined,
      undefined,
      deps.databasePool,
    );
  const indexer =
    deps.indexer ?? new ChainIndexerService(new MockAmoyRpcClient());
  if (!deps.indexer && process.env.NODE_ENV !== "production") {
    indexer.seedFixtures();
  }
  const configuredFeatures = normalizeOptionalFeatures(deps.optionalFeatures);
  const optionalFeatures = {
    ...configuredFeatures,
    chainIndexer:
      configuredFeatures.chainIndexer && indexer.getHealth().enabled,
  };
  const observatory = deps.observatory ?? new ObservatoryService(indexer);

  const server = createServer((request, response) => {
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

        if (handleFeatureRoutes(ctx, optionalFeatures)) {
          return;
        }

        if (await handleVillageRoutes(ctx, villageState)) {
          return;
        }

        if (
          await handleInventoryRoutes(ctx, {
            inventory,
            activities,
            auth,
          })
        ) {
          return;
        }

        if (await handleCottageRoutes(ctx, { cottage, auth, now: deps.now })) {
          return;
        }

        if (await handleDiaryRoutes(ctx, { diary, auth, now: deps.now })) {
          return;
        }

        if (await handleWishesRoutes(ctx, { wishes, auth, now: deps.now })) {
          return;
        }

        if (
          await handleCommunityRoutes(ctx, {
            community,
            auth,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handlePostOfficeRoutes(ctx, {
            service: postOffice,
            auth,
            features: optionalFeatures,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handleKitchenRoutes(ctx, {
            kitchen,
            auth,
            features: optionalFeatures,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handleVisitorRoutes(ctx, {
            auth,
            players: deps.players,
            cottage,
            features: optionalFeatures,
          })
        ) {
          return;
        }

        if (
          await handleAdminRoutes(ctx, {
            auth,
            audit: adminAudit,
            distribution,
            purchases,
          })
        ) {
          return;
        }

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
            embeddedAuth: deps.embeddedWalletAuth,
            market,
            paymentRouterAddress:
              deps.paymentRouterAddress ??
              process.env.FROSTBOUND_PAYMENT_ROUTER_ADDRESS,
            purchasesEnabled: optionalFeatures.purchases,
            sponsoredGasEnabled: optionalFeatures.sponsoredGas,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handleDistributionRoutes(ctx, {
            distribution,
            auth,
            distributionEnabled: optionalFeatures.distribution,
          })
        ) {
          return;
        }

        if (
          await handleMarketRoutes(ctx, {
            market,
            auth,
            purchasesEnabled: optionalFeatures.purchases,
            now: deps.now,
          })
        ) {
          return;
        }

        if (
          await handlePurchaseRoutes(ctx, {
            purchases,
            auth,
            purchasesEnabled: optionalFeatures.purchases,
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

  return Object.assign(server, {
    ready: Promise.all([
      activities.ledger.initialize(),
      activities.initialize(),
      progression.initialize(),
      wallet.initialize(),
      market.initialize(),
      cottage.initialize(),
      diary.initialize(),
      wishes.initialize(),
      inventoryGrants.initialize?.() ?? Promise.resolve(),
      purchases.initialize(),
    ]).then(() => undefined),
  });
}
