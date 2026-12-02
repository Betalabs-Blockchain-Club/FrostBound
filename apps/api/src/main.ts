import { loadAuthServiceFromEnv } from "./auth/config.js";
import { createFirebaseSessionResolver } from "./auth/firebaseSessionResolver.js";
import { createInMemoryPlayerRepository } from "./players/repository.js";
import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const playerAuth = loadAuthServiceFromEnv(process.env);

// TODO(persistence): replace with a durable Firestore-backed repository
// before any shared or production deployment. In-memory players are lost
// whenever the API restarts.
if (process.env.NODE_ENV === "production")
  throw new Error("A durable player repository is required in production");
const players = createInMemoryPlayerRepository();

if (!playerAuth)
  console.warn(
    "Auth is not configured: player routes return 503 and gameplay routes " +
      "use the dev-only session resolver. See .env.example.",
  );

const server = createApiServer({
  // Real sign-in for every gameplay route when auth is configured.
  ...(playerAuth
    ? { auth: createFirebaseSessionResolver({ auth: playerAuth, players }) }
    : {}),
  playerAuth,
  players,
  allowedOrigin: process.env.APP_ORIGIN,
});

server.listen(port, () =>
  console.log(`FROSTBOUND API listening on http://localhost:${port}`),
);
