import { loadAuthServiceFromEnv } from "./auth/config.js";
import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const auth = loadAuthServiceFromEnv(process.env);
if (!auth)
  console.warn(
    "Auth is not configured; /v1/auth/session will return 503. See .env.example.",
  );
const server = createApiServer({ auth });

server.listen(port, () =>
  console.log(`FROSTBOUND API listening on http://localhost:${port}`),
);
