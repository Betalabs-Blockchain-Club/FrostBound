import { loadAuthServiceFromEnv } from "./auth/config.js";
import { createFirebaseSessionResolver } from "./auth/firebaseSessionResolver.js";
import { loadOptionalFeaturesFromEnv } from "./config/features.js";
import { loadChainIndexerFromEnv } from "./modules/chain-indexer/config.js";
import { AllocationService } from "./modules/distribution/service.js";
import { loadDistributionConfigFromEnv } from "./modules/distribution/signer.js";
import { JsonFileAllocationStore } from "./modules/distribution/store.js";
import { embeddedWalletAuthFromEnv } from "./modules/wallet/embeddedAuth.js";
import { WalletService } from "./modules/wallet/service.js";
import { createRuntimePool } from "./db/pool.js";
import { createPostgresPlayerRepository } from "./players/repository.js";
import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const playerAuth = loadAuthServiceFromEnv(process.env);
const databasePool = createRuntimePool();
const players = createPostgresPlayerRepository(databasePool);
const wallet = new WalletService({ pool: databasePool });
const loadedIndexer = loadChainIndexerFromEnv(process.env);
const loadedDistribution = loadDistributionConfigFromEnv(process.env);
const distribution = loadedDistribution
  ? new AllocationService(
      wallet,
      loadedDistribution.signer,
      loadedDistribution.statePath
        ? new JsonFileAllocationStore(loadedDistribution.statePath)
        : undefined,
      loadedDistribution.policy,
    )
  : undefined;

if (!playerAuth)
  console.warn(
    "Auth is not configured: player routes return 503 and gameplay routes " +
      "use the dev-only session resolver. See .env.example.",
  );

const server = createApiServer({
  databasePool,
  // Real sign-in for every gameplay route when auth is configured.
  ...(playerAuth
    ? { auth: createFirebaseSessionResolver({ auth: playerAuth, players }) }
    : {}),
  playerAuth,
  players,
  wallet,
  ...(distribution ? { distribution } : {}),
  ...(loadedIndexer ? { indexer: loadedIndexer.indexer } : {}),
  allowedOrigin: process.env.APP_ORIGIN,
  optionalFeatures: loadOptionalFeaturesFromEnv(process.env),
  embeddedWalletAuth: embeddedWalletAuthFromEnv(process.env),
});

let indexerLoop: { stop(): void } | undefined;

try {
  await server.ready;
  await databasePool.query("SELECT 1 FROM schema_migrations LIMIT 1");
  if (loadedIndexer) {
    await loadedIndexer.indexer.verifyChainId();
    indexerLoop = loadedIndexer.indexer.startPollLoop(
      loadedIndexer.pollIntervalMs,
      25,
      (error) => {
        const message =
          error instanceof Error ? error.message : "Unknown indexer error";
        console.warn(`Amoy indexer poll warning: ${message}`);
      },
    );
  }
  server.on("close", () => {
    indexerLoop?.stop();
    void databasePool.end();
  });
  server.listen(port, () =>
    console.log(`FROSTBOUND API listening on http://localhost:${port}`),
  );
} catch (error) {
  indexerLoop?.stop();
  await databasePool.end();
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`FROSTBOUND API startup failed: ${message}`);
  process.exitCode = 1;
}
