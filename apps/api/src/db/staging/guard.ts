/**
 * Safety guard for the staging database tools. It fails closed: every check
 * must pass, and a missing setting is a refusal, never a default.
 *
 * What it protects against: pointing a staging command at the Development
 * branch, at production, or at any database that already holds real data.
 * It never reads the root .env and never prints a connection string.
 */
import { createHash } from "node:crypto";

export class StagingGuardError extends Error {
  constructor(readonly reasons: readonly string[]) {
    super(`Staging guard refused: ${reasons.join("; ")}`);
    this.name = "StagingGuardError";
  }
}

export type StagingOperation = "verify" | "migrate" | "seed" | "reset";
export const WRITE_OPERATIONS: readonly StagingOperation[] = [
  "migrate",
  "seed",
  "reset",
];

/**
 * Identity hashes (first 8 hex of sha256) of the Development branch, read
 * from Neon's own settings on 2026-12-22. Refused whatever else is set.
 */
export const KNOWN_NON_STAGING_ID_HASHES: readonly string[] = [
  "50cc77f3", // Development endpoint
  "9160c175", // Development timeline (branch)
];

/** The database a staging branch must contain. */
export const STAGING_DATABASE_PATTERN = /^frostbound_staging[a-z0-9_]*$/;
export const SYNTHETIC_PLAYER_PREFIX = "stg_";
export const SYNTHETIC_EMAIL_DOMAIN = "staging.invalid";

export interface StagingTarget {
  host: string;
  database: string;
  hostLabel: string;
  pooler: boolean;
  loopback: boolean;
  sslmode: string | null;
}

type Env = Readonly<Record<string, string | undefined>>;

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function parseTarget(raw: string): StagingTarget {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new StagingGuardError(["STAGING_DATABASE_URL is not a valid URL"]);
  }
  if (!/^postgres(ql)?:$/.test(url.protocol)) {
    throw new StagingGuardError(["STAGING_DATABASE_URL is not a postgres URL"]);
  }
  const host = url.hostname.toLowerCase();
  return {
    host,
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    hostLabel: host.split(".")[0] ?? host,
    pooler: /-pooler(\.|$)/.test(host.split(".")[0] ?? ""),
    loopback: LOOPBACK.has(host),
    sslmode: url.searchParams.get("sslmode"),
  };
}

/** The same server with and without a pooler, for comparisons. */
function canonicalHost(host: string): string {
  return host.replace(/-pooler(?=\.)/, "");
}

function list(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

export function confirmationToken(target: StagingTarget): string {
  return `staging:${target.database}:${canonicalHost(target.hostLabel)}`;
}

/**
 * Checks that need no connection. Returns the target, or throws with every
 * reason at once so the operator can fix them in one pass.
 */
export function assessTarget(
  env: Env,
  operation: StagingOperation,
  options: { confirmReset?: boolean } = {},
): StagingTarget {
  const reasons: string[] = [];
  const raw = env.STAGING_DATABASE_URL;
  if (!raw) {
    throw new StagingGuardError([
      "STAGING_DATABASE_URL is not set (the tools never use DATABASE_URL)",
    ]);
  }
  const target = parseTarget(raw);

  if (env.NODE_ENV === "production")
    reasons.push("NODE_ENV=production is never allowed here");

  if (!STAGING_DATABASE_PATTERN.test(target.database))
    reasons.push("database name must match frostbound_staging[a-z0-9_]*");

  // The host must be named explicitly, so a pasted wrong URL cannot pass.
  const allowedHosts = list(env.STAGING_ALLOWED_HOSTS).map(canonicalHost);
  if (target.loopback) {
    if (env.STAGING_ALLOW_LOOPBACK !== "1")
      reasons.push("loopback hosts need STAGING_ALLOW_LOOPBACK=1 (tests only)");
  } else {
    if (allowedHosts.length === 0)
      reasons.push("STAGING_ALLOWED_HOSTS must list the staging host");
    else if (!allowedHosts.includes(canonicalHost(target.host)))
      reasons.push("host is not in STAGING_ALLOWED_HOSTS");
    if (!/\.neon\.tech$/.test(target.host))
      reasons.push("non-loopback hosts must be Neon hosts (*.neon.tech)");
    if (!["require", "verify-full", "verify-ca"].includes(target.sslmode ?? ""))
      reasons.push("sslmode must be require, verify-full or verify-ca");
  }

  // Never the databases the application itself uses.
  const denied = new Set(list(env.STAGING_DENY_HOSTS).map(canonicalHost));
  for (const name of ["DATABASE_URL", "DATABASE_URL_POOLED"]) {
    const value = env[name];
    if (!value) continue;
    try {
      const other = parseTarget(value);
      denied.add(canonicalHost(other.host));
      if (
        canonicalHost(other.host) === canonicalHost(target.host) &&
        other.database === target.database
      )
        reasons.push(`target is the same database as ${name}`);
    } catch {
      /* an unparsable application URL cannot be compared; the host list covers it */
    }
  }
  if (denied.has(canonicalHost(target.host)))
    reasons.push("host is one the application or the deny list already uses");

  // Writes need a direct connection and an explicit, target-specific token.
  if (operation !== "verify") {
    if (target.pooler) reasons.push("writes need the direct (non-pooler) host");
    if (env.STAGING_CONFIRM_WRITE !== confirmationToken(target))
      reasons.push(
        `STAGING_CONFIRM_WRITE must equal ${confirmationToken(target)}`,
      );
  }
  if (operation === "reset" && options.confirmReset !== true)
    reasons.push("reset needs --i-understand-this-drops-staging");

  if (reasons.length > 0) throw new StagingGuardError(reasons);
  return target;
}

export interface Queryable {
  query<R = Record<string, unknown>>(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: R[] }>;
}

function hash8(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 8);
}

