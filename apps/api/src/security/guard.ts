import type { IncomingMessage, ServerResponse } from "node:http";
import { ApiRouteError } from "../http/router.js";
import type {
  AuthenticatedPlayer,
  PlayerSessionResolver,
} from "../middleware/auth.js";
import type { Clock } from "./rateLimit.js";
import { memoryStore, type LimitStore, type SharedLimiter } from "./store.js";

export interface GuardOptions {
  /** Requests per minute from one address, all routes together. */
  ipPerMinute?: number;
  /** Requests per minute from one address to the public, heavier reads. */
  publicReadsPerMinute?: number;
  /** Requests per minute from one signed-in player that only read. */
  userReadsPerMinute?: number;
  /** Requests per minute from one signed-in player that change something. */
  userWritesPerMinute?: number;
  /** Administrator calls that sign or inspect the chain, per minute. */
  chainAdminPerMinute?: number;
  /** Failed sign-ins from one address before it is slowed down. */
  authFailureThreshold?: number;
  /** Requests being handled at once, in total and from one address. */
  maxInFlight?: number;
  maxInFlightPerIp?: number;
  /** Proxies in front of the API that append to X-Forwarded-For. */
  trustedProxies?: number;
  /** Whether to send Strict-Transport-Security (the API sits behind TLS). */
  hsts?: boolean;
  now?: Clock;
  /** Where limits are counted; shared between instances when it is Redis. */
  store?: LimitStore;
}

export const MAX_URL_LENGTH = 2048;

/** Failures that count against an address: the caller is not who they say. */
const AUTH_FAILURE_CODES = new Set([
  "UNAUTHENTICATED",
  "UNAUTHORIZED",
  "SESSION_EXPIRED",
  "EMAIL_NOT_VERIFIED",
  "NOT_ELIGIBLE",
]);

/** A route that is public and reads from the database or the chain. */
const PUBLIC_READ =
  /^\/v1\/(observatory\/|leaderboards$|tree\/state$|community\/level$|village\/state$|catalogue$|item-catalogue$)/;

const CHAIN_ADMIN = /^\/v1\/admin\/chain(\/|$)/;

