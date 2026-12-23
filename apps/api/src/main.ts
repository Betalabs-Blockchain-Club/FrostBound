import { loadAuthServiceFromEnv } from "./auth/config.js";
import { assertProductionConfig } from "./config/production.js";
import { redisStore } from "./security/store.js";
import { createFirebaseSessionResolver } from "./auth/firebaseSessionResolver.js";
import { loadOptionalFeaturesFromEnv } from "./config/features.js";
import { createRuntimePool } from "./db/pool.js";
import { createPostgresPlayerRepository } from "./players/repository.js";
import { DENY_ALL_RESOLVER, devHeaderAuthAllowed } from "./middleware/auth.js";
import { createApiServer } from "./server.js";

// A production server that is missing a safety setting does not start.
try {
  assertProductionConfig(process.env);
} catch (error) {
  console.error(
    error instanceof Error ? error.message : "Invalid configuration",
  );
  process.exit(1);
}

// `||`: a blank value means unset, not port 0.
const port = Number(process.env.API_PORT || 3001);
const playerAuth = loadAuthServiceFromEnv(process.env);
const databasePool = createRuntimePool();
const players = createPostgresPlayerRepository(databasePool);

// Without real sign-in the server fails closed: gameplay routes refuse every
// request, unless a developer has asked for the stand-in resolver by name.
const devAuth = !playerAuth && devHeaderAuthAllowed(process.env);
if (!playerAuth)
  console.warn(
    devAuth
      ? "Auth is not configured: gameplay routes use the dev-only session " +
          "resolver (ALLOW_DEV_AUTH). See .env.example."
      : "Auth is not configured: player routes return 503 and gameplay " +
          "routes refuse every request. Set ALLOW_DEV_AUTH=true for local " +
          "development only. See .env.example.",
  );

const server = createApiServer({
  databasePool,
  env: process.env,
  // Real sign-in for every gameplay route when auth is configured.
  ...(playerAuth
    ? { auth: createFirebaseSessionResolver({ auth: playerAuth, players }) }
    : devAuth
      ? {}
      : { auth: DENY_ALL_RESOLVER }),
  playerAuth,
  players,
  allowedOrigin: process.env.APP_ORIGIN,
  // Limits are shared between instances when Redis is configured.
  security: process.env.REDIS_URL
    ? { store: redisStore({ url: process.env.REDIS_URL }) }
    : undefined,
  optionalFeatures: loadOptionalFeaturesFromEnv(process.env),
});

try {
  await server.ready;
  await databasePool.query("SELECT 1 FROM schema_migrations LIMIT 1");
  server.on("close", () => void databasePool.end());
  server.listen(port, () =>
    console.log(`FROSTBOUND API listening on http://localhost:${port}`),
  );
  // Docker/systemd stop with SIGTERM. Stop taking connections, let requests
  // finish (the server's close handlers stop the receipt loops, flush the
  // audit log and end the pool), and force the exit if that takes too long.
  // A publisher pass cut short is safe: its signed transaction is already in
  // the database outbox and is settled by the next start.
  let stopping = false;
  const stop = (signal: string) => {
    if (stopping) return;
    stopping = true;
    console.log(`${signal} received: shutting down`);
    server.close();
    server.closeIdleConnections();
    setTimeout(() => {
      console.error("Shutdown took too long: forcing exit");
      process.exit(1);
    }, 15_000).unref();
  };
  process.once("SIGTERM", () => stop("SIGTERM"));
  process.once("SIGINT", () => stop("SIGINT"));
} catch (error) {
  await databasePool.end();
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`FROSTBOUND API startup failed: ${message}`);
  process.exitCode = 1;
}
