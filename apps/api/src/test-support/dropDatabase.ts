import type { Client, Pool } from "pg";

/**
 * Drops a throw-away test database once its sessions have really closed.
 *
 * `pool.end()` returns before every client's socket has finished closing.
 * Dropping the database with FORCE straight after kills a session that is
 * still ending; the server answers 57P01 and the pool has already removed its
 * error listener, so Node reports an unhandled error and the test run exits
 * non-zero even though every test passed. Waiting for pg_stat_activity to
 * empty removes the race. FORCE stays as the fallback so a stuck session can
 * never leave a database behind.
 */
export async function dropDatabaseWhenIdle(
  admin: Pick<Pool | Client, "query">,
  name: string,
  waitMs = 5_000,
): Promise<void> {
  if (!/^[a-z0-9_]+$/i.test(name)) throw new Error("Unsafe test database name");
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    const { rows } = await admin.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = $1",
      [name],
    );
    if (rows[0]?.n === 0) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
}
