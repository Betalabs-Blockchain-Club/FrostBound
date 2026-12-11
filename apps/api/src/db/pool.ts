import { Pool } from "pg";

export function createRuntimePool(
  connectionString = process.env.DATABASE_URL_POOLED,
): Pool {
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL_POOLED is required for API database persistence",
    );
  }

  return new Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
}
