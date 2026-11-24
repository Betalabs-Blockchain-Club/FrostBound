import { createApiServer } from "./server.js";

const port = Number(process.env.API_PORT ?? 3001);
const server = createApiServer();

server.listen(port, () =>
  console.log(`FROSTBOUND API listening on http://localhost:${port}`),
);
