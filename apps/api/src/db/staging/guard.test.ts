import { describe, expect, it } from "vitest";
import {
  assessIdentity,
  assessTarget,
  confirmationToken,
  parseTarget,
  StagingGuardError,
  type Identity,
} from "./guard.js";

const URL_OK =
  "postgresql://u:p@ep-staging-1.ap-southeast-1.aws.neon.tech/frostbound_staging?sslmode=require";
const baseEnv = (extra: Record<string, string> = {}) => ({
  STAGING_DATABASE_URL: URL_OK,
  STAGING_ALLOWED_HOSTS: "ep-staging-1.ap-southeast-1.aws.neon.tech",
  ...extra,
});
const confirmed = (extra: Record<string, string> = {}) =>
  baseEnv({
    STAGING_CONFIRM_WRITE: confirmationToken(parseTarget(URL_OK)),
    ...extra,
  });
const reasons = (fn: () => unknown): string[] => {
  try {
    fn();
  } catch (error) {
    if (error instanceof StagingGuardError) return [...error.reasons];
    throw error;
  }
  return [];
};

describe("staging target guard (fails closed)", () => {
  it("accepts a correctly configured read-only target", () => {
    expect(reasons(() => assessTarget(baseEnv(), "verify"))).toEqual([]);
  });

  it("refuses when STAGING_DATABASE_URL is missing, even if DATABASE_URL is set", () => {
    const found = reasons(() =>
      assessTarget({ DATABASE_URL: URL_OK }, "verify"),
    );
    expect(found.join()).toMatch(/STAGING_DATABASE_URL is not set/);
  });

  it("refuses a host that is not explicitly allowed", () => {
    const env = baseEnv({ STAGING_ALLOWED_HOSTS: "ep-other.neon.tech" });
    expect(reasons(() => assessTarget(env, "verify")).join()).toMatch(
      /not in STAGING_ALLOWED_HOSTS/,
    );
    const none = { STAGING_DATABASE_URL: URL_OK };
    expect(reasons(() => assessTarget(none, "verify")).join()).toMatch(
      /must list the staging host/,
    );
  });

  it("refuses the application's own database, pooled or direct", () => {
    const dev =
      "postgresql://u:p@ep-dev-9-pooler.ap-southeast-1.aws.neon.tech/frostbound_staging?sslmode=require";
    const env = baseEnv({
      DATABASE_URL_POOLED: dev,
      STAGING_DATABASE_URL: dev.replace("-pooler", ""),
      STAGING_ALLOWED_HOSTS: "ep-dev-9.ap-southeast-1.aws.neon.tech",
    });
    const found = reasons(() => assessTarget(env, "verify"));
    expect(found.join()).toMatch(/same database as DATABASE_URL_POOLED/);
  });

  it("refuses a database that is not named frostbound_staging*", () => {
    const env = baseEnv({
      STAGING_DATABASE_URL: URL_OK.replace("frostbound_staging", "neondb"),
    });
    expect(reasons(() => assessTarget(env, "verify")).join()).toMatch(
      /database name must match/,
    );
  });

  it("refuses production NODE_ENV, plain-text connections and non-Neon hosts", () => {
    expect(
      reasons(() =>
        assessTarget(baseEnv({ NODE_ENV: "production" }), "verify"),
      ).join(),
    ).toMatch(/NODE_ENV=production/);
    const insecure = baseEnv({
      STAGING_DATABASE_URL: URL_OK.replace("?sslmode=require", ""),
    });
    expect(reasons(() => assessTarget(insecure, "verify")).join()).toMatch(
      /sslmode/,
    );
    const other =
      "postgresql://u:p@db.example.com/frostbound_staging?sslmode=require";
    const env = {
      STAGING_DATABASE_URL: other,
      STAGING_ALLOWED_HOSTS: "db.example.com",
    };
    expect(reasons(() => assessTarget(env, "verify")).join()).toMatch(
      /Neon hosts/,
    );
  });

  it("allows loopback only when the test switch is set", () => {
    const local = {
      STAGING_DATABASE_URL:
        "postgres://u:p@127.0.0.1:5432/frostbound_staging_test",
    };
    expect(reasons(() => assessTarget(local, "verify")).join()).toMatch(
      /STAGING_ALLOW_LOOPBACK/,
    );
    expect(
      reasons(() =>
        assessTarget({ ...local, STAGING_ALLOW_LOOPBACK: "1" }, "verify"),
      ),
    ).toEqual([]);
  });

  it("requires an exact confirmation token and a direct host for every write", () => {
    for (const op of ["migrate", "seed"] as const) {
      expect(reasons(() => assessTarget(baseEnv(), op)).join()).toMatch(
        /STAGING_CONFIRM_WRITE/,
      );
      const wrong = baseEnv({ STAGING_CONFIRM_WRITE: "yes" });
      expect(reasons(() => assessTarget(wrong, op)).join()).toMatch(
        /STAGING_CONFIRM_WRITE/,
      );
      expect(reasons(() => assessTarget(confirmed(), op))).toEqual([]);
    }
    const pooled = confirmed({
      STAGING_DATABASE_URL: URL_OK.replace(
        "ep-staging-1",
        "ep-staging-1-pooler",
      ),
    });
    expect(reasons(() => assessTarget(pooled, "migrate")).join()).toMatch(
      /direct \(non-pooler\)/,
    );
  });

  it("makes reset need its own flag in addition to the token", () => {
    expect(reasons(() => assessTarget(confirmed(), "reset")).join()).toMatch(
      /i-understand/,
    );
    expect(
      reasons(() => assessTarget(confirmed(), "reset", { confirmReset: true })),
    ).toEqual([]);
  });

  it("never echoes a connection string in a refusal", () => {
    const text = reasons(() =>
      assessTarget(
        { STAGING_DATABASE_URL: "postgres://user:secretpw@x/neondb" },
        "migrate",
      ),
    ).join();
    expect(text).not.toMatch(/secretpw|user:/);
  });
});

