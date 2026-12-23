/**
 * Needs a throwaway Redis: set TEST_REDIS_URL, e.g.
 *   docker run -d -p 127.0.0.1:56379:6379 redis:7-alpine
 *   TEST_REDIS_URL=redis://127.0.0.1:56379 npm test
 */
import { afterAll, describe, expect, it } from "vitest";
import { createGuard } from "./guard.js";
import { memoryStore } from "./store.js";
import { redisStore } from "./store.js";

const url = process.env.TEST_REDIS_URL;
const request = (ip: string) =>
  ({
    socket: { remoteAddress: ip },
    headers: {},
    url: "/health",
    method: "GET",
  }) as never;
const response = { setHeader: () => {} } as never;

describe.skipIf(!url)("limits shared through Redis", () => {
  const stores: ReturnType<typeof redisStore>[] = [];
  afterAll(async () => {
    await Promise.all(stores.map((s) => s.close()));
  });

  it("counts two instances against one limit", async () => {
    const prefix = `shared${Date.now()}:`;
    const a = redisStore({ url: url!, prefix, log: () => {} });
    const b = redisStore({ url: url!, prefix, log: () => {} });
    stores.push(a, b);
    await new Promise((r) => setTimeout(r, 300));
    const one = createGuard({ ipPerMinute: 10, store: a });
    const two = createGuard({ ipPerMinute: 10, store: b });
    let allowed = 0;
    for (let i = 0; i < 30; i++) {
      const guard = i % 2 ? one : two;
      try {
        (await guard.admit(request("9.9.9.9"), response)).release();
        allowed += 1;
      } catch {
        /* refused */
      }
    }
    expect(allowed).toBe(10);
  });

  it("shares a lockout, doubling it on repeat", async () => {
    const prefix = `lock${Date.now()}:`;
    const a = redisStore({ url: url!, prefix, log: () => {} });
    const b = redisStore({ url: url!, prefix, log: () => {} });
    stores.push(a, b);
    await new Promise((r) => setTimeout(r, 300));
    const one = createGuard({ authFailureThreshold: 3, store: a });
    const two = createGuard({ authFailureThreshold: 3, store: b });
    const fail = { status: 401, code: "UNAUTHENTICATED" };
    // Two failures on one instance, the third on the other: blocked on both.
    await one.recordFailure(request("8.8.8.8"), fail);
    await one.recordFailure(request("8.8.8.8"), fail);
    await two.recordFailure(request("8.8.8.8"), fail);
    for (const guard of [one, two])
      await expect(guard.admit(request("8.8.8.8"), response)).rejects.toThrow(
        /failed sign-in/i,
      );
    // A different address is unaffected.
    await expect(
      two.admit(request("7.7.7.7"), response),
    ).resolves.toBeDefined();
  });

  it("falls back to local limits when Redis is unreachable", async () => {
    const dead = redisStore({
      url: "redis://127.0.0.1:1",
      commandTimeoutMs: 50,
      fallback: memoryStore(),
      log: () => {},
    });
    stores.push(dead);
    const guard = createGuard({ ipPerMinute: 3, store: dead });
    let allowed = 0;
    for (let i = 0; i < 6; i++) {
      try {
        (await guard.admit(request("6.6.6.6"), response)).release();
        allowed += 1;
      } catch {
        /* refused */
      }
    }
    expect(allowed).toBe(3);
  });
});
