import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";
import { loadRootEnv } from "./loadRootEnv.js";

loadRootEnv();
const migrationDirectory = fileURLToPath(
  new URL("../../migrations/", import.meta.url),
);

async function runMigrations(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is required to run migrations");
  }

  const pool = new Pool({
    connectionString,
    max: 1,
    connectionTimeoutMillis: 10_000,
  });

  try {
    const client = await pool.connect();
    try {
      await client.query("SELECT pg_advisory_lock(81746231)");
      await client.query(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version text PRIMARY KEY,
          applied_at timestamptz NOT NULL DEFAULT now()
        )
      `);

      const applied = new Set(
        (
          await client.query<{ version: string }>(
            "SELECT version FROM schema_migrations",
          )
        ).rows.map((row) => row.version),
      );
      const migrationFiles = (await readdir(migrationDirectory))
        .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
        .sort();

      for (const version of migrationFiles) {
        if (applied.has(version)) continue;
        const sql = await readFile(
          new URL(version, `file://${migrationDirectory}/`),
          "utf8",
        );

        await client.query("BEGIN");
        try {
          await client.query(sql);
          await client.query(
            "INSERT INTO schema_migrations (version) VALUES ($1)",
            [version],
          );
          await client.query("COMMIT");
        } catch (error) {
          await client.query("ROLLBACK");
          throw error;
        }
        console.log(`Applied migration ${version}`);
      }

      if (migrationFiles.length === 0) {
        throw new Error("No database migration files were found");
      }
    } finally {
      await client.query("SELECT pg_advisory_unlock(81746231)");
      client.release();
    }
  } finally {
    await pool.end();
  }
}

void runMigrations().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "Unknown error";
  console.error(`Database migration failed: ${message}`);
  process.exitCode = 1;
});
