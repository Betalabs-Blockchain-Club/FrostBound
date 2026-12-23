/** Two real signed tokens through the production verifier and resolver. */
import type { AddressInfo } from "node:net";
import { generateKeyPair, jwtVerify, SignJWT } from "jose";
import { describe, expect, it } from "vitest";
import { createEligibilityPolicy } from "../../auth/eligibility.js";
import { createFirebaseSessionResolver } from "../../auth/firebaseSessionResolver.js";
import { createFirebaseTokenVerifier } from "../../auth/tokens.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";

describe("stage changes with real tokens", () => {
  it("lets only the verified admin claim change the live stage", async () => {
    const keys = await generateKeyPair("RS256");
    const forger = await generateKeyPair("RS256");
    const sign = (
      who: string,
      claims: Record<string, unknown> = {},
      key = keys.privateKey,
    ) =>
      new SignJWT({
        email: `${who}@college.edu`,
        email_verified: true,
        firebase: { sign_in_provider: "google.com" },
        ...claims,
      })
        .setProtectedHeader({ alg: "RS256" })
        .setSubject(who)
        .setIssuer("https://securetoken.google.com/p")
        .setAudience("p")
        .setIssuedAt()
        .setExpirationTime("5m")
        .sign(key);
    const playerAuth = {
      verifier: createFirebaseTokenVerifier({
        projectId: "p",
        verifyIdToken: async (token) => {
          const { payload } = await jwtVerify(token, keys.publicKey, {
            audience: "p",
          });
          return { ...payload, uid: payload.sub! };
        },
      }),
      eligibility: createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: ["boss@college.edu", "kid@college.edu"],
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
    const put = async (token: string | null, value: unknown) =>
      (
        await fetch(`${base}/v1/admin/game/stage`, {
          method: "PUT",
          headers: {
            "content-type": "application/json",
            "x-frostbound-roles": "admin",
            ...(token ? { authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            value,
            reason: "test",
            roles: ["admin"],
            frostbound_roles: ["admin"],
          }),
        })
      ).status;
    const stage = async (token: string) =>
      (
        (await (
          await fetch(`${base}/v1/community/level`, {
            headers: { authorization: `Bearer ${token}` },
          })
        ).json()) as { data: { currentStage: number } }
      ).data.currentStage;

    const admin = await sign("boss", { frostbound_roles: ["admin"] });
    const player = await sign("kid");
    const moderator = await sign("boss", { frostbound_roles: ["moderator"] });
    const forged = await sign(
      "kid",
      { frostbound_roles: ["admin"] },
      forger.privateKey,
    );

    expect(await put(null, { stage: 4 })).toBe(401);
    expect(await put(forged, { stage: 4 })).toBe(401);
    expect(await put(player, { stage: 4 })).toBe(403);
    expect(await put(player, null)).toBe(403);
    expect(await put(moderator, { stage: 4 })).toBe(403);
    expect(await stage(player)).toBe(1);

    expect(await put(admin, { stage: 3 })).toBe(200);
    expect(await stage(player)).toBe(3);
    expect(await stage(admin)).toBe(3);
    expect(await put(admin, null)).toBe(200);
    expect(await stage(player)).toBe(1);
    server.close();
  });
});
