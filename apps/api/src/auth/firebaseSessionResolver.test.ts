import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createInMemoryPlayerRepository,
  type PlayerRepository,
} from "../players/repository.js";
import { createApiServer } from "../server.js";
import { createEligibilityPolicy } from "./eligibility.js";
import { createFirebaseSessionResolver } from "./firebaseSessionResolver.js";
import type { AuthService } from "./session.js";
import { createTestIssuer, TEST_PROJECT_ID } from "./test-helpers.js";
import { createFirebaseTokenVerifier } from "./tokens.js";
import { ActivityService } from "../modules/activities/service.js";
import { everyActivity } from "../modules/activities/testCatalogue.js";

describe("real sign-in on gameplay routes", () => {
  let server: Server;
  let baseUrl: string;
  let players: PlayerRepository;
  let mint: Awaited<ReturnType<typeof createTestIssuer>>["mint"];

  beforeEach(async () => {
    const issuer = await createTestIssuer();
    mint = issuer.mint;
    players = createInMemoryPlayerRepository();
    const playerAuth: AuthService = {
      verifier: createFirebaseTokenVerifier({
        projectId: TEST_PROJECT_ID,
        verifyIdToken: issuer.verifyIdToken,
      }),
      eligibility: createEligibilityPolicy({
        allowedDomains: ["college.edu"],
        allowlist: ["snow@college.edu"],
      }),
    };
    server = createApiServer({
      activities: new ActivityService(everyActivity),
      auth: createFirebaseSessionResolver({ auth: playerAuth, players }),
      playerAuth,
      players,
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
    headers: Record<string, string> = {},
    body?: unknown,
  ) {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers: {
        ...headers,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }

  const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

  it("uses the same player for /v1/me and gameplay routes", async () => {
    const token = await mint();
    const me = await call("GET", "/v1/me", bearer(token));
    expect(me.status).toBe(200);

    const activities = await call("GET", "/v1/activities", bearer(token));
    expect(activities.status).toBe(200);

    const completed = await call(
      "POST",
      "/v1/activities/snowfall_walk/complete",
      bearer(token),
      { idempotencyKey: "walk_key_1" },
    );
    expect(completed.status).toBe(201);
    expect(completed.body.data.event.playerId).toBe(me.body.data.player.id);

    const inventory = await call("GET", "/v1/inventory", bearer(token));
    expect(inventory.body.data.playerId).toBe(me.body.data.player.id);
  });

  it("creates the player on first gameplay request, once", async () => {
    const token = await mint();
    const inventory = await call("GET", "/v1/inventory", bearer(token));
    const me = await call("GET", "/v1/me", bearer(token));
    expect(inventory.body.data.playerId).toBe(me.body.data.player.id);
  });

  it("uses only verified staff claims for administrative APIs", async () => {
    const token = await mint({ frostbound_roles: ["moderator"] });
    const result = await call("GET", "/v1/admin/context", bearer(token));
    expect(result.status).toBe(200);
    expect(result.body.data.roles).toEqual(["moderator"]);

    const ordinaryToken = await mint({ frostbound_roles: ["owner"] });
    const forbidden = await call(
      "GET",
      "/v1/admin/context",
      bearer(ordinaryToken),
    );
    expect(forbidden.status).toBe(403);
  });

  it.each([
    ["no token", {}, 401, "UNAUTHENTICATED"],
    ["garbage token", { authorization: "Bearer nope" }, 401, "UNAUTHENTICATED"],
    [
      "dev-only header",
      { "x-dev-player-id": "player_hacker" },
      401,
      "UNAUTHENTICATED",
    ],
  ])("rejects %s on gameplay routes", async (_label, headers, status, code) => {
    const result = await call("GET", "/v1/activities", headers);
    expect(result.status).toBe(status);
    expect(result.body.error.code).toBe(code);
  });

  it("reports expired sessions on gameplay routes", async () => {
    const past = Math.floor(Date.now() / 1000) - 600;
    const token = await mint({}, { expiresAt: past });
    const result = await call("GET", "/v1/activities", bearer(token));
    expect(result.status).toBe(401);
    expect(result.body.error.code).toBe("SESSION_EXPIRED");
  });

  it("blocks ineligible and unverified participants", async () => {
    const offList = await mint({ email: "intruder@college.edu" });
    expect(
      (await call("GET", "/v1/activities", bearer(offList))).body.error.code,
    ).toBe("NOT_ELIGIBLE");

    const unverified = await mint({ email_verified: false });
    expect(
      (await call("GET", "/v1/activities", bearer(unverified))).body.error.code,
    ).toBe("EMAIL_NOT_VERIFIED");
  });

  it("blocks suspended accounts", async () => {
    const token = await mint();
    const me = await call("GET", "/v1/me", bearer(token));
    await players.update(
      me.body.data.player.id,
      { accountStatus: "suspended" },
      new Date().toISOString(),
    );
    const result = await call("GET", "/v1/activities", bearer(token));
    expect(result.status).toBe(403);
  });

  it("returns player-route validation errors as 400, not 500", async () => {
    const token = await mint();
    const result = await call(
      "POST",
      "/v1/onboarding/complete",
      bearer(token),
      { displayName: "x", avatarId: "avatar_01" },
    );
    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("gameplay routes without production auth", () => {
  it("still work with the dev resolver instead of returning 503", async () => {
    const server = createApiServer({});
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("no port");
    try {
      const response = await fetch(
        `http://127.0.0.1:${address.port}/v1/activities`,
        { headers: { "x-dev-player-id": "player_dev_1" } },
      );
      expect(response.status).toBe(200);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
