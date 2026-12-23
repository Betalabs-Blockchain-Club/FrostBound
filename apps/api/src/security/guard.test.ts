/**
 * Regression tests for the findings in SECURITY_AUDIT_REPORT.md: abuse limits,
 * response headers, the fail-closed sign-in fallback and staff token checks.
 */
import type { AddressInfo } from "node:net";
import { describe, expect, it, vi } from "vitest";
import { createFirebaseTokenVerifier } from "../auth/tokens.js";
import { createRuntimePool } from "../db/pool.js";
import {
  DENY_ALL_RESOLVER,
  InMemorySessionResolver,
  devHeaderAuthAllowed,
} from "../middleware/auth.js";
import { createApiServer } from "../server.js";
import { MAX_URL_LENGTH, clientIp, createGuard } from "./guard.js";
import { FailureThrottle, RateLimiter } from "./rateLimit.js";

async function open(
  options: Parameters<typeof createApiServer>[0] = {},
): Promise<{ base: string; close: () => Promise<void> }> {
  const server = createApiServer(options);
  await server.ready;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

describe("rate limiter", () => {
  it("lets a burst through, then refuses and refills over time", () => {
    let t = 0;
    const limiter = new RateLimiter(3, 60_000, () => t);
    expect([1, 2, 3].map(() => limiter.take("a").ok)).toEqual([
      true,
      true,
      true,
    ]);
    const refused = limiter.take("a");
    expect(refused.ok).toBe(false);
    expect(refused.ok === false && refused.retryAfter).toBeGreaterThan(0);
    // Other callers are not affected.
    expect(limiter.take("b").ok).toBe(true);
    t += 20_000;
    expect(limiter.take("a").ok).toBe(true);
  });

  it("never remembers more addresses than its bound", () => {
    const limiter = new RateLimiter(5, 60_000, () => 0, 100);
    for (let i = 0; i < 1000; i++) limiter.take(`ip-${i}`);
    expect(limiter.size).toBeLessThanOrEqual(100);
  });
});

describe("failed sign-in throttle", () => {
  it("blocks after the threshold and doubles the wait on each repeat", () => {
    let t = 1_000;
    const throttle = new FailureThrottle(3, 600_000, 30_000, 900_000, () => t);
    for (let i = 0; i < 2; i++) throttle.fail("ip");
    expect(throttle.blockedFor("ip")).toBe(0);
    throttle.fail("ip");
    expect(throttle.blockedFor("ip")).toBe(30);
    // Failures during a block do not extend it, and other addresses are free.
    throttle.fail("ip");
    expect(throttle.blockedFor("ip")).toBe(30);
    expect(throttle.blockedFor("other")).toBe(0);
    t += 31_000;
    expect(throttle.blockedFor("ip")).toBe(0);
    for (let i = 0; i < 3; i++) throttle.fail("ip");
    expect(throttle.blockedFor("ip")).toBe(60);
  });

  it("caps the wait", () => {
    let t = 0;
    const throttle = new FailureThrottle(1, 600_000, 30_000, 120_000, () => t);
    for (let i = 0; i < 8; i++) {
      throttle.fail("ip");
      t += throttle.blockedFor("ip") * 1000 + 1;
    }
    throttle.fail("ip");
    expect(throttle.blockedFor("ip")).toBeLessThanOrEqual(120);
  });
});

describe("client address", () => {
  const request = (remote: string, forwarded?: string) =>
    ({
      socket: { remoteAddress: remote },
      headers: forwarded ? { "x-forwarded-for": forwarded } : {},
    }) as never;

  it("ignores X-Forwarded-For unless proxies are trusted", () => {
    expect(clientIp(request("1.2.3.4", "9.9.9.9"), 0)).toBe("1.2.3.4");
  });

  it("believes only what the trusted proxy appended", () => {
    // The client claims 6.6.6.6; the one proxy we trust saw 7.7.7.7.
    expect(clientIp(request("10.0.0.1", "6.6.6.6, 7.7.7.7"), 1)).toBe(
      "7.7.7.7",
    );
    expect(clientIp(request("10.0.0.1", "garbage<script>"), 1)).toBe(
      "10.0.0.1",
    );
  });
});

describe("the running server", () => {
  it("sends security headers, with HSTS only when it is behind TLS", async () => {
    const plain = await open();
    const reply = await fetch(`${plain.base}/health`);
    expect(reply.headers.get("x-content-type-options")).toBe("nosniff");
    expect(reply.headers.get("x-frame-options")).toBe("DENY");
    expect(reply.headers.get("referrer-policy")).toBe("no-referrer");
    expect(reply.headers.get("content-security-policy")).toContain(
      "default-src 'none'",
    );
    expect(reply.headers.get("cross-origin-resource-policy")).toBe("same-site");
    expect(reply.headers.get("cache-control")).toBe("no-store");
    expect(reply.headers.get("strict-transport-security")).toBeNull();
    await plain.close();

    const tls = await open({ env: { NODE_ENV: "production" } });
    const secure = await fetch(`${tls.base}/health`);
    expect(secure.headers.get("strict-transport-security")).toContain(
      "max-age=",
    );
    await tls.close();
  });

  it("refuses a flood from one address, with Retry-After", async () => {
    const api = await open({ security: { ipPerMinute: 5 } });
    const statuses: number[] = [];
    let retryAfter: string | null = null;
    for (let i = 0; i < 9; i++) {
      const reply = await fetch(`${api.base}/health`);
      statuses.push(reply.status);
      if (reply.status === 429) retryAfter = reply.headers.get("retry-after");
    }
    expect(statuses.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
    expect(statuses.slice(5).every((s) => s === 429)).toBe(true);
    expect(Number(retryAfter)).toBeGreaterThan(0);
    await api.close();
  });

  it("holds the public, heavier reads to a tighter limit", async () => {
    const api = await open({ security: { publicReadsPerMinute: 3 } });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++)
      codes.push((await fetch(`${api.base}/v1/leaderboards`)).status);
    expect(codes.filter((c) => c === 429).length).toBeGreaterThanOrEqual(2);
    // Other routes are not slowed by it.
    expect((await fetch(`${api.base}/health`)).status).toBe(200);
    await api.close();
  });

  it("slows an address that keeps failing to sign in, then recovers", async () => {
    const resolver = new InMemorySessionResolver();
    resolver.registerSession("good", {
      playerId: "p1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    const api = await open({
      auth: resolver,
      security: { authFailureThreshold: 4 },
    });
    const bad = { headers: { authorization: "Bearer wrong" } };
    const seen: number[] = [];
    for (let i = 0; i < 7; i++)
      seen.push((await fetch(`${api.base}/v1/inventory`, bad)).status);
    expect(seen.slice(0, 4)).toEqual([401, 401, 401, 401]);
    expect(seen.slice(4).every((s) => s === 429)).toBe(true);
    // Even a valid token from the blocked address waits: nothing can be
    // brute-forced by interleaving a good guess.
    const blocked = await fetch(`${api.base}/v1/inventory`, {
      headers: { authorization: "Bearer good" },
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).not.toBeNull();
    await api.close();
  });

  it("limits what one signed-in player can change per minute", async () => {
    const resolver = new InMemorySessionResolver();
    resolver.registerSession("t", {
      playerId: "p1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    const api = await open({
      auth: resolver,
      security: { userWritesPerMinute: 3 },
    });
    const post = () =>
      fetch(`${api.base}/v1/tree/contributions`, {
        method: "POST",
        headers: {
          authorization: "Bearer t",
          "content-type": "application/json",
        },
        body: "{}",
      }).then((r) => r.status);
    const codes = [await post(), await post(), await post(), await post()];
    expect(codes[3]).toBe(429);
    expect(codes.slice(0, 3)).not.toContain(429);
    await api.close();
  });

  it("answers an over-long address with 414 and no work", async () => {
    const api = await open();
    const reply = await fetch(
      `${api.base}/v1/leaderboards?x=${"a".repeat(MAX_URL_LENGTH)}`,
    );
    expect(reply.status).toBe(414);
    await api.close();
  });

  it("rejects an oversized body", async () => {
    const resolver = new InMemorySessionResolver();
    resolver.registerSession("t", {
      playerId: "p1",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: [],
    });
    const api = await open({ auth: resolver });
    const reply = await fetch(`${api.base}/v1/tree/contributions`, {
      method: "POST",
      headers: {
        authorization: "Bearer t",
        "content-type": "application/json",
      },
      body: JSON.stringify({ pad: "x".repeat(70 * 1024) }),
    });
    expect(reply.status).toBe(413);
    await api.close();
  });

  it("never returns internals for an unexpected failure", async () => {
    const api = await open();
    const reply = await fetch(`${api.base}/v1/does-not-exist`);
    expect(reply.status).toBe(404);
    const text = await reply.text();
    expect(text).not.toMatch(/at \w+.*\.(ts|js):\d+|node_modules|stack/i);
    await api.close();
  });
});

describe("in-flight limits", () => {
  it("caps simultaneous requests from one address and in total", async () => {
    const guard = createGuard({ maxInFlight: 3, maxInFlightPerIp: 2 });
    const request = (ip: string) =>
      ({
        socket: { remoteAddress: ip },
        headers: {},
        url: "/health",
        method: "GET",
      }) as never;
    const response = { setHeader: () => {} } as never;
    const a = await guard.admit(request("1.1.1.1"), response);
    await guard.admit(request("1.1.1.1"), response);
    await expect(guard.admit(request("1.1.1.1"), response)).rejects.toThrow(
      /busy/i,
    );
    await guard.admit(request("2.2.2.2"), response);
    // The total of 3 is now reached.
    await expect(guard.admit(request("3.3.3.3"), response)).rejects.toThrow(
      /busy/i,
    );
    a.release();
    a.release(); // releasing twice must not free a second slot
    await expect(
      guard.admit(request("3.3.3.3"), response),
    ).resolves.toBeDefined();
    await expect(guard.admit(request("4.4.4.4"), response)).rejects.toThrow(
      /busy/i,
    );
  });
});

describe("the stand-in sign-in", () => {
  it("is available only to tests and to a developer who asked for it", () => {
    expect(devHeaderAuthAllowed({ NODE_ENV: "production" })).toBe(false);
    expect(
      devHeaderAuthAllowed({ NODE_ENV: "production", ALLOW_DEV_AUTH: "true" }),
    ).toBe(false);
    // An unset or mistyped NODE_ENV no longer opens it.
    expect(devHeaderAuthAllowed({})).toBe(false);
    expect(devHeaderAuthAllowed({ NODE_ENV: "prod" })).toBe(false);
    expect(devHeaderAuthAllowed({ NODE_ENV: "staging" })).toBe(false);
    expect(devHeaderAuthAllowed({ NODE_ENV: "test" })).toBe(true);
    expect(devHeaderAuthAllowed({ NODE_ENV: "development" })).toBe(true);
    expect(devHeaderAuthAllowed({ ALLOW_DEV_AUTH: "true" })).toBe(true);
  });

  it("refuses to act as another player when switched off", async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "staging";
    try {
      const resolver = new InMemorySessionResolver();
      const found = await resolver.resolve({
        headers: { "x-dev-player-id": "victim-123" },
      } as never);
      expect(found).toBeNull();
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it("has a resolver that refuses everyone, for a server with no sign-in", async () => {
    const api = await open({ auth: DENY_ALL_RESOLVER });
    const reply = await fetch(`${api.base}/v1/inventory`, {
      headers: { "x-dev-player-id": "victim-123", authorization: "Bearer x" },
    });
    expect(reply.status).toBe(401);
    await api.close();
  });
});

describe("staff tokens", () => {
  const decoded = (extra: Record<string, unknown> = {}) => ({
    uid: "u1",
    email: "a@college.edu",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
    frostbound_roles: ["admin"],
    ...extra,
  });

  it("honours no admin claim in production without a list of admins", async () => {
    const verifier = createFirebaseTokenVerifier({
      projectId: "p",
      production: true,
      verifyIdToken: async () => decoded(),
    });
    expect((await verifier.verify("t")).roles).toBeUndefined();
  });

  it("still honours a listed, verified admin in production", async () => {
    const verifier = createFirebaseTokenVerifier({
      projectId: "p",
      production: true,
      adminEmails: ["a@college.edu"],
      verifyIdToken: async () => decoded(),
    });
    expect((await verifier.verify("t")).roles).toEqual(["admin"]);
  });

  it("checks staff tokens for revocation, but not players' tokens", async () => {
    const calls: (boolean | undefined)[] = [];
    const make = (claims: unknown) =>
      createFirebaseTokenVerifier({
        projectId: "p",
        verifyIdToken: async (_token, checkRevoked) => {
          calls.push(checkRevoked);
          return decoded({ frostbound_roles: claims });
        },
      });
    await make(["admin"]).verify("t");
    expect(calls).toEqual([undefined, true]);
    calls.length = 0;
    await make(undefined).verify("t");
    expect(calls).toEqual([undefined]);
  });

  it("rejects a staff token whose account has been revoked", async () => {
    const verifier = createFirebaseTokenVerifier({
      projectId: "p",
      verifyIdToken: async (_t, checkRevoked) => {
        if (checkRevoked)
          throw Object.assign(new Error("revoked"), {
            code: "auth/id-token-revoked",
          });
        return decoded();
      },
    });
    await expect(verifier.verify("t")).rejects.toMatchObject({
      failure: "invalid",
    });
  });
});

describe("staff token revocation when Firebase cannot be asked", () => {
  const decoded = () => ({
    uid: "u1",
    email: "a@college.edu",
    email_verified: true,
    firebase: { sign_in_provider: "google.com" },
    frostbound_roles: ["admin"],
  });
  const noCredentials = () =>
    Object.assign(new Error("no credentials"), {
      code: "app/invalid-credential",
    });
  const make = (production: boolean) => {
    const calls: (boolean | undefined)[] = [];
    const verifier = createFirebaseTokenVerifier({
      projectId: "p",
      production,
      adminEmails: ["a@college.edu"],
      verifyIdToken: async (_t, checkRevoked) => {
        calls.push(checkRevoked);
        if (checkRevoked) throw noCredentials();
        return decoded();
      },
    });
    return { verifier, calls };
  };

  it("does not turn a missing credential into a 401 outside production", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { verifier, calls } = make(false);
    expect((await verifier.verify("t")).roles).toEqual(["admin"]);
    // Remembered: the second request does not ask Firebase again.
    await verifier.verify("t");
    expect(calls.filter((c) => c === true)).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(
      "GOOGLE_APPLICATION_CREDENTIALS",
    );
    warn.mockRestore();
  });

  it("still fails closed in production, and says why once", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { verifier } = make(true);
    await expect(verifier.verify("t")).rejects.toMatchObject({
      failure: "invalid",
    });
    await expect(verifier.verify("t")).rejects.toMatchObject({
      failure: "invalid",
    });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("never lets a player token depend on the lookup", async () => {
    const verifier = createFirebaseTokenVerifier({
      projectId: "p",
      production: true,
      verifyIdToken: async (_t, checkRevoked) => {
        if (checkRevoked) throw noCredentials();
        return decoded();
      },
    });
    expect((await verifier.verify("t")).uid).toBeTruthy();
  });

  it("still rejects a revoked, disabled or expired staff token", async () => {
    for (const [code, failure] of [
      ["auth/id-token-revoked", "invalid"],
      ["auth/user-disabled", "invalid"],
      ["auth/id-token-expired", "expired"],
    ] as const) {
      const verifier = createFirebaseTokenVerifier({
        projectId: "p",
        verifyIdToken: async (_t, checkRevoked) => {
          if (checkRevoked) throw Object.assign(new Error("x"), { code });
          return decoded();
        },
      });
      await expect(verifier.verify("t")).rejects.toMatchObject({ failure });
    }
  });
});

describe("database pool", () => {
  it("bounds how long a caller waits for a connection or a query", () => {
    const pool = createRuntimePool("postgres://u:p@localhost:1/db");
    const options = pool.options as {
      connectionTimeoutMillis?: number;
      query_timeout?: number;
      max?: number;
    };
    expect(options.connectionTimeoutMillis).toBeLessThanOrEqual(5_000);
    expect(options.query_timeout).toBeLessThanOrEqual(15_000);
    expect(options.max).toBeLessThanOrEqual(10);
    void pool.end();
  });
});

describe("mandatory shared protection", () => {
  const down = {
    limiter: (
      _n: string,
      _l: number,
      _w: number,
      o?: { requireShared?: boolean },
    ) => ({
      take: async () =>
        o?.requireShared
          ? ({ ok: false, retryAfter: 5, unavailable: true } as const)
          : ({ ok: true } as const),
    }),
    throttle: () => ({ blockedFor: async () => 0, fail: async () => {} }),
    status: () => ({ mode: "degraded" as const, fallbackHits: 0, refused: 0 }),
    close: async () => {},
  };
  const resolver = (path: string, method: string) => ({
    resolve: async () =>
      ({ playerId: "player_admin", roles: ["admin"] }) as never,
    request: { url: path, method, headers: {}, socket: {} } as never,
  });

  it("answers 503 for chain admin routes and still serves ordinary routes", async () => {
    const guard = createGuard({ store: down as never });
    const chain = resolver("/v1/admin/chain/transactions", "POST");
    const refused = await guard
      .protect(chain)
      .resolve(chain.request)
      .catch((e) => e);
    expect(refused.status).toBe(503);
    expect(refused.code).toBe("PROTECTION_UNAVAILABLE");
    const ordinary = resolver("/v1/me", "GET");
    await expect(
      guard.protect(ordinary).resolve(ordinary.request),
    ).resolves.toMatchObject({ playerId: "player_admin" });
  });
});
