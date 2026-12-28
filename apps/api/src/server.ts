import { GameSettingsService } from "./modules/game/settings.js";
import { handleGameRoutes } from "./modules/game/routes.js";
import { createServer, type Server } from "node:http";
import {
  applySecurityHeaders,
  createGuard,
  type GuardOptions,
} from "./security/guard.js";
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
  requireEligiblePlayer,
  type PlayerSessionResolver,
} from "./middleware/auth.js";
import { handleActivityRoutes } from "./modules/activities/routes.js";
import { ActivityService } from "./modules/activities/service.js";
import { handleDailyQuestRoutes } from "./modules/quests/routes.js";
import { DailyQuestService } from "./modules/quests/service.js";
import {
  MemoryQuestRepository,
  PostgresQuestRepository,
} from "./modules/quests/repository.js";
import { ResourceLedgerService } from "./modules/activities/ledger.js";
import { AdminAuditService } from "./modules/admin/audit.js";
import { handleAdminRoutes } from "./modules/admin/routes.js";
import { handleCommunityRoutes } from "./modules/community/routes.js";
import { CommunityService } from "./modules/community/service.js";
import { normalizeOptionalFeatures } from "./config/features.js";
import { handleFeatureRoutes } from "./modules/features/routes.js";
import { handleKitchenRoutes } from "./modules/kitchen/routes.js";
import { KitchenService } from "./modules/kitchen/service.js";
import { handleAvatarRoutes } from "./modules/avatar/routes.js";
import { AvatarService } from "./modules/avatar/service.js";
import { handleCottageRoutes } from "./modules/cottage/routes.js";
import { CottageService } from "./modules/cottage/service.js";
import { handleDiaryRoutes } from "./modules/diary/routes.js";
import { DiaryService } from "./modules/diary/service.js";
import { handleInventoryRoutes } from "./modules/inventory/routes.js";
import { InventoryService } from "./modules/inventory/service.js";
import { MockAmoyRpcClient } from "./modules/chain-indexer/rpc.js";
import { ChainIndexerService } from "./modules/chain-indexer/service.js";
import { handleMarketRoutes } from "./modules/market/routes.js";
import { MarketService } from "./modules/market/service.js";
import { handleObservatoryRoutes } from "./modules/observatory/routes.js";
import { ObservatoryService } from "./modules/observatory/service.js";
import { handlePostOfficeRoutes } from "./modules/post-office/routes.js";
import { PostgresSantaRepository } from "./modules/secret-santa/postgres.js";
import { InMemorySantaRepository } from "./modules/secret-santa/repository.js";
import { handleSecretSantaRoutes } from "./modules/secret-santa/routes.js";
import { SecretSantaService } from "./modules/secret-santa/service.js";
import { PostOfficeService } from "./modules/post-office/service.js";
import { handleProgressionRoutes } from "./modules/progression/routes.js";
import { ProgressionService } from "./modules/progression/service.js";
import {
  InMemoryInventoryGrantSink,
  PostgresInventoryGrantSink,
  type InventoryGrantSink,
} from "./modules/inventory/grants.js";
import { handleVillageRoutes } from "./modules/village/routes.js";
import { VillageStateService } from "./modules/village/service.js";
import { handleModerationRoutes } from "./modules/moderation/routes.js";
import { ModerationService } from "./modules/moderation/service.js";
import { handleWishesRoutes } from "./modules/wishes/routes.js";
import { WishesService } from "./modules/wishes/service.js";
import {
  receiptsFromEnv,
  type ReceiptsSetup,
} from "./modules/receipts/config.js";
import { exclusivePass } from "./modules/receipts/coordination.js";
import { handleReceiptRoutes } from "./modules/receipts/routes.js";
import { ReceiptService } from "./modules/receipts/service.js";
import { ReceiptStore } from "./modules/receipts/store.js";
import { wardrobeItemByInventoryId } from "@frostbound/contracts";
import { handleVisitorRoutes } from "./modules/visitors/routes.js";
import { HttpError } from "./http.js";
import type { PlayerRepository } from "./players/repository.js";
import {
  checkPlayProof,
  handlePlayProofRoutes,
  type HumanCheck,
} from "./modules/playproof/routes.js";
import { turnstileCheck } from "./modules/playproof/turnstile.js";
import { PlayProofService } from "./modules/playproof/service.js";
import type { Pool } from "pg";
import { pollIntervalMs } from "./modules/receipts/pollInterval.js";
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
  paymentRouterAddress?: string | undefined;
  /** On-chain purchase receipts; from `env` unless given. */
  receipts?: ReceiptsSetup | undefined;
  env?: NodeJS.ProcessEnv | undefined;
  market?: MarketService | undefined;
  indexer?: ChainIndexerService | undefined;
  observatory?: ObservatoryService | undefined;
  inventory?: InventoryGrantSink | undefined;
  inventoryService?: InventoryService | undefined;
  cottage?: CottageService | undefined;
  diary?: DiaryService | undefined;
  wishes?: WishesService | undefined;
  moderation?: ModerationService | undefined;
  /** Proof of play. Injecting one switches enforcement on. */
  playProof?: PlayProofService | undefined;
  /** The human check. Without one, it is built from TURNSTILE_SECRET_KEY. */
  humanCheck?: HumanCheck | undefined;
  community?: CommunityService | undefined;
  adminAudit?: AdminAuditService | undefined;
  postOffice?: PostOfficeService | undefined;
  secretSanta?: SecretSantaService | undefined;
  kitchen?: KitchenService | undefined;
  optionalFeatures?: Partial<OptionalFeatureFlags> | undefined;
  villageState?: VillageStateService | undefined;
  now?: (() => Date) | undefined;
  /** Rate, concurrency and proxy limits; the defaults suit production. */
  security?: GuardOptions | undefined;
}