export interface Identity {
  hashes: Record<string, string | null>;
  hasMarker: boolean;
  tableCount: number;
  playerCount: number | null;
  nonSyntheticPlayers: number | null;
}

export async function readIdentity(db: Queryable): Promise<Identity> {
  const hashes: Record<string, string | null> = {};
  for (const name of [
    "neon.endpoint_id",
    "neon.timeline_id",
    "neon.tenant_id",
  ]) {
    const row = (
      await db.query<{ v: string | null }>(
        "SELECT current_setting($1, true) AS v",
        [name],
      )
    ).rows[0];
    hashes[name] = row?.v ? hash8(row.v) : null;
  }
  const tables = (
    await db.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_class c
         JOIN pg_namespace s ON s.oid = c.relnamespace
        WHERE s.nspname = 'public' AND c.relkind IN ('r','p')`,
    )
  ).rows[0]!.n;
  const marker = (
    await db.query<{ present: boolean }>(
      "SELECT to_regclass('public.staging_environment') IS NOT NULL AS present",
    )
  ).rows[0]!.present;
  const hasPlayers = (
    await db.query<{ present: boolean }>(
      "SELECT to_regclass('public.players') IS NOT NULL AS present",
    )
  ).rows[0]!.present;
  let playerCount: number | null = null;
  let nonSynthetic: number | null = null;
  if (hasPlayers) {
    const row = (
      await db.query<{ total: number; real: number }>(
        `SELECT count(*)::int AS total,
                count(*) FILTER (WHERE NOT (
                  id LIKE $1 AND auth_uid LIKE $1
                  AND college_email LIKE $2))::int AS real
           FROM players`,
        [`${SYNTHETIC_PLAYER_PREFIX}%`, `%@${SYNTHETIC_EMAIL_DOMAIN}`],
      )
    ).rows[0]!;
    playerCount = row.total;
    nonSynthetic = row.real;
  }
  return {
    hashes,
    hasMarker: marker,
    tableCount: tables,
    playerCount,
    nonSyntheticPlayers: nonSynthetic,
  };
}

/**
 * Checks that need the connection. A database may be written to only if it is
 * a known staging database (marker present) or completely empty, it is not a
 * known Development/production identity, and it holds no non-synthetic player.
 */
export function assessIdentity(
  identity: Identity,
  operation: StagingOperation,
  env: Env,
): void {
  const reasons: string[] = [];
  const deny = new Set([
    ...KNOWN_NON_STAGING_ID_HASHES,
    ...list(env.STAGING_DENY_ID_HASHES),
  ]);
  for (const [name, hash] of Object.entries(identity.hashes)) {
    if (hash && deny.has(hash))
      reasons.push(`${name} matches a Development/production identity`);
  }
  if ((identity.nonSyntheticPlayers ?? 0) > 0)
    reasons.push("the database holds players that are not synthetic");

  const empty = identity.tableCount === 0;
  if (operation === "migrate") {
    if (!identity.hasMarker && !empty)
      reasons.push(
        "database is not empty and has no staging marker (refusing to migrate unknown data)",
      );
  } else if (operation !== "verify" || identity.tableCount > 0) {
    if (!identity.hasMarker)
      reasons.push("no staging marker: run migrate on an empty database first");
  }
  if (reasons.length > 0) throw new StagingGuardError(reasons);
}
