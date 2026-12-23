/**
 * What a production server must have, checked once at start-up. Every rule
 * either demands a safe value or refuses a development convenience. The result
 * names variables, never values, so it can be logged.
 */

type Env = Record<string, string | undefined>;

export interface ConfigProblem {
  variable: string;
  problem: string;
}

const RAW_KEY = /^(0x)?[0-9a-fA-F]{64}$/;
const SECRET_REF = /^(env:|file:|age-file:)\S+$/;
const LOCAL_HOST = /^(localhost|127\.|0\.0\.0\.0|\[?::1\]?$|.*\.local$)/i;

function url(value: string | undefined): URL | undefined {
  try {
    return value ? new URL(value) : undefined;
  } catch {
    return undefined;
  }
}

export function checkProductionConfig(env: Env): ConfigProblem[] {
  const problems: ConfigProblem[] = [];
  const add = (variable: string, problem: string) =>
    problems.push({ variable, problem });
  const set = (name: string) => Boolean(env[name]?.trim());

  if (env.NODE_ENV !== "production") return problems;

  // Development conveniences that must not exist on a server.
  if (set("ALLOW_DEV_AUTH"))
    add("ALLOW_DEV_AUTH", "must be unset in production");
  if (env.VITE_DEMO_MODE === "true")
    add("VITE_DEMO_MODE", "Demo Mode must be off in production");
  if (set("FIREBASE_AUTH_EMULATOR_HOST"))
    add("FIREBASE_AUTH_EMULATOR_HOST", "the emulator accepts unsigned tokens");
  if (env.CHAIN_INDEXER_ENABLED === "true")
    add("CHAIN_INDEXER_ENABLED", "the built-in indexer reads a stand-in chain");

  // Origin: exactly one https site, no wildcard, no local host.
  const origin = url(env.APP_ORIGIN);
  if (!set("APP_ORIGIN"))
    add("APP_ORIGIN", "is required (the one allowed web origin)");
  else if (
    !origin ||
    origin.protocol !== "https:" ||
    origin.pathname !== "/" ||
    origin.search ||
    origin.hash ||
    env.APP_ORIGIN!.includes("*") ||
    LOCAL_HOST.test(origin.hostname)
  )
    add(
      "APP_ORIGIN",
      "must be one https origin (no path, wildcard or local host)",
    );
  else if (env.APP_ORIGIN!.endsWith("/"))
    add(
      "APP_ORIGIN",
      "must not end with a slash: the browser Origin header never does",
    );

  // Proxies: the operator must say how many there are, even if the answer is 0.
  const hops = env.TRUST_PROXY_HOPS?.trim();
  if (hops === undefined || hops === "")
    add(
      "TRUST_PROXY_HOPS",
      "must be set explicitly (0 if the API is reached directly)",
    );
  else if (!/^[0-9]$/.test(hops))
    add("TRUST_PROXY_HOPS", "must be a single digit");

  // Authentication.
  for (const name of [
    "AUTH_FIREBASE_PROJECT_ID",
    "AUTH_ALLOWED_EMAIL_DOMAINS",
    "AUTH_ALLOWLIST_PATH",
    "AUTH_ADMIN_EMAILS",
  ])
    if (!set(name)) add(name, "is required in production");

  // Signing in as staff checks the account for revocation, which the Admin SDK
  // can only do with service-account credentials. Without them every staff
  // sign-in is refused in production, so require them up front.
  if (!set("GOOGLE_APPLICATION_CREDENTIALS"))
    add(
      "GOOGLE_APPLICATION_CREDENTIALS",
      "is required: staff sign-in checks for revocation and needs a service account",
    );

  // Database: pooled connection, TLS, not local.
  const db = url(env.DATABASE_URL_POOLED);
  if (!set("DATABASE_URL_POOLED")) add("DATABASE_URL_POOLED", "is required");
  else if (!db) add("DATABASE_URL_POOLED", "is not a valid connection string");
  else {
    if (LOCAL_HOST.test(db.hostname))
      add("DATABASE_URL_POOLED", "points at a local host");
    const mode = db.searchParams.get("sslmode");
    if (mode !== "require" && mode !== "verify-full" && mode !== "verify-ca")
      add("DATABASE_URL_POOLED", "must use sslmode=require (or verify-full)");
  }

  // Shared rate limits: Redis over TLS with a password, or an explicit opt-out.
  const redis = url(env.REDIS_URL);
  if (!set("REDIS_URL")) {
    if (env.RATE_LIMIT_ALLOW_LOCAL !== "true")
      add(
        "REDIS_URL",
        "is required so limits are shared between instances (or set RATE_LIMIT_ALLOW_LOCAL=true for exactly one instance)",
      );
  } else if (!redis || redis.protocol !== "rediss:")
    add("REDIS_URL", "must be a rediss:// (TLS) address");
  else if (!redis.password) add("REDIS_URL", "must include a password");
  else if (LOCAL_HOST.test(redis.hostname))
    add("REDIS_URL", "points at a local host");

  // Receipts and the publisher key.
  if (env.PURCHASE_RECEIPTS_ENABLED === "true") {
    for (const name of [
      "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
      "RECORD_PSEUDONYM_SECRET",
      "RECEIPT_ADMIN_ADDRESS",
      "PURCHASE_RECEIPT_CONTRACT_ADDRESS",
    ])
      if (!set(name)) add(name, "is required when receipts are enabled");
  }
  if (env.POLYGON_AMOY_CHAIN_ID && env.POLYGON_AMOY_CHAIN_ID !== "80002")
    add("POLYGON_AMOY_CHAIN_ID", "must be 80002 (Polygon Amoy only)");
  // Secrets are references to where the value lives, never the value itself.
  for (const name of [
    "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
    "POLYGON_AMOY_RPC_FALLBACK_SECRET_REF",
    "RECORD_PSEUDONYM_SECRET",
    "RECEIPT_PUBLISHER_SIGNER_SECRET_REF",
  ]) {
    const value = env[name]?.trim();
    if (value && (RAW_KEY.test(value) || !SECRET_REF.test(value)))
      add(name, "must be an env:, file: or age-file: reference, not the value");
  }
  if (env.PURCHASE_RECEIPT_PUBLISHER_ENABLED === "true") {
    const ref = env.RECEIPT_PUBLISHER_SIGNER_SECRET_REF?.trim() ?? "";
    if (!ref.startsWith("age-file:"))
      add(
        "RECEIPT_PUBLISHER_SIGNER_SECRET_REF",
        "must be an age-file: reference in production",
      );
    if (!set("RECEIPT_PUBLISHER_ADDRESS"))
      add(
        "RECEIPT_PUBLISHER_ADDRESS",
        "is required with the automatic publisher",
      );
  }
  return problems;
}

/** Throws one error naming every problem, for the start-up path. */
export function assertProductionConfig(env: Env): void {
  const problems = checkProductionConfig(env);
  if (problems.length > 0)
    throw new Error(
      "Unsafe production configuration:\n" +
        problems.map((p) => `  - ${p.variable}: ${p.problem}`).join("\n"),
    );
}
