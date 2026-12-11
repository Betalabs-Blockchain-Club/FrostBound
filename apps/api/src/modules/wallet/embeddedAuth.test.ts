import { generateKeyPairSync } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { importSPKI, jwtVerify } from "jose";
import { createTestIssuer, TEST_PROJECT_ID } from "../../auth/test-helpers.js";
import { createEligibilityPolicy } from "../../auth/eligibility.js";
import { createFirebaseSessionResolver } from "../../auth/firebaseSessionResolver.js";
import { createFirebaseTokenVerifier } from "../../auth/tokens.js";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { EmbeddedWalletAuthService } from "./embeddedAuth.js";

function createSigningConfig() {
  const { privateKey, publicKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
  });
  return {
    privateKeyPem: privateKey
      .export({ type: "pkcs8", format: "pem" })
      .toString(),
    publicKeyPem: publicKey.export({ type: "spki", format: "pem" }).toString(),
  };
}

describe("Privy embedded-wallet authentication", () => {
  const servers: ReturnType<typeof createApiServer>[] = [];

  afterEach(async () => {
    await Promise.all(
      servers
        .splice(0)
        .map(
          (server) =>
            new Promise<void>((resolve, reject) =>
              server.close((error) => (error ? reject(error) : resolve())),
            ),
        ),
    );
  });

  async function listen(server: ReturnType<typeof createApiServer>) {
    servers.push(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind test server");
    return `http://127.0.0.1:${address.port}`;
  }

  it("issues short-lived player-bound JWTs and publishes public JWKS only", async () => {
    const { privateKeyPem, publicKeyPem } = createSigningConfig();
    const auth = new InMemorySessionResolver();
    auth.registerSession("eligible", {
      playerId: "player_eligible",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    auth.registerSession("ineligible", {
      playerId: "player_ineligible",
      eligibilityStatus: "ineligible",
      accountStatus: "active",
      roles: [],
    });
    const embeddedAuth = new EmbeddedWalletAuthService(
      {
        privateKeyPem,
        issuer: "https://api.frostbound.test",
        audience: "frostbound-embedded-wallet",
      },
      () => new Date("2026-12-11T00:00:00.000Z"),
    );
    const server = createApiServer({ auth, embeddedWalletAuth: embeddedAuth });
    const baseUrl = await listen(server);

    const response = await fetch(`${baseUrl}/v1/wallet/embedded-auth`, {
      method: "POST",
      headers: { authorization: "Bearer eligible" },
    });
    expect(response.status).toBe(200);
    const tokenBody = (await response.json()).data as {
      token: string;
      expiresAt: string;
    };
    const publicKey = await importSPKI(publicKeyPem, "RS256");
    const verified = await jwtVerify(tokenBody.token, publicKey, {
      issuer: "https://api.frostbound.test",
      audience: "frostbound-embedded-wallet",
      currentDate: new Date("2026-12-11T00:00:00.000Z"),
    });
    expect(verified.payload.sub).toBe("player_eligible");
    expect(verified.payload.exp! - verified.payload.iat!).toBe(300);
    expect(verified.payload).not.toHaveProperty("email");
    expect(tokenBody.expiresAt).toBe("2026-12-11T00:05:00.000Z");

    const jwksResponse = await fetch(
      `${baseUrl}/.well-known/frostbound-wallet-jwks.json`,
    );
    const jwks = (await jwksResponse.json()) as {
      keys: Record<string, unknown>[];
    };
    expect(jwksResponse.status).toBe(200);
    expect(jwks).toHaveProperty("keys");
    expect(jwks.keys[0]).toMatchObject({ alg: "RS256", use: "sig" });
    for (const field of ["d", "p", "q", "dp", "dq", "qi", "oth"]) {
      expect(jwks.keys[0]).not.toHaveProperty(field);
    }

    const denied = await fetch(`${baseUrl}/v1/wallet/embedded-auth`, {
      method: "POST",
      headers: { authorization: "Bearer ineligible" },
    });
    expect(denied.status).toBe(403);

    const unauthenticated = await fetch(`${baseUrl}/v1/wallet/embedded-auth`, {
      method: "POST",
    });
    expect(unauthenticated.status).toBe(401);
  });

  it("uses a verified Firebase session to issue a Privy JWT for the same player", async () => {
    const firebase = await createTestIssuer();
    const { privateKeyPem, publicKeyPem } = createSigningConfig();
    const playerAuth = {
      verifier: createFirebaseTokenVerifier({
        projectId: TEST_PROJECT_ID,
        keys: firebase.keys,
      }),
      eligibility: createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: ["snow@college.edu"],
      }),
    };
    const players = createInMemoryPlayerRepository();
    const embeddedAuth = new EmbeddedWalletAuthService({
      privateKeyPem,
      issuer: "https://api.frostbound.test",
      audience: "frostbound-embedded-wallet",
    });
    const server = createApiServer({
      auth: createFirebaseSessionResolver({ auth: playerAuth, players }),
      playerAuth,
      players,
      embeddedWalletAuth: embeddedAuth,
    });
    const baseUrl = await listen(server);
    const authorization = `Bearer ${await firebase.mint()}`;

    const meResponse = await fetch(`${baseUrl}/v1/me`, {
      headers: { authorization },
    });
    expect(meResponse.status).toBe(200);
    const me = (await meResponse.json()).data as {
      player: { id: string };
    };

    const tokenResponse = await fetch(`${baseUrl}/v1/wallet/embedded-auth`, {
      method: "POST",
      headers: { authorization },
    });
    expect(tokenResponse.status).toBe(200);
    const tokenBody = (await tokenResponse.json()).data as { token: string };
    const verified = await jwtVerify(
      tokenBody.token,
      await importSPKI(publicKeyPem, "RS256"),
      {
        issuer: "https://api.frostbound.test",
        audience: "frostbound-embedded-wallet",
      },
    );

    expect(verified.payload.sub).toBe(me.player.id);
  });

  it("fails closed when the provider-auth signing key is not configured", async () => {
    const server = createApiServer();
    const baseUrl = await listen(server);
    const response = await fetch(`${baseUrl}/v1/wallet/embedded-auth`, {
      method: "POST",
    });
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "EMBEDDED_WALLET_AUTH_UNAVAILABLE" },
    });
  });
});
