/** Who gets in with a Google token, and what they may then do. */
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createInMemoryPlayerRepository } from "../players/repository.js";
import { createApiServer } from "../server.js";
import { loadAuthServiceFromEnv } from "./config.js";
import { createFirebaseSessionResolver } from "./firebaseSessionResolver.js";
import { createTestIssuer, TEST_PROJECT_ID } from "./test-helpers.js";
import { createFirebaseTokenVerifier } from "./tokens.js";

const issuer = await createTestIssuer();
const auth = {
  verifier: createFirebaseTokenVerifier({
    projectId: TEST_PROJECT_ID,
    verifyIdToken: issuer.verifyIdToken,
  }),
  eligibility: loadAuthServiceFromEnv(
    {
      AUTH_FIREBASE_PROJECT_ID: TEST_PROJECT_ID,
      AUTH_ALLOWED_EMAIL_DOMAINS: "college.edu,gmail.com",
      AUTH_ALLOWLIST_PATH: "list",
    },
    () => "student@college.edu\nguest@gmail.com\nother@outlook.com\n",
  )!.eligibility,
};
const players = createInMemoryPlayerRepository();
const server = createApiServer({
  playerAuth: auth,
  players,
  auth: createFirebaseSessionResolver({ auth, players }),
});
let base = "";

beforeAll(async () => {
  await server.ready;
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

const get = async (email: string, path: string, claims = {}, uid = email) => {
  const token = await issuer.mint(
    { email, ...claims },
    { subject: uid.slice(0, 120) },
  );
  const response = await fetch(base + path, {
    headers: { authorization: `Bearer ${token}` },
  });
  const body = (await response.json()) as {
    data?: { player?: { id: string } };
    error?: { code: string };
  };
  return { status: response.status, ...body };
};

describe("Google sign-in eligibility", () => {
  it.each(["student@college.edu", "Guest@Gmail.com"])(
    "admits the listed account %s",
    async (email) => {
      expect((await get(email, "/v1/me")).status).toBe(200);
    },
  );

  it.each([
    ["an unlisted Gmail account", "stranger@gmail.com"],
    ["an allowed domain not on the list", "nobody@college.edu"],
    ["a listed address on another domain", "other@outlook.com"],
  ])("refuses %s", async (_, email) => {
    const result = await get(email, "/v1/me");
    expect([result.status, result.error?.code]).toEqual([403, "NOT_ELIGIBLE"]);
    // Refused before any player is looked up or created.
    expect(
      (await players.listEligible!()).map((p) => p.collegeEmail),
    ).not.toContain(email);
  });

  it("refuses an unverified email", async () => {
    const result = await get("student@college.edu", "/v1/me", {
      email_verified: false,
    });
    expect(result.error?.code).toBe("EMAIL_NOT_VERIFIED");
  });

  it("refuses every other sign-in method", async () => {
    for (const provider of ["password", "emailLink", "anonymous", undefined]) {
      const result = await get("student@college.edu", "/v1/me", {
        firebase: { sign_in_provider: provider },
      });
      expect(result.status).toBe(401);
    }
  });

  it("gives admin access to the claim, never to an address", async () => {
    const admin = { frostbound_roles: ["admin"] };
    for (const path of ["/v1/admin/game", "/v1/admin/context"]) {
      expect((await get("student@college.edu", path)).status).toBe(403);
      expect((await get("student@college.edu", path, admin)).status).toBe(200);
    }
  });

  it("keeps one player per uid and never makes a second for an email", async () => {
    const first = await get("guest@gmail.com", "/v1/me");
    const again = await get("guest@gmail.com", "/v1/me");
    expect(again.data?.player?.id).toBe(first.data?.player?.id);
    const other = await get("guest@gmail.com", "/v1/me", {}, "another-uid");
    expect([other.status, other.error?.code]).toEqual([
      403,
      "ACCOUNT_UNAVAILABLE",
    ]);
  });
});

describe("Admin SDK verification", () => {
  it("rejects garbage and unsigned tokens", async () => {
    const verifier = createFirebaseTokenVerifier({
      projectId: TEST_PROJECT_ID,
    });
    const unsigned = [{ alg: "none" }, { sub: "x" }]
      .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
      .join(".");
    for (const token of ["nonsense", `${unsigned}.`])
      await expect(verifier.verify(token)).rejects.toMatchObject({
        failure: "invalid",
      });
  });
});