/** The address a request really came from, given the proxies we trust. */
export function clientIp(
  request: IncomingMessage,
  trustedProxies: number,
): string {
  const direct = (request.socket.remoteAddress ?? "unknown").replace(
    /^::ffff:/,
    "",
  );
  if (trustedProxies <= 0) return direct;
  const chain = String(request.headers["x-forwarded-for"] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  // The proxies append, so only the entries they added can be believed: the
  // client is the one just before the proxies we trust.
  const claimed = chain[chain.length - trustedProxies];
  return claimed && /^[0-9a-fA-F:.]{2,45}$/.test(claimed)
    ? claimed.replace(/^::ffff:/, "")
    : direct;
}

export function applySecurityHeaders(
  response: ServerResponse,
  hsts: boolean,
): void {
  response.setHeader("x-content-type-options", "nosniff");
  response.setHeader("x-frame-options", "DENY");
  response.setHeader("referrer-policy", "no-referrer");
  // The API only returns JSON: nothing in a response may load or run.
  response.setHeader(
    "content-security-policy",
    "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
  );
  response.setHeader(
    "permissions-policy",
    "camera=(), microphone=(), geolocation=(), payment=()",
  );
  response.setHeader("cross-origin-opener-policy", "same-origin");
  // Nothing here is meant to be embedded by another site, and every answer
  // is for one caller: no shared cache may keep it.
  response.setHeader("cross-origin-resource-policy", "same-site");
  response.setHeader("cache-control", "no-store");
  response.setHeader("x-permitted-cross-domain-policies", "none");
  if (hsts)
    response.setHeader(
      "strict-transport-security",
      "max-age=31536000; includeSubDomains",
    );
}

/** A mandatory shared limit could not be checked: refuse, safely. */
function unavailable(retryAfter: number) {
  return new ApiRouteError(
    503,
    "PROTECTION_UNAVAILABLE",
    "This action is temporarily unavailable. Try again shortly",
    { retryAfterSeconds: retryAfter },
  );
}

function tooMany(code: string, retryAfter: number, message: string) {
  return new ApiRouteError(429, code, message, {
    retryAfterSeconds: retryAfter,
  });
}

export interface ApiGuard {
  /**
   * Checks the request before any work is done, and counts it as in flight
   * until `release` is called. Throws an ApiRouteError to refuse it.
   */
  admit(
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<{ release: () => void }>;
  /** Counts a failed sign-in against the caller's address. */
  recordFailure(request: IncomingMessage, error: unknown): Promise<void>;
  /** The same resolver, with a per-player limit once the caller is known. */
  protect(resolver: PlayerSessionResolver): PlayerSessionResolver;
}

export function createGuard(options: GuardOptions = {}): ApiGuard {
  const now = options.now ?? Date.now;
  const proxies = options.trustedProxies ?? 0;
  const store = options.store ?? memoryStore(now);
  const perIp = store.limiter("ip", options.ipPerMinute ?? 600, 60_000);
  const publicReads = store.limiter(
    "public",
    options.publicReadsPerMinute ?? 120,
    60_000,
  );
  const userReads = store.limiter(
    "uread",
    options.userReadsPerMinute ?? 300,
    60_000,
  );
  const userWrites = store.limiter(
    "uwrite",
    options.userWritesPerMinute ?? 90,
    60_000,
  );
  const chainAdmin = store.limiter(
    "chain",
    options.chainAdminPerMinute ?? 10,
    60_000,
    // Blockchain admin actions are never left on a per-instance count.
    { requireShared: true },
  );
  const failures = store.throttle(options.authFailureThreshold ?? 15);
  const maxInFlight = options.maxInFlight ?? 256;
  const maxPerIp = options.maxInFlightPerIp ?? 32;
  let inFlight = 0;
  const perIpInFlight = new Map<string, number>();

  return {
    async admit(request, response) {
      const ip = clientIp(request, proxies);
      const url = request.url ?? "/";
      if (url.length > MAX_URL_LENGTH)
        throw new ApiRouteError(
          414,
          "URI_TOO_LONG",
          "The request address is too long",
        );

      const wait = await failures.blockedFor(ip);
      if (wait > 0) {
        response.setHeader("retry-after", String(wait));
        throw tooMany(
          "TOO_MANY_ATTEMPTS",
          wait,
          "Too many failed sign-in attempts. Try again later",
        );
      }
      const pathname = url.split("?")[0] ?? "/";
      const checks: [SharedLimiter, string][] = [[perIp, ip]];
      if (request.method === "GET" && PUBLIC_READ.test(pathname))
        checks.push([publicReads, ip]);
      for (const [limiter, key] of checks) {
        const result = await limiter.take(key);
        if (!result.ok) {
          response.setHeader("retry-after", String(result.retryAfter));
          throw tooMany(
            "RATE_LIMITED",
            result.retryAfter,
            "Too many requests. Slow down and try again shortly",
          );
        }
      }
      const mine = perIpInFlight.get(ip) ?? 0;
      if (inFlight >= maxInFlight || mine >= maxPerIp) {
        response.setHeader("retry-after", "2");
        throw new ApiRouteError(
          inFlight >= maxInFlight ? 503 : 429,
          inFlight >= maxInFlight ? "SERVER_BUSY" : "RATE_LIMITED",
          "The server is busy. Try again shortly",
          { retryAfterSeconds: 2 },
        );
      }
      inFlight += 1;
      perIpInFlight.set(ip, mine + 1);
      let released = false;
      return {
        release() {
          if (released) return;
          released = true;
          inFlight -= 1;
          const left = (perIpInFlight.get(ip) ?? 1) - 1;
          if (left <= 0) perIpInFlight.delete(ip);
          else perIpInFlight.set(ip, left);
        },
      };
    },

    async recordFailure(request, error) {
      const status = (error as { status?: unknown }).status;
      const code = (error as { code?: unknown }).code;
      if (
        (status === 401 || status === 403) &&
        typeof code === "string" &&
        AUTH_FAILURE_CODES.has(code)
      )
        await failures.fail(clientIp(request, proxies));
    },

    protect(resolver) {
      return {
        async resolve(request): Promise<AuthenticatedPlayer | null> {
          const player = await resolver.resolve(request);
          // A missing player becomes a 401 upstream, which is counted there.
          if (!player) return player;
          const method = request.method ?? "GET";
          const write = method !== "GET" && method !== "HEAD";
          const pathname = (request.url ?? "/").split("?")[0] ?? "/";
          const limited: [SharedLimiter, string][] = [
            [
              write ? userWrites : userReads,
              `${write ? "w" : "r"}:${player.playerId}`,
            ],
          ];
          if (CHAIN_ADMIN.test(pathname))
            limited.push([chainAdmin, `c:${player.playerId}`]);
          for (const [limiter, key] of limited) {
            const result = await limiter.take(key);
            if (!result.ok) {
              if (result.unavailable) throw unavailable(result.retryAfter);
              throw tooMany(
                "RATE_LIMITED",
                result.retryAfter,
                "You are doing that too often. Try again shortly",
              );
            }
          }
          return player;
        },
      };
    },
  };
}
