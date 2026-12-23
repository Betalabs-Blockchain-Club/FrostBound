import { createClient } from "redis";
import { FailureThrottle, RateLimiter, type Clock } from "./rateLimit.js";

export type Take =
  { ok: true } | { ok: false; retryAfter: number; unavailable?: boolean };

/** What the limiter store can say about itself, for logs and health checks. */
export interface StoreStatus {
  /** `shared` = counted in Redis; `local` = this process only. */
  mode: "shared" | "degraded" | "local";
  /** Requests counted locally because Redis could not answer. */
  fallbackHits: number;
  /** Requests refused because a mandatory shared limit was unavailable. */
  refused: number;
}

/** A named limit that every API instance sharing the store counts against. */
export interface SharedLimiter {
  take(key: string): Promise<Take>;
}

/** Failed sign-ins per address, counted across instances. */
export interface SharedThrottle {
  blockedFor(key: string): Promise<number>;
  fail(key: string): Promise<void>;
}

export interface LimitStore {
  /**
   * `requireShared`: when the shared (Redis) count cannot be had, refuse the
   * request (`unavailable`) instead of counting it in this process alone.
   * The in-memory store is already process-local by design and ignores it.
   */
  limiter(
    name: string,
    limit: number,
    windowMs: number,
    options?: { requireShared?: boolean },
  ): SharedLimiter;
  throttle(threshold: number): SharedThrottle;
  status(): StoreStatus;
  close(): Promise<void>;
}

/** One process only: used in development and tests. */
export function memoryStore(now: Clock = Date.now): LimitStore {
  return {
    status: () => ({ mode: "local", fallbackHits: 0, refused: 0 }),
    limiter(_name, limit, windowMs) {
      const inner = new RateLimiter(limit, windowMs, now);
      return { take: async (key) => inner.take(key) };
    },
    throttle(threshold) {
      const inner = new FailureThrottle(
        threshold,
        15 * 60_000,
        30_000,
        15 * 60_000,
        now,
      );
      return {
        blockedFor: async (key) => inner.blockedFor(key),
        fail: async (key) => inner.fail(key),
      };
    },
    close: async () => undefined,
  };
}

// Fixed window: the first hit starts the clock, later ones count up. Atomic.
const HIT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then redis.call('PEXPIRE', KEYS[1], ARGV[1]); ttl = tonumber(ARGV[1]) end
return {c, ttl}`;

// Failed sign-ins: count within a window; past the threshold set a block whose
// length doubles with each repeat (strikes), up to a ceiling. Returns the block
// in milliseconds (0 if none).
const FAIL = `
local blocked = redis.call('PTTL', KEYS[2])
if blocked > 0 then return blocked end
local f = redis.call('INCR', KEYS[1])
if f == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
if f >= tonumber(ARGV[2]) then
  local s = redis.call('INCR', KEYS[3])
  redis.call('PEXPIRE', KEYS[3], tonumber(ARGV[1]) * 2)
  local d = math.min(tonumber(ARGV[4]), tonumber(ARGV[3]) * 2 ^ (s - 1))
  redis.call('SET', KEYS[2], '1', 'PX', math.floor(d))
  redis.call('DEL', KEYS[1])
  return math.floor(d)
end
return 0`;

export interface RedisStoreOptions {
  url: string;
  /** Prefix for every key, so environments sharing a server stay apart. */
  prefix?: string;
  /** How long one command may take before the local limiter answers instead. */
  commandTimeoutMs?: number;
  /** Used when Redis cannot be reached. */
  fallback?: LimitStore;
  log?: (text: string) => void;
}

/**
 * Limits shared by every instance through Redis. If Redis is slow or down the
 * request is counted by the instance's own in-memory limiter instead, so abuse
 * is still bounded (per instance) and players are not locked out by an outage.
 */
export function redisStore(options: RedisStoreOptions): LimitStore {
  const prefix = options.prefix ?? "fb:rl:";
  const wait = options.commandTimeoutMs ?? 250;
  const fallback = options.fallback ?? memoryStore();
  const log = options.log ?? ((text) => console.warn(text));
  const client = createClient({
    url: options.url,
    socket: {
      connectTimeout: 2000,
      reconnectStrategy: (tries) => Math.min(tries * 200, 5000),
    },
  });
  // An error event with no listener would crash the process.
  let lastLog = 0;
  client.on("error", (error: unknown) => {
    if (Date.now() - lastLog > 60_000) {
      lastLog = Date.now();
      log(
        `Rate-limit store error (${error instanceof Error ? error.name : "error"}); using local limits`,
      );
    }
  });
  void client.connect().catch(() => undefined);

  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    if (!client.isReady) throw new Error("not ready");
    return Promise.race([
      work(),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), wait).unref(),
      ),
    ]);
  };

  let fallbackHits = 0;
  let refused = 0;
  let degraded = false;
  const markDown = () => {
    if (!degraded) {
      degraded = true;
      log("Rate-limit store DEGRADED: limits are now per instance");
    }
  };
  const markUp = () => {
    if (degraded) {
      degraded = false;
      log("Rate-limit store recovered: limits are shared again");
    }
  };

  return {
    status: () => ({
      mode: degraded || !client.isReady ? "degraded" : "shared",
      fallbackHits,
      refused,
    }),
    limiter(name, limit, windowMs, limiterOptions) {
      const local = fallback.limiter(name, limit, windowMs);
      return {
        async take(key) {
          try {
            const [count, ttl] = (await run(() =>
              client.eval(HIT, {
                keys: [`${prefix}${name}:${key}`],
                arguments: [String(windowMs)],
              }),
            )) as [number, number];
            markUp();
            return count <= limit
              ? { ok: true }
              : { ok: false, retryAfter: Math.max(1, Math.ceil(ttl / 1000)) };
          } catch {
            markDown();
            if (limiterOptions?.requireShared) {
              refused += 1;
              return { ok: false, retryAfter: 5, unavailable: true };
            }
            fallbackHits += 1;
            return local.take(key);
          }
        },
      };
    },
    throttle(threshold) {
      const local = fallback.throttle(threshold);
      const keys = (key: string) => [
        `${prefix}fail:${key}`,
        `${prefix}block:${key}`,
        `${prefix}strikes:${key}`,
      ];
      return {
        async blockedFor(key) {
          try {
            const ttl = await run(() => client.pTTL(`${prefix}block:${key}`));
            return Math.max(
              await local.blockedFor(key),
              ttl > 0 ? Math.ceil(ttl / 1000) : 0,
            );
          } catch {
            return local.blockedFor(key);
          }
        },
        async fail(key) {
          // Always counted locally too, so a Redis outage loses nothing.
          await local.fail(key);
          try {
            await run(() =>
              client.eval(FAIL, {
                keys: keys(key),
                arguments: [
                  String(15 * 60_000),
                  String(threshold),
                  "30000",
                  String(15 * 60_000),
                ],
              }),
            );
          } catch {
            /* the local count stands */
          }
        },
      };
    },
    async close() {
      await client.quit().catch(() => undefined);
    },
  };
}
