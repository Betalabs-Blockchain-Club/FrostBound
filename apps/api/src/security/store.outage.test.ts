/**
 * Redis outage and recovery, against a disposable local Redis reached through
 * a small TCP proxy that the test can switch off and on:
 *   TEST_REDIS_URL=redis://127.0.0.1:55441 npm test
 */
import net from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { redisStore, memoryStore } from "./store.js";

const target = process.env.TEST_REDIS_URL
  ? new URL(process.env.TEST_REDIS_URL)
  : undefined;

function proxy() {
  // Port 0: the OS picks a free port on first start, and a restart in the same
  // test reuses it (the client under test reconnects to one fixed URL).
  let port = 0;
  const sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    const upstream = net.connect(Number(target!.port), target!.hostname);
    sockets.add(client).add(upstream);
    client.pipe(upstream).pipe(client);
    const drop = () => {
      client.destroy();
      upstream.destroy();
    };
    client.on("error", drop);
    upstream.on("error", drop);
  });
  return {
    get port() {
      return port;
    },
    up: () =>
      new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, "127.0.0.1", () => {
          server.off("error", reject);
          port = (server.address() as net.AddressInfo).port;
          resolve();
        });
      }),
    down: () =>
      new Promise<void>((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}

const until = async (check: () => boolean, ms = 8000) => {
  const end = Date.now() + ms;
  while (!check() && Date.now() < end)
    await new Promise((r) => setTimeout(r, 50));
  return check();
};

let counter = 0;
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  while (closers.length) await closers.pop()!();
});

describe.skipIf(!target)("rate-limit store through a Redis outage", () => {
  const setup = async () => {
    const p = proxy();
    await p.up();
    closers.push(() => p.down());
    const prefix = `t${Date.now()}${counter++}:`;
    const make = () => {
      const store = redisStore({
        url: `redis://127.0.0.1:${p.port}`,
        prefix,
        commandTimeoutMs: 300,
        log: () => {},
      });
      closers.push(() => store.close());
      return store;
    };
    return { p, make };
  };

  it("counts locally and reports degraded when Redis is down", async () => {
    const { p, make } = await setup();
    const store = make();
    const limiter = store.limiter("ip", 2, 60_000);
    expect(await until(() => store.status().mode === "shared")).toBe(true);
    await p.down();
    const results = [];
    for (let i = 0; i < 4; i += 1) results.push(await limiter.take("k"));
    expect(results.map((r) => r.ok)).toEqual([true, true, false, false]);
    expect(store.status().mode).toBe("degraded");
    expect(store.status().fallbackHits).toBeGreaterThanOrEqual(4);
  });

  it("refuses a mandatory-shared limiter instead of counting locally", async () => {
    const { p, make } = await setup();
    const store = make();
    const chain = store.limiter("chain", 10, 60_000, { requireShared: true });
    expect(await until(() => store.status().mode === "shared")).toBe(true);
    expect((await chain.take("a")).ok).toBe(true);
    await p.down();
    const result = await chain.take("a");
    expect(result).toMatchObject({ ok: false, unavailable: true });
    expect(store.status().refused).toBe(1);
  });

  it("recovers: shared counting resumes and local counters are not used", async () => {
    const { p, make } = await setup();
    const store = make();
    const limiter = store.limiter("ip", 2, 60_000);
    expect(await until(() => store.status().mode === "shared")).toBe(true);
    await p.down();
    await limiter.take("k");
    await limiter.take("k");
    expect((await limiter.take("k")).ok).toBe(false); // local count exhausted
    await p.up();
    // Recovery is confirmed by the next successful command, so keep traffic
    // flowing (on a throwaway key) until the store reports shared again.
    const probe = store.limiter("probe", 1000, 60_000);
    const end = Date.now() + 20_000;
    while (store.status().mode !== "shared" && Date.now() < end) {
      await probe.take("p");
      await new Promise((r) => setTimeout(r, 200));
    }
    expect(store.status().mode).toBe("shared");
    // Redis has seen none of the outage traffic: a fresh shared window.
    expect((await limiter.take("k")).ok).toBe(true);
    expect((await limiter.take("k")).ok).toBe(true);
    expect((await limiter.take("k")).ok).toBe(false);
    expect(store.status().mode).toBe("shared");
  }, 30_000);

  it("gives each instance its own allowance during an outage, one shared allowance otherwise", async () => {
    const { p, make } = await setup();
    const a = make();
    const b = make();
    const la = a.limiter("ip", 2, 60_000);
    const lb = b.limiter("ip", 2, 60_000);
    expect(await until(() => a.status().mode === "shared")).toBe(true);
    expect(await until(() => b.status().mode === "shared")).toBe(true);
    // Healthy: 2 across both instances.
    const healthy = [
      await la.take("x"),
      await lb.take("x"),
      await la.take("x"),
    ];
    expect(healthy.map((r) => r.ok)).toEqual([true, true, false]);
    // Outage: each instance allows its own 2, so 4 get through in total.
    await p.down();
    const outage = [
      await la.take("y"),
      await la.take("y"),
      await lb.take("y"),
      await lb.take("y"),
    ];
    expect(outage.every((r) => r.ok)).toBe(true);
  });

  it("does not crash or hang when Redis is unreachable from the start", async () => {
    const store = redisStore({
      url: "redis://127.0.0.1:1",
      commandTimeoutMs: 100,
      log: () => {},
    });
    closers.push(() => store.close());
    const started = Date.now();
    expect((await store.limiter("ip", 1, 60_000).take("k")).ok).toBe(true);
    expect(Date.now() - started).toBeLessThan(1000);
    expect(await store.throttle(3).blockedFor("k")).toBe(0);
  });
});

describe("memory store (development)", () => {
  it("is local by design and ignores requireShared", async () => {
    const store = memoryStore();
    const l = store.limiter("chain", 1, 60_000, { requireShared: true });
    expect((await l.take("k")).ok).toBe(true);
    expect(await l.take("k")).toMatchObject({ ok: false });
    expect(store.status().mode).toBe("local");
  });
});
