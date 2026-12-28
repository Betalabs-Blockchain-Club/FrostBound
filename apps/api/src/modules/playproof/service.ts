/**
 * Proof of play. A reward can only be claimed with a one-time ticket that the
 * server handed out when the quest or story card was opened, and only after a
 * realistic minimum time. A script that posts the completion straight to the
 * API has no ticket, or a used or too-fresh one, and each such attempt is a
 * strike. Enough strikes in a short time pause that account's rewards until
 * an administrator looks at it. Nothing is deleted and no balance is touched.
 */
import {
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import type { Pool } from "pg";
import { ApiRouteError } from "../../http/router.js";

export type PlayKind = "activity" | "daily_quest";
export const PLAY_KINDS: readonly PlayKind[] = ["activity", "daily_quest"];

export interface RewardHold {
  playerId: string;
  reason: string;
  strikes: number;
  flaggedAt: string;
}

export interface PlayProofOptions {
  pool?: Pool | undefined;
  /** Signs tickets. Without one, a fresh secret is made for this process. */
  secret?: string | undefined;
  /** Seconds a card must have been open before its reward can be claimed. */
  minSeconds?: Partial<Record<PlayKind, number>> | undefined;
  maxAgeMs?: number | undefined;
  /** Strikes inside the window that pause the account. */
  strikeLimit?: number | undefined;
  strikeWindowMs?: number | undefined;
}

const DEFAULT_MIN_SECONDS: Record<PlayKind, number> = {
  activity: 2,
  daily_quest: 3,
};

export class PlayProofService {
  private readonly secret: string;
  private readonly minSeconds: Record<PlayKind, number>;
  private readonly maxAgeMs: number;
  private readonly strikeLimit: number;
  private readonly strikeWindowMs: number;
  private readonly used = new Map<string, number>();
  private readonly strikes = new Map<string, number[]>();
  private readonly holds = new Map<string, RewardHold>();

  constructor(private readonly options: PlayProofOptions = {}) {
    this.secret = options.secret || randomBytes(32).toString("hex");
    this.minSeconds = { ...DEFAULT_MIN_SECONDS, ...options.minSeconds };
    this.maxAgeMs = options.maxAgeMs ?? 2 * 60 * 60 * 1000;
    this.strikeLimit = options.strikeLimit ?? 6;
    this.strikeWindowMs = options.strikeWindowMs ?? 10 * 60 * 1000;
  }

  /** Loads the open holds. A missing table is tolerated until it is migrated. */
  async initialize(): Promise<void> {
    if (!this.options.pool) return;
    try {
      const result = await this.options.pool.query<{
        player_id: string;
        reason: string;
        strikes: number;
        flagged_at: Date;
      }>(
        `SELECT player_id, reason, strikes, flagged_at
           FROM reward_holds WHERE released_at IS NULL`,
      );
      for (const row of result.rows)
        this.holds.set(row.player_id, {
          playerId: row.player_id,
          reason: row.reason,
          strikes: row.strikes,
          flaggedAt: row.flagged_at.toISOString(),
        });
    } catch (error) {
      if ((error as { code?: string }).code !== "42P01") throw error;
    }
  }

  private sign(
    playerId: string,
    kind: PlayKind,
    targetId: string,
    nonce: string,
    issuedAt: number,
  ): string {
    return createHmac("sha256", this.secret)
      .update(`${playerId}|${kind}|${targetId}|${nonce}|${issuedAt}`)
      .digest("hex");
  }

  /** Hands out a ticket when a card is opened. */
  start(
    playerId: string,
    kind: PlayKind,
    targetId: string,
    now: Date,
  ): { ticket: string; minSeconds: number } {
    this.assertNotOnHold(playerId);
    const nonce = randomUUID();
    const issuedAt = now.getTime();
    const signature = this.sign(playerId, kind, targetId, nonce, issuedAt);
    return {
      ticket: `${nonce}.${issuedAt}.${signature}`,
      minSeconds: this.minSeconds[kind],
    };
  }

  /** Throws unless the claim carries a good, single-use, old-enough ticket. */
  check(
    playerId: string,
    kind: PlayKind,
    targetId: string,
    ticket: string | undefined,
    now: Date,
  ): void {
    this.assertNotOnHold(playerId);
    if (!ticket) throw this.strike(playerId, now, "PLAY_TICKET_REQUIRED");
    const [nonce, issued, signature] = ticket.split(".");
    const issuedAt = Number(issued);
    if (!nonce || !signature || !Number.isFinite(issuedAt))
      throw this.strike(playerId, now, "PLAY_TICKET_INVALID");
    const expected = this.sign(playerId, kind, targetId, nonce, issuedAt);
    const given = Buffer.from(signature);
    const wanted = Buffer.from(expected);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted))
      throw this.strike(playerId, now, "PLAY_TICKET_INVALID");
    const age = now.getTime() - issuedAt;
    if (age < 0) throw this.strike(playerId, now, "PLAY_TICKET_INVALID");
    // A card left open for hours is not suspicious: just ask for a fresh one.
    if (age > this.maxAgeMs)
      throw new ApiRouteError(
        409,
        "PLAY_TICKET_EXPIRED",
        "This card was open for too long. Reopen it and try again.",
      );
    if (this.used.has(nonce))
      throw this.strike(playerId, now, "PLAY_TICKET_USED");
    if (age < this.minSeconds[kind] * 1000)
      throw this.strike(playerId, now, "PLAY_TOO_FAST");
    this.used.set(nonce, issuedAt + this.maxAgeMs);
    this.forgetOld(now);
  }

  isOnHold(playerId: string): boolean {
    return this.holds.has(playerId);
  }

  listHolds(): RewardHold[] {
    return [...this.holds.values()].sort((a, b) =>
      b.flaggedAt.localeCompare(a.flaggedAt),
    );
  }

  /** An administrator clears the pause. */
  async release(
    playerId: string,
    adminId: string,
    now: Date,
  ): Promise<boolean> {
    if (!this.holds.delete(playerId)) return false;
    this.strikes.delete(playerId);
    await this.options.pool
      ?.query(
        `UPDATE reward_holds SET released_by = $2, released_at = $3
           WHERE player_id = $1`,
        [playerId, adminId, now.toISOString()],
      )
      .catch(() => undefined);
    return true;
  }

  private assertNotOnHold(playerId: string): void {
    if (this.holds.has(playerId))
      throw new ApiRouteError(
        403,
        "REWARDS_ON_HOLD",
        "Rewards on this account are paused while moderators take a look.",
      );
  }

  private strike(playerId: string, now: Date, code: string): ApiRouteError {
    const cutoff = now.getTime() - this.strikeWindowMs;
    const recent = (this.strikes.get(playerId) ?? []).filter((t) => t > cutoff);
    recent.push(now.getTime());
    this.strikes.set(playerId, recent);
    if (recent.length >= this.strikeLimit)
      this.hold(playerId, recent.length, code, now);
    return new ApiRouteError(
      409,
      code,
      "That reward could not be confirmed. Play the card, then claim it.",
    );
  }

  private hold(
    playerId: string,
    strikes: number,
    code: string,
    now: Date,
  ): void {
    if (this.holds.has(playerId)) return;
    const hold: RewardHold = {
      playerId,
      reason: `${strikes} rejected reward claims in a few minutes (last: ${code})`,
      strikes,
      flaggedAt: now.toISOString(),
    };
    this.holds.set(playerId, hold);
    void this.options.pool
      ?.query(
        `INSERT INTO reward_holds (player_id, reason, strikes, flagged_at)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (player_id) DO UPDATE SET
             reason = EXCLUDED.reason, strikes = EXCLUDED.strikes,
             flagged_at = EXCLUDED.flagged_at,
             released_by = NULL, released_at = NULL`,
        [playerId, hold.reason, strikes, hold.flaggedAt],
      )
      .catch(() => undefined);
  }

  private forgetOld(now: Date): void {
    if (this.used.size < 5000) return;
    for (const [nonce, expires] of this.used)
      if (expires < now.getTime()) this.used.delete(nonce);
  }
}