const identity = (over: Partial<Identity> = {}): Identity => ({
  hashes: { "neon.endpoint_id": "11111111", "neon.timeline_id": "22222222" },
  hasMarker: true,
  tableCount: 40,
  playerCount: 3,
  nonSyntheticPlayers: 0,
  ...over,
});

describe("staging identity guard", () => {
  const run = (
    id: Identity,
    op: Parameters<typeof assessIdentity>[1],
    env = {},
  ) => reasons(() => assessIdentity(id, op, env));

  it("refuses the known Development endpoint and branch", () => {
    expect(
      run(
        identity({ hashes: { "neon.endpoint_id": "50cc77f3" } }),
        "verify",
      ).join(),
    ).toMatch(/Development\/production/);
    expect(
      run(
        identity({ hashes: { "neon.timeline_id": "9160c175" } }),
        "seed",
      ).join(),
    ).toMatch(/Development\/production/);
  });

  it("refuses identities on the operator's deny list", () => {
    const env = { STAGING_DENY_ID_HASHES: "deadbeef" };
    expect(
      run(identity({ hashes: { "neon.timeline_id": "deadbeef" } }), "seed", env)
        .length,
    ).toBe(1);
  });

  it("migrates only an empty database or one carrying the staging marker", () => {
    expect(
      run(
        identity({
          hasMarker: false,
          tableCount: 0,
          playerCount: null,
          nonSyntheticPlayers: null,
        }),
        "migrate",
      ),
    ).toEqual([]);
    expect(run(identity({ hasMarker: false }), "migrate").join()).toMatch(
      /not empty/,
    );
    expect(run(identity(), "migrate")).toEqual([]);
  });

  it("seeds, resets and verifies only a marked database", () => {
    for (const op of ["seed", "reset", "verify"] as const)
      expect(run(identity({ hasMarker: false }), op).join()).toMatch(
        /no staging marker/,
      );
  });

  it("refuses any database holding a non-synthetic player", () => {
    for (const op of ["migrate", "seed", "reset", "verify"] as const)
      expect(run(identity({ nonSyntheticPlayers: 1 }), op).join()).toMatch(
        /not synthetic/,
      );
  });
});
