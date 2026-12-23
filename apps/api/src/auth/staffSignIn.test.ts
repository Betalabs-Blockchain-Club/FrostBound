/**
 * Regression: a signed-in administrator got 401 on /v1/me because the
 * revocation check needs service-account credentials the API did not have, and
 * every failure of that lookup was reported as a bad token.
 */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createInMemoryPlayerRepository } from "../players/repository.js";
import { createApiServer } from "../server.js";
import { loadAuthServiceFromEnv } from "./config.js";
import { createFirebaseSessionResolver } from "./firebaseSessionResolver.js";
import { createTestIssuer, TEST_PROJECT_ID } from "./test-helpers.js";
import { createFirebaseTokenVerifier, type VerifyIdToken } from "./tokens.js";

const issuer = await createTestIssuer();
const eligibility = loadAuthServiceFromEnv(
  {
    AUTH_FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
    AUTH_ALLOWED_EMAIL_DOMAINS: "college.edu",
    AUTH_ALLOWLIST_PATH: "list",
  },
  () => "admin@college.edu\nplayer@college.edu\n",
)!.eligibility;

/** The Admin SDK as it behaves with a project id and no credentials. */
const withoutCredentials: VerifyIdToken = async (token, checkRevoked) => {
  if (checkRevoked)
    throw Object.assign(new Error("no credentials"), {
      code: "app/invalid-credential",
    });
  return issuer.verifyIdToken(token);
};

async function start(production: boolean) {
  const auth = {
    verifier: createFirebaseTokenVerifier({
      projectId: TEST_PROJECT_ID,
      production,
      adminEmails: ["admin@college.edu"],
      verifyIdToken: withoutCredentials,
    }),
    eligibility,
  };
  const players = createInMemoryPlayerRepository();
  const server = createApiServer({
    playerAuth: auth,
    players,
    auth: createFirebaseSessionResolver({ auth, players }),
  });
  await server.ready;
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const me = async (token?: string) => {
    const response = await fetch(`${base}/v1/me`, {
      headers: token ? { authorization: `Bearer ${token}` } : {},
    });
    const body = (await response.json()) as { error?: { code: string } };
    return { status: response.status, code: body.error?.code };
  };
  return { server, me };
}

const admin = () =>
  issuer.mint({ email: "admin@college.edu", frostbound_roles: ["admin"] });
const player = () => issuer.mint({ email: "player@college.edu" });

describe("/v1/me for a signed-in administrator without Admin SDK credentials", () => {
  let dev: Awaited<ReturnType<typeof start>>;
  let prod: Awaited<ReturnType<typeof start>>;
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  beforeAll(async () => {
    dev = await start(false);
    prod = await start(true);
  });
  afterAll(() => {
    dev.server.close();
    prod.server.close();
    warn.mockRestore();
  });

  it("answers 200 outside production", async () => {
    expect(await dev.me(await admin())).toEqual({ status: 200 });
  });

  it("answers 200 for an ordinary player either way", async () => {
    expect((await dev.me(await player())).status).toBe(200);
    expect((await prod.me(await player())).status).toBe(200);
  });

  it("stays closed for the administrator in production", async () => {
    expect(await prod.me(await admin())).toEqual({
      status: 401,
      code: "UNAUTHENTICATED",
    });
  });

  it("rejects a missing, expired or foreign-project token", async () => {
    expect(await dev.me()).toEqual({ status: 401, code: "UNAUTHENTICATED" });
    expect(
      await dev.me(
        await issuer.mint(
          { email: "player@college.edu" },
          { expiresAt: Math.floor(Date.now() / 1000) - 3600 },
        ),
      ),
    ).toEqual({ status: 401, code: "SESSION_EXPIRED" });
    expect(
      await dev.me(
        await issuer.mint(
          { email: "player@college.edu" },
          { audience: "another-project" },
        ),
      ),
    ).toEqual({ status: 401, code: "UNAUTHENTICATED" });
  });
});