export type FrostBoundApiServer = Server & { ready: Promise<void> };

function applyCors(
  request: import("node:http").IncomingMessage,
  response: import("node:http").ServerResponse,
  allowedOrigin: string | undefined,
): void {
  const origin = request.headers.origin;

  if (!allowedOrigin || origin !== allowedOrigin) return;

  // The configured value, not the request's: they are equal here.
  response.setHeader("access-control-allow-origin", allowedOrigin);
  response.setHeader("vary", "Origin");
  response.setHeader(
    "access-control-allow-headers",
    "authorization, content-type, x-request-id, x-play-ticket, x-play-signals, x-human-token",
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

/** The routes that send something a player wrote to other players. */
const MESSAGING_PATHS = new Set([
  "/v1/wishes",
  "/v1/post-office/messages",
  "/v1/secret-santa/messages",
]);

export function createApiServer(deps: ApiServerDeps = {}): FrostBoundApiServer {
  const hsts = (deps.env ?? process.env).NODE_ENV === "production";
  const guard = createGuard({
    hsts,
    trustedProxies: Number((deps.env ?? process.env).TRUST_PROXY_HOPS || 0),
    ...deps.security,
  });
  // Every gameplay route authenticates through this, so each signed-in
  // player is rate limited in one place.
  const auth = guard.protect(deps.auth ?? new InMemorySessionResolver());
  const ledger = new ResourceLedgerService(deps.databasePool);
  const activities =
    deps.activities ??
    new ActivityService(undefined, ledger, deps.databasePool);
  const dailyQuests = new DailyQuestService(
    activities,
    deps.databasePool
      ? new PostgresQuestRepository(deps.databasePool)
      : new MemoryQuestRepository(),
    () => game.questBank(),
    (locality) => game.dailyCount(locality),
  );
  const villageState = deps.villageState ?? new VillageStateService(deps.now);
  const game = new GameSettingsService(deps.databasePool, deps.now);
  const market = deps.market ?? new MarketService();
  const inventoryGrants =
    deps.inventory ??
    (deps.databasePool
      ? new PostgresInventoryGrantSink(deps.databasePool)
      : new InMemoryInventoryGrantSink());
  const inventory =
    deps.inventoryService ?? new InventoryService(inventoryGrants, market);
  const receiptSetup =
    deps.receipts ?? receiptsFromEnv(deps.env ?? {}, deps.databasePool);
  const receipts = new ReceiptService({
    pool: deps.databasePool,
    enabled: Boolean(receiptSetup.recorder),
    chain: receiptSetup.chain,
    publishing: receiptSetup.publishing,
    publisher: receiptSetup.publisher,
    publisherAddress: receiptSetup.publisherAddress,
    adminAddress: receiptSetup.adminAddress,
    publisherState: receiptSetup.publisherState,
    minConfirmations: receiptSetup.minConfirmations,
    nameOf: (itemId) =>
      wardrobeItemByInventoryId(itemId)?.name ??
      inventory.listCatalogue().find((item) => item.id === itemId)?.name ??
      itemId,
    ...(deps.now ? { now: deps.now } : {}),
  });
  // With RECEIPT_LOCK_DATABASE_URL set, a pass runs only while it holds a
  // cross-process lock, so an external one-pass runner and this loop never run
  // the same pass at once; a busy lock skips this pass and the next one tries
  // again. A database that cannot be reached for the lock skips the pass too
  // (fails closed). Without the variable nothing changes.
  const exclusiveReceiptPass = (
    name: "publisher" | "tracker",
    pass: () => Promise<unknown>,
  ) => exclusivePass(receiptSetup.locks, name, pass);
  // A failed pass is retried by the next one; rows keep their own errors.
  // One tracking pass at a time: a slow RPC must not let passes pile up.
  let tracking = false;
  const receiptPoll =
    receiptSetup.tracker && !deps.receipts
      ? setInterval(
          () => {
            if (tracking) return;
            tracking = true;
            void exclusiveReceiptPass("tracker", () =>
              receiptSetup.tracker!.run(),
            )
              .catch(() => console.warn("Receipt tracking pass failed"))
              .finally(() => {
                tracking = false;
              });
          },
          pollIntervalMs(
            deps.env ?? process.env,
            "RECEIPT_TRACK_INTERVAL_MS",
            10_000,
          ),
        ).unref()
      : undefined;
  // Automatic publishing: one pass at a time, a failure waits for the next.
  const publisherPoll =
    receiptSetup.publisher && !deps.receipts
      ? setInterval(
          () =>
            void exclusiveReceiptPass("publisher", () =>
              receiptSetup.publisher!.run(),
            ).catch(() => console.warn("Receipt publisher pass failed")),
          pollIntervalMs(
            deps.env ?? process.env,
            "RECEIPT_PUBLISH_INTERVAL_MS",
            15_000,
          ),
        ).unref()
      : undefined;
  const cottage =
    deps.cottage ??
    new CottageService(
      inventory,
      deps.databasePool,
      activities.ledger,
      inventoryGrants,
      receiptSetup.recorder,
    );
  const progression =
    deps.progression ??
    new ProgressionService(
      activities,
      undefined,
      (state, now) => {
        villageState.syncTreeState(state, now);
      },
      deps.databasePool,
      // Every eligible player once, with what they have spent.
      async () => {
        // Every Snowflake a player has spent, wherever they spent it.
        const spent = activities.ledger.lifetimeSnowflakeSpending();
        const players = await deps.players?.listEligible?.();
        return players
          ? players.map((p) => ({
              playerId: p.id,
              lifetimeSpent: spent.get(p.id) ?? 0,
              ...(p.displayName ? { displayName: p.displayName } : {}),
              avatarId: p.avatarId,
            }))
          : [...spent].map(([playerId, lifetimeSpent]) => ({
              playerId,
              lifetimeSpent,
            }));
      },
    );
  const avatar = new AvatarService(inventoryGrants, deps.databasePool);
  const diary = deps.diary ?? new DiaryService(deps.databasePool);
  const wishes = deps.wishes ?? new WishesService(deps.databasePool);
  const adminAudit =
    deps.adminAudit ??
    deps.community?.audit ??
    deps.postOffice?.audit ??
    new AdminAuditService(deps.databasePool);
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
  // Tickets are always handed out; claims are only refused when this is on
  // (PLAY_PROOF_ENFORCE=true), so the website can be updated first.
  const playProof =
    deps.playProof ??
    new PlayProofService({
      pool: deps.databasePool,
      secret: deps.env?.PLAY_PROOF_SECRET,
    });
  // Cloudflare Turnstile, only when its secret key is configured.
  const humanCheck: HumanCheck | undefined =
    deps.humanCheck ??
    (deps.env?.TURNSTILE_SECRET_KEY
      ? turnstileCheck(deps.env.TURNSTILE_SECRET_KEY)
      : undefined);
  const enforcePlayProof =
    deps.playProof !== undefined || deps.env?.PLAY_PROOF_ENFORCE === "true";
  const moderation =
    deps.moderation ??
    new ModerationService(
      adminAudit,
      deps.databasePool,
      (playerId, content, now) =>
        postOffice.deliverModeratorLetter(playerId, content, now),
    );
  const secretSanta =
    deps.secretSanta ??
    new SecretSantaService({
      repository: deps.databasePool
        ? new PostgresSantaRepository(deps.databasePool)
        : new InMemorySantaRepository(),
      profileOf: async (playerId) => {
        const record = await deps.players?.findById(playerId);
        return record &&
          record.accountStatus === "active" &&
          record.onboardingCompletedAt
          ? { displayName: record.displayName, avatarId: record.avatarId }
          : undefined;
      },
      // People who blocked each other are not put together.
      canPair: (a, b) =>
        !postOffice.listBlocks(a).includes(b) &&
        !postOffice.listBlocks(b).includes(a),
      audit: adminAudit,
    });
  const kitchen = deps.kitchen ?? new KitchenService(activities.ledger);
  const indexer =
    deps.indexer ?? new ChainIndexerService(new MockAmoyRpcClient());
  const configuredFeatures = normalizeOptionalFeatures(deps.optionalFeatures);
  const configured = {
    ...configuredFeatures,
    // The built-in indexer reads a stand-in chain, so it is never advertised
    // as live; only a real one may be.
    chainIndexer:
      configuredFeatures.chainIndexer &&
      Boolean(deps.indexer) &&
      indexer.getHealth().enabled,
  };
  const optionalFeatures = { ...configured };
  progression.stageOverride = () => game.get().stage?.stage ?? null;
  cottage.levelOf = async (playerId) =>
    (await progression.getPlayerLevel(playerId)).level;
  market.adjust = (item) => game.item(item);
  activities.catalogue.overrides = () => game.get();
  // The Observatory reads the receipt publisher's own records, never the
  // stand-in indexer above.
  const observatory =
    deps.observatory ??
    new ObservatoryService(
      deps.databasePool ? new ReceiptStore(deps.databasePool) : undefined,
      () => receipts.recording,
    );

  const server = createServer(
    {
      // Slow or oversized requests are cut off rather than held open.
      maxHeaderSize: 16 * 1024,
      headersTimeout: 15_000,
      requestTimeout: 30_000,
      keepAliveTimeout: 5_000,
    },
    (request, response) => {
      void (async () => {
        const requestId = requestIdFor(request);
        response.setHeader("x-request-id", requestId);
        applySecurityHeaders(response, hsts);
        applyCors(request, response, deps.allowedOrigin);
        let admitted: { release: () => void } | undefined;

        try {
          if (request.method === "OPTIONS") {
            response.writeHead(204);
            response.end();
            return;
          }
          admitted = await guard.admit(request, response);
          response.once("close", admitted.release);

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
          // Readiness: also proves the database answers. A restart or load
          // balancer can use this; /health stays a cheap liveness check.
          if (request.method === "GET" && url.pathname === "/health/ready") {
            try {
              await Promise.race([
                deps.databasePool?.query("SELECT 1"),
                new Promise((_, reject) =>
                  setTimeout(() => reject(new Error("timeout")), 2000).unref(),
                ),
              ]);
            } catch {
              throw new ApiRouteError(
                503,
                "NOT_READY",
                "The database is not answering",
              );
            }
            sendSuccess(response, requestId, { status: "ready" });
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

          // A locked player cannot send any note, wish or message.
          if (request.method === "POST" && MESSAGING_PATHS.has(url.pathname)) {
            const sender = await requireEligiblePlayer(request, auth);
            moderation.assertCanMessage(sender.playerId);
          }

          if (enforcePlayProof)
            await checkPlayProof(request, url, {
              playProof,
              auth,
              now: deps.now,
            });
          if (
            await handlePlayProofRoutes(ctx, {
              playProof,
              audit: adminAudit,
              auth,
              humanCheck,
              now: deps.now,
            })
          ) {
            return;
          }

          if (
            await handleModerationRoutes(ctx, {
              moderation,
              wishes,
              audit: adminAudit,
              emailOf: async (id) =>
                (await deps.players?.findById(id))?.collegeEmail,
              auth,
              now: deps.now,
            })
          ) {
            return;
          }

          if (handleFeatureRoutes(ctx, optionalFeatures)) {
            return;
          }

          if (
            await handleGameRoutes(ctx, {
              settings: game,
              auth,
              progression,
              market,
            })
          ) {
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

          if (await handleAvatarRoutes(ctx, { avatar, auth })) return;
          if (
            await handleCottageRoutes(ctx, {
              cottage,
              auth,
              now: deps.now,
            })
          ) {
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
            await handleSecretSantaRoutes(ctx, {
              service: secretSanta,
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
            await handleReceiptRoutes(ctx, {
              receipts,
              publishing: receiptSetup.publishing,
              auth,
              audit: adminAudit,
              now: deps.now,
            })
          ) {
            return;
          }

          if (
            await handleAdminRoutes(ctx, {
              auth,
              audit: adminAudit,
              cottage,
            })
          ) {
            return;
          }

          if (
            await handleDailyQuestRoutes(ctx, {
              quests: dailyQuests,
              auth,
              now: deps.now,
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
            await handleMarketRoutes(ctx, {
              market,
              auth,
              now: deps.now,
            })
          ) {
            return;
          }

          if (await handleObservatoryRoutes(ctx, { observatory })) {
            return;
          }

          throw new ApiRouteError(404, "NOT_FOUND", "Route not found");
        } catch (error) {
          admitted?.release();
          // Repeated failed sign-ins from one address slow that address down.
          await guard.recordFailure(request, error);
          if (response.headersSent) {
            response.end();
            return;
          }
          const wait = (error as { details?: { retryAfterSeconds?: unknown } })
            .details?.retryAfterSeconds;
          if (typeof wait === "number" && !response.hasHeader("retry-after"))
            response.setHeader("retry-after", String(wait));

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

          // A malformed %-escape in a path (decodeURIComponent) is the caller's
          // mistake, not the server's.
          if (error instanceof URIError) {
            sendError(
              response,
              requestId,
              new ApiRouteError(
                400,
                "BAD_REQUEST",
                "Malformed request address",
              ),
            );
            return;
          }

          // Only the kind of failure and the request id are logged: messages from
          // the database or the chain client can carry connection details.
          console.error(
            `Unhandled ${error instanceof Error ? error.name : "error"} (${requestId})`,
          );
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
    },
  );

  // Anything the audit log has not stored yet is given a last chance.
  server.on("close", () => void adminAudit.flush(5000));
  if (receiptPoll) server.on("close", () => clearInterval(receiptPoll));
  if (publisherPoll) server.on("close", () => clearInterval(publisherPoll));
  if (receiptSetup.locks)
    server.on("close", () => void receiptSetup.locks?.close());
  return Object.assign(server, {
    ready: Promise.all([
      activities.ledger.initialize(),
      activities.initialize(),
      // A saved stage override has to be known before the tree is built.
      game.initialize().then(() => progression.initialize()),
      market.initialize(),
      cottage.initialize(),
      diary.initialize(),
      wishes.initialize(),
      deps.moderation ? Promise.resolve() : moderation.initialize(),
      deps.playProof ? Promise.resolve() : playProof.initialize(),
      inventoryGrants.initialize?.() ?? Promise.resolve(),
      receipts.initialize(),
      // Only the service built here: an injected one is its owner's to load.
      deps.adminAudit || deps.community || deps.postOffice
        ? Promise.resolve()
        : adminAudit.initialize(),
    ]).then(() => undefined),
  });
}
