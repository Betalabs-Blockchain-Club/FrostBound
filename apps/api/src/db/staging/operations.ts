import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  diffFingerprint,
  fingerprint,
  type SchemaFingerprint,
} from "./schema.js";
import type { Queryable } from "./guard.js";
import { SYNTHETIC_EMAIL_DOMAIN, SYNTHETIC_PLAYER_PREFIX } from "./guard.js";

export const MIGRATION_DIRECTORY = fileURLToPath(
  new URL("../../../migrations/", import.meta.url),
);
const SNAPSHOT = new URL("./schema.snapshot.json", import.meta.url);
const MIGRATION_LOCK = 81746231; // the same lock the normal runner uses

export interface TransactionalClient extends Queryable {
  release?(): void;
}

export async function migrationFiles(): Promise<string[]> {
  return (await readdir(MIGRATION_DIRECTORY))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
    .sort();
}

export async function loadSnapshot(): Promise<SchemaFingerprint> {
  return JSON.parse(await readFile(SNAPSHOT, "utf8")) as SchemaFingerprint;
}

/** Applies every pending migration in order, then records the staging marker. */
export async function migrate(db: Queryable): Promise<string[]> {
  const applied: string[] = [];
  await db.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const done = new Set(
      (
        await db.query<{ version: string }>(
          "SELECT version FROM schema_migrations",
        )
      ).rows.map((row) => row.version),
    );
    const files = await migrationFiles();
    if (files.length === 0) throw new Error("No migration files were found");
    for (const file of files) {
      if (done.has(file)) continue;
      const sql = await readFile(
        new URL(file, `file://${MIGRATION_DIRECTORY}`),
        "utf8",
      );
      await db.query("BEGIN");
      try {
        await db.query(sql);
        await db.query("INSERT INTO schema_migrations (version) VALUES ($1)", [
          file,
        ]);
        await db.query("COMMIT");
      } catch (error) {
        await db.query("ROLLBACK");
        throw error;
      }
      applied.push(file);
    }
    await db.query(`CREATE TABLE IF NOT EXISTS staging_environment (
      id integer PRIMARY KEY CHECK (id = 1),
      created_at timestamptz NOT NULL DEFAULT now(),
      note text NOT NULL DEFAULT 'FrostBound staging database: synthetic data only')`);
    await db.query(
      "INSERT INTO staging_environment (id) VALUES (1) ON CONFLICT DO NOTHING",
    );
  } finally {
    await db.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]);
  }
  return applied;
}

/** Drops everything in the public schema. Callers must have passed the guard. */
export async function resetSchema(db: Queryable): Promise<void> {
  await db.query("DROP SCHEMA public CASCADE");
  await db.query("CREATE SCHEMA public");
}

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

/** Tables that must stay empty in staging: no money, wallets or receipts. */
export const MUST_BE_EMPTY = [
  "purchases",
  "purchase_quotes",
  "purchase_receipts",
  "receipt_transactions",
  "receipt_publisher_outbox",
  "chain_contracts",
  "wallet_bindings",
  "siwe_nonces",
  "treasury_claims",
  "treasury_audit",
  "purchase_audit_events",
  "purchase_observations",
  "purchase_refunds",
  "retired_balances",
  "admin_audit_log",
];

/** Read-only. Run inside a READ ONLY transaction by the caller. */
export async function verify(db: Queryable): Promise<Check[]> {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail?: string) =>
    checks.push({ name, ok, ...(detail ? { detail } : {}) });
  const one = async <T>(sql: string, values?: unknown[]) =>
    (await db.query<T>(sql, values)).rows[0]!;

  const files = await migrationFiles();
  const hasLedger = await one<{ present: boolean }>(
    "SELECT to_regclass('public.schema_migrations') IS NOT NULL AS present",
  );
  if (!hasLedger.present) {
    add(
      "schema_migrations exists",
      false,
      "database has no migrations applied",
    );
    return checks;
  }
  const applied = (
    await db.query<{ version: string }>(
      "SELECT version FROM schema_migrations ORDER BY version",
    )
  ).rows.map((row) => row.version);
  add(
    "all migrations applied, in order, none extra",
    JSON.stringify(applied) === JSON.stringify(files),
    `${applied.length} applied of ${files.length} files`,
  );
  add(
    "migration 0014 (Secret Santa) applied",
    applied.some((v) => v.startsWith("0014_")),
  );

  const problems = diffFingerprint(await loadSnapshot(), await fingerprint(db));
  add(
    "schema matches the migration snapshot",
    problems.length === 0,
    problems.slice(0, 5).join(" | "),
  );

  const unvalidated = await one<{ n: number }>(
    "SELECT count(*)::int AS n FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND NOT convalidated",
  );
  add("every constraint is validated", unvalidated.n === 0);

  const tree = await one<{ n: number }>(
    "SELECT count(*)::int AS n FROM tree_state",
  );
  add("baseline: community tree row present", tree.n === 1);

  const players = await one<{ total: number; real: number }>(
    `SELECT count(*)::int AS total,
            count(*) FILTER (WHERE NOT (id LIKE $1 AND auth_uid LIKE $1
              AND college_email LIKE $2))::int AS real FROM players`,
    [`${SYNTHETIC_PLAYER_PREFIX}%`, `%@${SYNTHETIC_EMAIL_DOMAIN}`],
  );
  add(
    "no non-synthetic players",
    players.real === 0,
    `${players.total} synthetic players`,
  );

  for (const table of MUST_BE_EMPTY) {
    const row = await one<{ n: number }>(
      `SELECT count(*)::int AS n FROM "${table}"`,
    );
    add(`${table} is empty`, row.n === 0);
  }

  // Loose references: the older tables carry no foreign key to players.
  const orphans = await one<{ n: number }>(
    `SELECT (SELECT count(*) FROM player_balances b WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.id = b.player_id))
          + (SELECT count(*) FROM inventory_grants g WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.id = g.player_id))
          + (SELECT count(*) FROM cottage_configurations c WHERE NOT EXISTS (SELECT 1 FROM players p WHERE p.id = c.player_id))
          AS n`,
  );
  add("no orphaned player references", Number(orphans.n) === 0);

  const cottages = await one<{ missing: number }>(
    `SELECT count(*)::int AS missing FROM players p
      WHERE NOT EXISTS (SELECT 1 FROM cottage_configurations c WHERE c.player_id = p.id)`,
  );
  add("every player has a cottage (trigger works)", cottages.missing === 0);

  const dupe = await one<{ n: number }>(
    `SELECT count(*)::int AS n FROM (
       SELECT pair_id FROM secret_santa_participants
        WHERE pair_id IS NOT NULL GROUP BY pair_id HAVING count(*) <> 2) x`,
  );
  add("every Secret Santa pair has exactly two members", dupe.n === 0);

  const audit = await one<{ broken: string | null }>(
    "SELECT verify_admin_audit_chain()::text AS broken",
  );
  add("admin audit chain intact", audit.broken === null);
  return checks;
}
