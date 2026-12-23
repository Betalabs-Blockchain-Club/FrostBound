import type { Queryable } from "./guard.js";

/** Tables the application creates, and what each holds in staging. */
export interface SchemaFingerprint {
  tables: string[];
  columns: string[];
  constraints: string[];
  indexes: string[];
  triggers: string[];
  functions: string[];
}

/**
 * A comparable description of the public schema. NOT NULL entries are left
 * out of the constraint list: PostgreSQL 18 reports them as constraints and
 * older servers do not, and the columns list already carries nullability.
 */
export async function fingerprint(db: Queryable): Promise<SchemaFingerprint> {
  const rows = async <R>(sql: string) => (await db.query<R>(sql)).rows;
  const columns = await rows<{ s: string }>(
    `SELECT table_name || '.' || column_name || ':' || data_type || ':' ||
            is_nullable || ':' || coalesce(column_default, '') AS s
       FROM information_schema.columns WHERE table_schema = 'public'`,
  );
  const constraints = await rows<{ s: string }>(
    `SELECT conrelid::regclass::text || '.' || conname || ':' ||
            pg_get_constraintdef(oid) AS s
       FROM pg_constraint
      WHERE connamespace = 'public'::regnamespace AND contype <> 'n'`,
  );
  const indexes = await rows<{ s: string }>(
    `SELECT tablename || '.' || indexname || ':' || indexdef AS s
       FROM pg_indexes WHERE schemaname = 'public'`,
  );
  const triggers = await rows<{ s: string }>(
    `SELECT tgrelid::regclass::text || '.' || tgname AS s
       FROM pg_trigger WHERE NOT tgisinternal`,
  );
  const functions = await rows<{ s: string }>(
    `SELECT proname AS s FROM pg_proc WHERE pronamespace = 'public'::regnamespace`,
  );
  const tables = await rows<{ s: string }>(
    `SELECT c.relname AS s FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p')`,
  );
  const sorted = (list: { s: string }[]) => list.map((r) => r.s).sort();
  return {
    tables: sorted(tables),
    columns: sorted(columns),
    constraints: sorted(constraints),
    indexes: sorted(indexes),
    triggers: sorted(triggers),
    functions: sorted(functions),
  };
}

/** Objects that exist only in staging bookkeeping, never in migrations. */
export const STAGING_ONLY_TABLES = ["staging_environment"];

export function diffFingerprint(
  expected: SchemaFingerprint,
  actual: SchemaFingerprint,
): string[] {
  const problems: string[] = [];
  const strip = (list: string[]) =>
    list.filter(
      (item) => !STAGING_ONLY_TABLES.some((t) => item.startsWith(`${t}.`)),
    );
  for (const key of Object.keys(expected) as (keyof SchemaFingerprint)[]) {
    const want = new Set(strip(expected[key]));
    const have = new Set(
      key === "tables"
        ? actual[key].filter((t) => !STAGING_ONLY_TABLES.includes(t))
        : strip(actual[key]),
    );
    for (const item of want)
      if (!have.has(item)) problems.push(`${key}: missing ${item}`);
    for (const item of have)
      if (!want.has(item)) problems.push(`${key}: unexpected ${item}`);
  }
  return problems;
}
