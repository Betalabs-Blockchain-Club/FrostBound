import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEligibilityPolicy } from "../auth/eligibility.js";
import { createTestIssuer, TEST_PROJECT_ID } from "../auth/test-helpers.js";
import { createFirebaseTokenVerifier } from "../auth/tokens.js";
import { createApiServer } from "../server.js";
import {
  createInMemoryPlayerRepository,
  type PlayerRepository,
} from "./repository.js";

const APP_ORIGIN = "http://localhost:5173";

describe("player profile and onboarding API", () => {
  let server: Server;
  let baseUrl: string;
  let players: PlayerRepository;
  let mint: Awaited<ReturnType<typeof createTestIssuer>>["mint"];

  beforeEach(async () => {
    const issuer = await createTestIssuer();
    mint = issuer.mint;
    players = createInMemoryPlayerRepository();
    server = createApiServer({
      playerAuth: {
        verifier: createFirebaseTokenVerifier({
          projectId: TEST_PROJECT_ID,
          verifyIdToken: issuer.verifyIdToken,
        }),
        eligibility: createEligibilityPolicy({
          allowedDomains: ["college.edu"],
          allowlist: ["snow@college.edu", "ice@college.edu"],
        }),
      },
      players,
      allowedOrigin: APP_ORIGIN,
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  async function call(
    method: string,
    path: string,
    options: {
      token?: string;
      body?: unknown;
      headers?: Record<string, string>;
    } = {},
  ) {
    const headers: Record<string, string> = { ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.body !== undefined)
      headers["content-type"] = "application/json";
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: response.headers,
      text,
      body: JSON.parse(text || "null"),
    };
  }

  const snow = () => mint();
  const ice = () => mint({ email: "ice@college.edu" }, { subject: "uid_ice" });
  const onboard = async (
    token: string,
    body: unknown = { displayName: "Snowfall", avatarId: "avatar_03" },
  ) => call("POST", "/v1/onboarding/complete", { token, body });

  it("creates the player once, even across concurrent and repeated calls", async () => {
    const token = await snow();
    const results = await Promise.all(
      Array.from({ length: 5 }, () => call("GET", "/v1/me", { token })),
    );
    const ids = new Set(results.map((result) => result.body.data.player.id));
    expect(ids.size).toBe(1);
    // A fresh token for the same auth UID (new session) restores the same player.
    const again = await call("GET", "/v1/me", { token: await snow() });
    expect(again.body.data.player.id).toBe([...ids][0]);
    expect(again.body.data.onboardingComplete).toBe(false);
  });

  it("never returns email or auth UID from /v1/me", async () => {
    const { text } = await call("GET", "/v1/me", { token: await snow() });
    expect(text).not.toContain("snow@college.edu");
    expect(text).not.toContain("uid_snow");
  });

  it("completes onboarding with an allowed name and avatar", async () => {
    const token = await snow();
    const result = await onboard(token, {
      displayName: "  Snow   Fall ",
      avatarId: "avatar_03",
    });
    expect(result.status).toBe(200);
    expect(result.body.data.onboardingComplete).toBe(true);
    expect(result.body.data.player).toMatchObject({
      displayName: "Snow Fall",
      avatarId: "avatar_03",
    });
  });

  it("treats repeated onboarding as a no-op", async () => {
    const token = await snow();
    const first = await onboard(token);
    const second = await onboard(token, {
      displayName: "Different",
      avatarId: "avatar_05",
    });
    expect(second.status).toBe(200);
    expect(second.body.data.player).toEqual(first.body.data.player);
  });

  it.each([
    [{ displayName: "ab", avatarId: "avatar_01" }, "displayName"],
    [{ displayName: "Admin", avatarId: "avatar_01" }, "displayName"],
    [{ displayName: "<script>", avatarId: "avatar_01" }, "displayName"],
    [{ displayName: "Snowfall", avatarId: "avatar_99" }, "avatarId"],
    [{ displayName: "Snowfall" }, "avatarId"],
    [
      { displayName: "Snowfall", avatarId: "avatar_01", isAdmin: true },
      "isAdmin",
    ],
  ])("rejects invalid onboarding body %j", async (body, field) => {
    const result = await onboard(await snow(), body);
    expect(result.status).toBe(400);
    expect(result.body.error).toMatchObject({
      code: "VALIDATION_ERROR",
      details: { field },
    });
  });

  it("rejects non-JSON bodies", async () => {
    const result = await call("POST", "/v1/onboarding/complete", {
      token: await snow(),
      headers: { "content-type": "text/plain" },
    });
    expect(result.status).toBe(415);
  });

  it("updates profile fields after onboarding only", async () => {
    const token = await snow();
    const early = await call("PATCH", "/v1/me/profile", {
      token,
      body: { avatarId: "avatar_02" },
    });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("ONBOARDING_REQUIRED");

    await onboard(token);
    const updated = await call("PATCH", "/v1/me/profile", {
      token,
      body: { avatarId: "avatar_02" },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.data.player).toMatchObject({
      displayName: "Snowfall",
      avatarId: "avatar_02",
    });

    const empty = await call("PATCH", "/v1/me/profile", { token, body: {} });
    expect(empty.status).toBe(400);
  });

  it("serves a public profile without email or wallet association", async () => {
    const snowToken = await snow();
    const me = await onboard(snowToken);
    const id = me.body.data.player.id;

    const result = await call("GET", `/v1/players/${id}/public`, {
      token: await ice(),
    });
    expect(result.status).toBe(200);
    expect(Object.keys(result.body.data).sort()).toEqual([
      "avatarId",
      "displayNameOrAlias",
      "id",
      "publicAchievements",
      "publicContributionSummary",
      "publicVisibility",
      "updatedAt",
    ]);
    expect(result.text).not.toMatch(/@|uid_|wallet|0x/i);
  });

  it("hides players who have not finished onboarding", async () => {
    const me = await call("GET", "/v1/me", { token: await snow() });
    const result = await call(
      "GET",
      `/v1/players/${me.body.data.player.id}/public`,
      { token: await ice() },
    );
    expect(result.status).toBe(404);
  });

  it("requires a session for public profiles", async () => {
    const result = await call("GET", "/v1/players/player_x/public");
    expect(result.status).toBe(401);
  });

  it("reports expired sessions so the client can sign out", async () => {
    const past = Math.floor(Date.now() / 1000) - 600;
    const result = await call("GET", "/v1/me", {
      token: await mint({}, { expiresAt: past }),
    });
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe("SESSION_EXPIRED");
  });

  it("blocks suspended accounts", async () => {
    const token = await snow();
    const me = await call("GET", "/v1/me", { token });
    // Simulates an admin suspension (admin tooling arrives in FB-27).
    await players.update(
      me.body.data.player.id,
      { accountStatus: "suspended" },
      new Date().toISOString(),
    );
    const result = await call("GET", "/v1/me", { token });
    expect(result.status).toBe(403);
    expect(result.body.error.code).toBe("ACCOUNT_UNAVAILABLE");
  });

  it("allows the configured app origin and no other", async () => {
    const allowed = await call("OPTIONS", "/v1/me", {
      headers: {
        origin: APP_ORIGIN,
        "access-control-request-method": "GET",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(allowed.status).toBe(204);
    expect(allowed.headers.get("access-control-allow-origin")).toBe(APP_ORIGIN);
    expect(allowed.headers.get("access-control-allow-headers")).toContain(
      "authorization",
    );
    expect(allowed.headers.get("access-control-allow-headers")).toContain(
      "content-type",
    );
    expect(allowed.headers.get("access-control-allow-methods")).toContain(
      "GET",
    );

    const other = await call("OPTIONS", "/v1/me", {
      headers: { origin: "https://evil.example.com" },
    });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});
