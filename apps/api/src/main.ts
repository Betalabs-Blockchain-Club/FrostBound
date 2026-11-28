import { loadAuthServiceFromEnv } from "./auth/config.js";
import { createInMemoryPlayerRepository } from "./players/repository.js";
import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const auth = loadAuthServiceFromEnv(process.env);
if (!auth)
  console.warn(
    "Auth is not configured; /v1 routes will return 503. See .env.example.",
  );

// TODO(persistence): replace with a durable Firestore-backed repository
// before any shared or production deployment. In-memory players are lost
// whenever the API restarts.
if (process.env.NODE_ENV === "production")
  throw new Error("A durable player repository is required in production");
const players = createInMemoryPlayerRepository();

const server = createApiServer({
  auth,
  players,
  allowedOrigin: process.env.APP_ORIGIN,
});

server.listen(port, () =>
  console.log(`FROSTBOUND API listening on http://localhost:${port}`),
);
