import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import type { PlayerId } from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { AdminAuditService } from "../admin/audit.js";

export const MODERATOR_SENDER = "village-moderators";

export interface PlayerWarning {
  id: string;
  playerId: PlayerId;
  message: string;
  issuedBy: string;
  issuedAt: string;
  acknowledgedAt: string | null;
}

export interface PlayerRestriction {
  playerId: PlayerId;
  messagingLocked: boolean;
  reason: string;
  lockedBy: string | null;
  lockedAt: string | null;
}

function text(value: unknown, field: string, max: number): string {
  if (typeof value !== "string" || !value.trim() || value.trim().length > max)
    throw new ApiRouteError(
      400,
      "VALIDATION_ERROR",
      `${field} is required (at most ${max} characters)`,
    );
  return value.trim();
}

/**
 * A warning shown to a player, and a lock on their messaging. Both are kept
 * in the database when there is one, and every staff action is audited.
 */
export class ModerationService {
  private readonly restrictions = new Map<string, PlayerRestriction>();
  private readonly warnings: PlayerWarning[] = [];

  constructor(
    private readonly audit: AdminAuditService,
    private readonly pool?: Pool,
    /** Delivers the warning as a letter in the player's post office inbox. */
    private readonly deliverLetter: (
      playerId: PlayerId,
      content: string,
      now: Date,
    ) => void = () => undefined,
  ) {}

  async initialize(): Promise<void> {
    try {
      await this.load();
    } catch (error) {
      // Migration 0015 not applied yet: start without it rather than crash.
      // Locks and warnings then work in memory only until it is applied.
      if ((error as { code?: string }).code !== "42P01") throw error;
      console.warn("Moderation tables missing: apply migration 0015");
    }
  }

  private async load(): Promise<void> {
    if (!this.pool) return;
    const locks = await this.pool.query<{
      player_id: string;
      reason: string;
      locked_by: string | null;
      locked_at: Date | null;
    }>(
      `SELECT player_id, reason, locked_by, locked_at
         FROM player_restrictions WHERE messaging_locked`,
    );
    for (const row of locks.rows)
      this.restrictions.set(row.player_id, {
        playerId: row.player_id as PlayerId,
        messagingLocked: true,
        reason: row.reason,
        lockedBy: row.locked_by,
        lockedAt: row.locked_at?.toISOString() ?? null,
      });
    const warnings = await this.pool.query<{
      id: string;
      player_id: string;
      message: string;
      issued_by: string;
      issued_at: Date;
      acknowledged_at: Date | null;
    }>(
      `SELECT id, player_id, message, issued_by, issued_at, acknowledged_at
         FROM player_warnings WHERE acknowledged_at IS NULL`,
    );
    for (const row of warnings.rows)
      this.warnings.push({
        id: row.id,
        playerId: row.player_id as PlayerId,
        message: row.message,
        issuedBy: row.issued_by,
        issuedAt: row.issued_at.toISOString(),
        acknowledgedAt: null,
      });
  }

  isLocked(playerId: string): boolean {
    return this.restrictions.get(playerId)?.messagingLocked === true;
  }

  /** Throws for a player whose messaging is locked. */
  assertCanMessage(playerId: string): void {
    if (this.isLocked(playerId))
      throw new ApiRouteError(
        403,
        "MESSAGING_LOCKED",
        "Your messaging has been locked by the village moderators",
      );
  }

  listRestrictions(): PlayerRestriction[] {
    return [...this.restrictions.values()].filter((r) => r.messagingLocked);
  }

  pendingWarnings(playerId: string): PlayerWarning[] {
    return this.warnings.filter(
      (warning) => warning.playerId === playerId && !warning.acknowledgedAt,
    );
  }

  async warn(
    actorId: string,
    playerId: PlayerId,
    body: unknown,
    now: Date,
  ): Promise<PlayerWarning> {
    const message = text(
      (body as { message?: unknown })?.message,
      "message",
      500,
    );
    const warning: PlayerWarning = {
      id: `warn_${randomUUID()}`,
      playerId,
      message,
      issuedBy: actorId,
      issuedAt: now.toISOString(),
      acknowledgedAt: null,
    };
    await this.audit.audited(
      {
        actorId,
        action: "moderation_warn",
        target: `player:${playerId}`,
        reason: message,
        timestamp: now.toISOString(),
      },
      async () => {
        if (this.pool)
          await this.pool.query(
            `INSERT INTO player_warnings (id, player_id, message, issued_by, issued_at)
             VALUES ($1, $2, $3, $4, $5)`,
            [warning.id, playerId, message, actorId, now],
          );
        this.warnings.push(warning);
        this.deliverLetter(
          playerId,
          `Warning from the village moderators: ${message}`,
          now,
        );
      },
    );
    return warning;
  }

  async acknowledge(
    playerId: PlayerId,
    warningId: string,
    now: Date,
  ): Promise<void> {
    const warning = this.warnings.find(
      (item) => item.id === warningId && item.playerId === playerId,
    );
    if (!warning)
      throw new ApiRouteError(404, "NOT_FOUND", "Warning not found");
    if (this.pool)
      await this.pool.query(
        `UPDATE player_warnings SET acknowledged_at = $2 WHERE id = $1`,
        [warningId, now],
      );
    warning.acknowledgedAt = now.toISOString();
  }

  async setLocked(
    actorId: string,
    playerId: PlayerId,
    locked: boolean,
    body: unknown,
    now: Date,
  ): Promise<PlayerRestriction> {
    const reason = text((body as { reason?: unknown })?.reason, "reason", 300);
    await this.audit.audited(
      {
        actorId,
        action: locked ? "moderation_lock_messaging" : "moderation_lift_lock",
        target: `player:${playerId}`,
        reason,
        timestamp: now.toISOString(),
      },
      async () => {
        if (this.pool)
          await this.pool.query(
            locked
              ? `INSERT INTO player_restrictions
                   (player_id, messaging_locked, reason, locked_by, locked_at)
                 VALUES ($1, true, $2, $3, $4)
                 ON CONFLICT (player_id) DO UPDATE SET messaging_locked = true,
                   reason = $2, locked_by = $3, locked_at = $4`
              : `UPDATE player_restrictions SET messaging_locked = false,
                   lifted_by = $2, lifted_at = $3 WHERE player_id = $1`,
            locked
              ? [playerId, reason, actorId, now]
              : [playerId, actorId, now],
          );
        if (locked)
          this.restrictions.set(playerId, {
            playerId,
            messagingLocked: true,
            reason,
            lockedBy: actorId,
            lockedAt: now.toISOString(),
          });
        else this.restrictions.delete(playerId);
      },
    );
    return (
      this.restrictions.get(playerId) ?? {
        playerId,
        messagingLocked: false,
        reason: "",
        lockedBy: null,
        lockedAt: null,
      }
    );
  }
}
