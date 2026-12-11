import { loadAuthServiceFromEnv } from "./auth/config.js";
import { createFirebaseSessionResolver } from "./auth/firebaseSessionResolver.js";
import { loadOptionalFeaturesFromEnv } from "./config/features.js";
import { embeddedWalletAuthFromEnv } from "./modules/wallet/embeddedAuth.js";
import { createRuntimePool } from "./db/pool.js";
import { createPostgresPlayerRepository } from "./players/repository.js";
import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const playerAuth = loadAuthServiceFromEnv(process.env);
const databasePool = createRuntimePool();
const players = createPostgresPlayerRepository(databasePool);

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
  allowedOrigin: process.env.APP_ORIGIN,
  optionalFeatures: loadOptionalFeaturesFromEnv(process.env),
  embeddedWalletAuth: embeddedWalletAuthFromEnv(process.env),
});

try {
  await server.ready;
  await databasePool.query("SELECT 1 FROM schema_migrations LIMIT 1");
  server.on("close", () => void databasePool.end());
  server.listen(port, () =>
    console.log(`FROSTBOUND API listening on http://localhost:${port}`),
  );
} catch (error) {
  await databasePool.end();
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`FROSTBOUND API startup failed: ${message}`);
  process.exitCode = 1;
}
