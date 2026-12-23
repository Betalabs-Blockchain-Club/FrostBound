/**
 * In-memory limiters for one API process. Every map is bounded, so a flood of
 * distinct addresses or accounts cannot grow memory without limit.
 */

export type Clock = () => number;

/** A token bucket per key: `limit` requests per `windowMs`, bursts allowed. */
export class RateLimiter {
  private readonly buckets = new Map<string, { tokens: number; at: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
    private readonly now: Clock = Date.now,
    private readonly maxKeys = 20_000,
  ) {}

  /** Spends one token. `retryAfter` is in whole seconds when refused. */
  take(key: string): { ok: true } | { ok: false; retryAfter: number } {
    const now = this.now();
    const rate = this.limit / this.windowMs;
    const bucket = this.buckets.get(key) ?? { tokens: this.limit, at: now };
    bucket.tokens = Math.min(
      this.limit,
      bucket.tokens + (now - bucket.at) * rate,
    );
    bucket.at = now;
    // Re-insert so the Map stays ordered by last use.
    this.buckets.delete(key);
    this.buckets.set(key, bucket);
    if (this.buckets.size > this.maxKeys) this.evict();
    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      return { ok: true };
    }
    return {
      ok: false,
      retryAfter: Math.max(1, Math.ceil((1 - bucket.tokens) / rate / 1000)),
    };
  }

  private evict(): void {
    // Oldest first: the least recently used keys are the first in the Map.
    let drop = Math.ceil(this.maxKeys / 10);
    for (const key of this.buckets.keys()) {
      this.buckets.delete(key);
      if (--drop <= 0) break;
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}

interface Offender {
  failures: number;
  since: number;
  blockedUntil: number;
  strikes: number;
}

/**
 * Throttles repeated failed sign-ins from one address. Failures inside a
 * window add up; once they pass the threshold the address is refused for a
 * delay that doubles with each repeat, up to a ceiling. A success is not
 * recorded here, so a valid player is never made to wait for another's
 * mistakes beyond the shared address.
 */
export class FailureThrottle {
  private readonly offenders = new Map<string, Offender>();

  constructor(
    private readonly threshold = 15,
    private readonly windowMs = 15 * 60_000,
    private readonly baseDelayMs = 30_000,
    private readonly maxDelayMs = 15 * 60_000,
    private readonly now: Clock = Date.now,
    private readonly maxKeys = 20_000,
  ) {}

  /** Seconds the address must still wait, or 0. */
  blockedFor(key: string): number {
    const offender = this.offenders.get(key);
    if (!offender) return 0;
    const left = offender.blockedUntil - this.now();
    return left > 0 ? Math.ceil(left / 1000) : 0;
  }

  fail(key: string): void {
    const now = this.now();
    let offender = this.offenders.get(key);
    if (!offender || now - offender.since > this.windowMs) {
      // A long quiet spell clears the failures but remembers earlier strikes
      // for one more window, so repeat offenders do not start from scratch.
      offender = {
        failures: 0,
        since: now,
        blockedUntil: 0,
        strikes:
          offender && now - offender.since <= this.windowMs * 2
            ? offender.strikes
            : 0,
      };
    }
    this.offenders.delete(key);
    this.offenders.set(key, offender);
    if (this.offenders.size > this.maxKeys) {
      let drop = Math.ceil(this.maxKeys / 10);
      for (const old of this.offenders.keys()) {
        this.offenders.delete(old);
        if (--drop <= 0) break;
      }
    }
    if (offender.blockedUntil > now) return;
    offender.failures += 1;
    if (offender.failures >= this.threshold) {
      const delay = Math.min(
        this.maxDelayMs,
        this.baseDelayMs * 2 ** offender.strikes,
      );
      offender.blockedUntil = now + delay;
      offender.strikes += 1;
      offender.failures = 0;
      offender.since = now;
    }
  }
}
