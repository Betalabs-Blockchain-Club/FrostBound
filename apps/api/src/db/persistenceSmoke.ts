import { randomUUID } from "node:crypto";
import { loadRootEnv } from "./loadRootEnv.js";
import { createRuntimePool } from "./pool.js";
import { createPostgresPlayerRepository } from "../players/repository.js";

loadRootEnv();
const generatedId = randomUUID();
const authUid = process.argv[2] ?? `neon-smoke-${generatedId}`;
const displayName = process.argv[3] ?? `neon-smoke-${generatedId}`;
if (
  !/^neon-smoke-[a-f0-9-]{36}$/.test(authUid) ||
  displayName !== `neon-smoke-${authUid.slice("neon-smoke-".length)}`
) {
  throw new Error("Usage: db:smoke [neon-smoke-<uuid> neon-smoke-<same-uuid>]");
}

const pool = createRuntimePool();
try {
  const players = createPostgresPlayerRepository(pool);
  const player = await players.getOrCreate(
    {
      authUid,
      collegeEmail: `${authUid}@example.invalid`,
    },
    new Date().toISOString(),
  );
  if (player.displayName === "") {
    await players.update(player.id, { displayName }, new Date().toISOString());
  } else if (player.displayName !== displayName) {
    throw new Error("Smoke-test player already exists with different data");
  }

  const persisted = await players.findById(player.id);
  if (!persisted || persisted.displayName !== displayName) {
    throw new Error("Smoke-test player did not persist correctly");
  }
  console.log(`PERSISTENCE_SMOKE_AUTH_UID=${authUid}`);
  console.log(`PERSISTENCE_SMOKE_DISPLAY_NAME=${displayName}`);
  console.log(`PERSISTENCE_SMOKE_PLAYER_ID=${player.id}`);
  console.log("PERSISTENCE_SMOKE_STATUS=verified");
} finally {
  await pool.end();
}
