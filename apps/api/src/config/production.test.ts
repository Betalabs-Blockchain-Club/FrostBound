import { describe, expect, it } from "vitest";
import { assertProductionConfig, checkProductionConfig } from "./production.js";

/** A complete, safe production environment, to take things away from. */
const GOOD: Record<string, string> = {
  NODE_ENV: "production",
  APP_ORIGIN: "https://play.example.org",
  TRUST_PROXY_HOPS: "1",
  AUTH_FIREBASE_PROJECT_ID: "p",
  AUTH_ALLOWED_EMAIL_DOMAINS: "college.edu",
  AUTH_ALLOWLIST_PATH: "/etc/frostbound/allowlist.txt",
  AUTH_ADMIN_EMAILS: "admin@college.edu",
  GOOGLE_APPLICATION_CREDENTIALS: "/etc/frostbound/firebase-admin.json",
  DATABASE_URL_POOLED:
    "postgres://u:p@ep-x-pooler.eu.neon.tech/db?sslmode=require",
  REDIS_URL: "rediss://default:secret@redis.example.org:6380",
};

const names = (env: Record<string, string | undefined>) =>
  checkProductionConfig(env).map((p) => p.variable);

describe("production configuration fails closed", () => {
  it("accepts a complete configuration", () => {
    expect(checkProductionConfig(GOOD)).toEqual([]);
    expect(() => assertProductionConfig(GOOD)).not.toThrow();
  });

  it("checks nothing outside production", () => {
    expect(checkProductionConfig({ NODE_ENV: "development" })).toEqual([]);
  });

  it.each([
    "APP_ORIGIN",
    "TRUST_PROXY_HOPS",
    "AUTH_FIREBASE_PROJECT_ID",
    "AUTH_ALLOWED_EMAIL_DOMAINS",
    "AUTH_ALLOWLIST_PATH",
    "AUTH_ADMIN_EMAILS",
    "GOOGLE_APPLICATION_CREDENTIALS",
    "DATABASE_URL_POOLED",
    "REDIS_URL",
  ])("refuses to start without %s", (name) => {
    const env: Record<string, string | undefined> = { ...GOOD };
    delete env[name];
    expect(names(env)).toContain(name);
    expect(() => assertProductionConfig(env)).toThrow(/Unsafe production/);
  });

  it("treats a blank value as missing", () => {
    expect(names({ ...GOOD, APP_ORIGIN: "  " })).toContain("APP_ORIGIN");
  });

  it("refuses development conveniences", () => {
    for (const extra of [
      { ALLOW_DEV_AUTH: "true" },
      { ALLOW_DEV_AUTH: "false" },
      { VITE_DEMO_MODE: "true" },
      { FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9099" },
      { CHAIN_INDEXER_ENABLED: "true" },
    ])
      expect(names({ ...GOOD, ...extra }), JSON.stringify(extra)).toHaveLength(
        1,
      );
  });

  it.each([
    "http://play.example.org",
    "https://*.example.org",
    "https://localhost:5173",
    "https://play.example.org/app",
    "https://play.example.org/",
    "play.example.org",
  ])("rejects the allowed origin %s", (origin) => {
    expect(names({ ...GOOD, APP_ORIGIN: origin })).toEqual(["APP_ORIGIN"]);
  });

  it("requires an explicit proxy count, but allows zero", () => {
    expect(names({ ...GOOD, TRUST_PROXY_HOPS: "0" })).toEqual([]);
    expect(names({ ...GOOD, TRUST_PROXY_HOPS: "many" })).toEqual([
      "TRUST_PROXY_HOPS",
    ]);
  });

  it("requires TLS to the database and a non-local host", () => {
    expect(
      names({ ...GOOD, DATABASE_URL_POOLED: "postgres://u:p@host/db" }),
    ).toEqual(["DATABASE_URL_POOLED"]);
    expect(
      names({
        ...GOOD,
        DATABASE_URL_POOLED: "postgres://u:p@localhost/db?sslmode=require",
      }),
    ).toEqual(["DATABASE_URL_POOLED"]);
  });

  it("requires Redis over TLS with a password, or an explicit local opt-out", () => {
    expect(names({ ...GOOD, REDIS_URL: "redis://:p@host:6379" })).toEqual([
      "REDIS_URL",
    ]);
    expect(names({ ...GOOD, REDIS_URL: "rediss://host:6379" })).toEqual([
      "REDIS_URL",
    ]);
    expect(names({ ...GOOD, REDIS_URL: "rediss://:p@localhost:6379" })).toEqual(
      ["REDIS_URL"],
    );
    const local: Record<string, string | undefined> = {
      ...GOOD,
      RATE_LIMIT_ALLOW_LOCAL: "true",
    };
    delete local.REDIS_URL;
    expect(names(local)).toEqual([]);
  });

  it("wants secrets as references and the publisher key encrypted", () => {
    const key = "0x" + "ab".repeat(32);
    expect(
      names({ ...GOOD, RECEIPT_PUBLISHER_SIGNER_SECRET_REF: key }),
    ).toEqual(["RECEIPT_PUBLISHER_SIGNER_SECRET_REF"]);
    expect(
      names({
        ...GOOD,
        POLYGON_AMOY_RPC_PRIMARY_SECRET_REF: "https://rpc.example/key",
      }),
    ).toEqual(["POLYGON_AMOY_RPC_PRIMARY_SECRET_REF"]);
    const publishing = {
      ...GOOD,
      PURCHASE_RECEIPT_PUBLISHER_ENABLED: "true",
      RECEIPT_PUBLISHER_ADDRESS: "0x" + "1".repeat(40),
      RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "env:KEY",
    };
    expect(names(publishing)).toEqual(["RECEIPT_PUBLISHER_SIGNER_SECRET_REF"]);
    expect(
      names({
        ...publishing,
        RECEIPT_PUBLISHER_SIGNER_SECRET_REF: "age-file:/k.age",
      }),
    ).toEqual([]);
  });

  it("insists on the receipt settings when receipts are on, and on Amoy", () => {
    const on = { ...GOOD, PURCHASE_RECEIPTS_ENABLED: "true" };
    expect(names(on)).toEqual(
      expect.arrayContaining([
        "POLYGON_AMOY_RPC_PRIMARY_SECRET_REF",
        "RECORD_PSEUDONYM_SECRET",
        "RECEIPT_ADMIN_ADDRESS",
        "PURCHASE_RECEIPT_CONTRACT_ADDRESS",
      ]),
    );
    expect(names({ ...GOOD, POLYGON_AMOY_CHAIN_ID: "137" })).toEqual([
      "POLYGON_AMOY_CHAIN_ID",
    ]);
  });

  it("never prints a value", () => {
    const secret = "supersecretvalue123";
    try {
      assertProductionConfig({
        ...GOOD,
        APP_ORIGIN: `http://${secret}.example.org`,
      });
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });
});
