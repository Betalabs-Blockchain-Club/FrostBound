import { Pool } from "pg";

export function createRuntimePool(
  connectionString = process.env.DATABASE_URL_POOLED,
): Pool {
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL_POOLED is required for API database persistence",
    );
  }

  const pool = new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    // A request waits briefly for a connection and then fails, so a burst of
    // slow queries cannot hold every caller open.
    connectionTimeoutMillis: 5_000,
    // Client-side: a query that has not answered by now is abandoned. Neon's
    // pooler rejects statement_timeout as a startup parameter, so the
    // server-side limit belongs on the role (ALTER ROLE ... SET
    // statement_timeout), which is recorded in SECURITY_AUDIT_REPORT.md.
    query_timeout: 15_000,
    application_name: "frostbound-api",
  });
  // An idle connection can be ended by the server (Neon does this when a
  // compute suspends or restarts). Without a listener that error is uncaught
  // and kills the whole API; with one, the pool drops the client and the next
  // query opens a fresh connection. Only the code is logged, never the text,
  // which can carry host names.
  pool.on("error", (error: Error & { code?: string }) =>
    console.warn(
      `Database pool: an idle connection ended (${error.code ?? error.name})`,
    ),
  );
  return pool;
}
