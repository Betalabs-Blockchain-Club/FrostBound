/** The institutional admin gets admin; nobody else does, whatever they claim. */
import type { AddressInfo } from "node:net";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createEligibilityPolicy } from "./eligibility.js";
import { createFirebaseSessionResolver } from "./firebaseSessionResolver.js";
import { loadAuthServiceFromEnv } from "./config.js";
import { createFirebaseTokenVerifier } from "./tokens.js";
import { provisionAdmin, ProvisioningError } from "./provisioning.js";
import { createInMemoryPlayerRepository } from "../players/repository.js";
import { createApiServer } from "../server.js";

const ADMIN = "admin@iiitkottayam.ac.in";
const DOMAIN = "iiitkottayam.ac.in";

async function world() {
  const keys = await generateKeyPair("RS256");
  const sign = (
    uid: string,
    email: string,
    claims: Record<string, unknown> = {},
    verified = true,
  ) =>
    new SignJWT({
      email,
      email_verified: verified,
      firebase: { sign_in_provider: "google.com" },
      ...claims,
    })
      .setProtectedHeader({ alg: "RS256" })
      .setSubject(uid)
      .setIssuer("https://securetoken.google.com/p")
      .setAudience("p")
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(keys.privateKey);
  const start = async () => {
    const playerAuth = {
      verifier: createFirebaseTokenVerifier({
        projectId: "p",
        adminEmails: [ADMIN],
        verifyIdToken: async (token) => {
          const { payload } = await jwtVerify(token, keys.publicKey, {
            audience: "p",
          });
          return { ...payload, uid: payload.sub! };
        },
      }),
      eligibility: createEligibilityPolicy({
        allowedDomains: [DOMAIN],
        allowlist: [ADMIN, `kid@${DOMAIN}`, `other@${DOMAIN}`],
      }),
    };
    const players = createInMemoryPlayerRepository();
    const server = createApiServer({
      playerAuth,
      players,
      auth: createFirebaseSessionResolver({ auth: playerAuth, players }),
    });
    await server.ready;
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const context = async (token: string | null) => {
      const response = await fetch(`${base}/v1/admin/context`, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      return {
        status: response.status,
        roles: ((await response.json()) as { data?: { roles: string[] } }).data
          ?.roles,
      };
    };
    return { context, close: () => void server.close() };
  };
  return { sign, start };
}

describe("administrator access", () => {
  it("gives admin to the verified institutional account only", async () => {
    const { sign, start } = await world();
    const server = await start();
    const claim = { frostbound_roles: ["admin"] };

    const admin = await sign("u-admin", ADMIN, claim);
    expect(await server.context(admin)).toEqual({
      status: 200,
      roles: ["admin"],
    });
    // Case in the address does not matter; the verified address does.
    const shouty = await sign("u-admin", ADMIN.toUpperCase(), claim);
    expect((await server.context(shouty)).status).toBe(200);

    // An ordinary player, and nobody at all, get no admin access.
    expect(
      (await server.context(await sign("u-kid", `kid@${DOMAIN}`))).status,
    ).toBe(403);
    expect((await server.context(null)).status).toBe(401);
    // A claim on any other account is ignored, even a verified allowed one.
    expect(
      (await server.context(await sign("u-other", `other@${DOMAIN}`, claim)))
        .status,
    ).toBe(403);
    // The admin's own address without the claim is just a player.
    expect((await server.context(await sign("u-admin", ADMIN))).status).toBe(
      403,
    );
    // And the address unverified, even with the claim, is refused.
    expect(
      (await server.context(await sign("u-admin", ADMIN, claim, false))).status,
    ).toBe(403);
    // Another staff role is untouched by the admin list.
    const moderator = await sign("u-kid", `kid@${DOMAIN}`, {
      frostbound_roles: ["moderator"],
    });
    expect((await server.context(moderator)).roles).toContain("moderator");
    server.close();
  });

  it("keeps the role across logins and restarts, because it lives in the token", async () => {
    const { sign, start } = await world();
    const claim = { frostbound_roles: ["admin"] };
    const first = await start();
    const loginOne = await sign("u-admin", ADMIN, claim);
    expect((await first.context(loginOne)).status).toBe(200);
    first.close();
    // A brand new server and a brand new login: nothing was stored, nothing is lost.
    const second = await start();
    const loginTwo = await sign("u-admin", ADMIN, claim);
    expect((await second.context(loginTwo)).status).toBe(200);
    expect((await second.context(loginOne)).status).toBe(200);
    second.close();
  });

  it("reads the admin list from AUTH_ADMIN_EMAILS and rejects nonsense", () => {
    const env = {
      AUTH_FIREBASE_PROJECT_ID: "p",
      AUTH_ALLOWED_EMAIL_DOMAINS: DOMAIN,
      AUTH_ALLOWLIST_PATH: "/x",
      AUTH_ADMIN_EMAILS: ` ${ADMIN.toUpperCase()} `,
    };
    const read = () => "";
    expect(loadAuthServiceFromEnv(env, read)).toBeDefined();
    expect(() =>
      loadAuthServiceFromEnv(
        { ...env, AUTH_ADMIN_EMAILS: "not-an-email" },
        read,
      ),
    ).toThrow(/AUTH_ADMIN_EMAILS/);
  });
});

describe("granting the admin claim", () => {
  const user = (over: Record<string, unknown> = {}) => ({
    uid: "uid-1",
    email: ADMIN,
    emailVerified: true,
    disabled: false,
    providerData: [{ providerId: "google.com" }],
    customClaims: { other: 1 } as Record<string, unknown> | undefined,
    ...over,
  });
  const fake = (
    found: ReturnType<typeof user> | "missing" | "no-credentials",
  ) => {
    const sets: [string, Record<string, unknown>][] = [];
    return {
      sets,
      auth: {
        getUserByEmail: async () => {
          if (found === "missing")
            throw Object.assign(new Error("x"), {
              code: "auth/user-not-found",
            });
          if (found === "no-credentials")
            throw Object.assign(new Error("x"), {
              code: "app/invalid-credential",
            });
          return found;
        },
        setCustomUserClaims: async (
          uid: string,
          claims: Record<string, unknown>,
        ) => {
          sets.push([uid, claims]);
        },
      },
    };
  };
  const base = { allowedAdminEmails: [ADMIN] };
  const NOW = () => new Date("2026-12-16T00:00:00Z");

  it("does nothing on a dry run and sets only the role when applied", async () => {
    const dry = fake(user());
    const preview = await provisionAdmin({
      ...base,
      auth: dry.auth,
      email: ADMIN,
      apply: false,
      now: NOW,
    });
    expect(preview.applied).toBe(false);
    expect(dry.sets).toEqual([]);

    const live = fake(user());
    const done = await provisionAdmin({
      ...base,
      auth: live.auth,
      email: ADMIN,
      apply: true,
      now: NOW,
    });
    expect(done.applied).toBe(true);
    // Other claims are kept; only the role is added; one user is touched.
    expect(live.sets).toEqual([
      ["uid-1", { other: 1, frostbound_roles: ["admin"] }],
    ]);
    expect(done.audit).toEqual({
      action: "grant_admin_claim",
      target: ADMIN,
      timestamp: "2026-12-16T00:00:00.000Z",
      applied: true,
    });
  });

  it("is idempotent", async () => {
    const f = fake(user({ customClaims: { frostbound_roles: ["admin"] } }));
    const result = await provisionAdmin({
      ...base,
      auth: f.auth,
      email: ADMIN,
      apply: true,
    });
    expect(result.alreadyAdmin).toBe(true);
    expect(f.sets).toEqual([]);
  });

  it("refuses anyone outside AUTH_ADMIN_EMAILS, and unverified, disabled or non-Google accounts", async () => {
    const f = fake(user());
    await expect(
      provisionAdmin({
        ...base,
        auth: f.auth,
        email: `kid@${DOMAIN}`,
        apply: true,
      }),
    ).rejects.toThrow(/not in AUTH_ADMIN_EMAILS/);
    for (const bad of [
      user({ emailVerified: false }),
      user({ disabled: true }),
      user({ providerData: [{ providerId: "password" }] }),
      user({ email: `kid@${DOMAIN}` }),
    ]) {
      const g = fake(bad);
      await expect(
        provisionAdmin({ ...base, auth: g.auth, email: ADMIN, apply: true }),
      ).rejects.toBeInstanceOf(ProvisioningError);
      expect(g.sets).toEqual([]);
    }
    await expect(
      provisionAdmin({
        ...base,
        auth: fake("missing").auth,
        email: ADMIN,
        apply: true,
      }),
    ).rejects.toThrow(/sign in with Google once/);
    // A credential problem is reported as one, not as a missing user.
    const failure = provisionAdmin({
      ...base,
      auth: fake("no-credentials").auth,
      email: ADMIN,
      apply: true,
    });
    await expect(failure).rejects.toThrow(
      /Could not query Firebase Auth \(app\/invalid-credential\)/,
    );
    await expect(failure).rejects.not.toThrow(/sign in with Google/);
  });
});
