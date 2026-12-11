import { randomUUID } from "node:crypto";
import {
  DEFAULT_AVATAR_ID,
  type AvatarId,
  type ISODateTime,
  type Player,
  type PlayerId,
} from "@frostbound/contracts";
import type { Pool } from "pg";

/**
 * The private player record (`privatePlayers/{playerId}` in the plan).
 * Holds identity links that must never leave the server.
 */
export interface PlayerRecord {
  id: PlayerId;
  authUid: string;
  collegeEmail: string;
  displayName: string;
  avatarId: AvatarId;
  eligibilityStatus: Player["eligibilityStatus"];
  accountStatus: Player["accountStatus"];
  onboardingCompletedAt: ISODateTime | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type PlayerPatch = Partial<
  Pick<
    PlayerRecord,
    "displayName" | "avatarId" | "onboardingCompletedAt" | "accountStatus"
  >
>;

export interface PlayerRepository {
  /**
   * Returns the player linked to `authUid`, creating it exactly once.
   * Must be atomic: concurrent calls for the same UID yield one record.
   */
  getOrCreate(
    identity: { authUid: string; collegeEmail: string },
    now: ISODateTime,
  ): Promise<PlayerRecord>;
  findById(id: PlayerId): Promise<PlayerRecord | undefined>;
  update(
    id: PlayerId,
    patch: PlayerPatch,
    now: ISODateTime,
  ): Promise<PlayerRecord>;
}

/**
 * In-process repository. Atomic because Node runs the map lookup and insert
 * in one synchronous step. Data is lost on restart; runtime uses the
 * PostgreSQL implementation keyed by the unique Firebase auth UID.
 */
export function createInMemoryPlayerRepository(
  generateId: () => PlayerId = () => `player_${randomUUID()}`,
): PlayerRepository {
  const byId = new Map<PlayerId, PlayerRecord>();
  const idByAuthUid = new Map<string, PlayerId>();

  return {
    async getOrCreate({ authUid, collegeEmail }, now) {
      const existingId = idByAuthUid.get(authUid);
      const existing = existingId && byId.get(existingId);
      if (existing) return { ...existing };

      const record: PlayerRecord = {
        id: generateId(),
        authUid,
        collegeEmail,
        displayName: "",
        avatarId: DEFAULT_AVATAR_ID,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        onboardingCompletedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      byId.set(record.id, record);
      idByAuthUid.set(authUid, record.id);
      return { ...record };
    },

    async findById(id) {
      const record = byId.get(id);
      return record && { ...record };
    },

    async update(id, patch, now) {
      const record = byId.get(id);
      if (!record) throw new Error("Player not found");
      const updated = { ...record, ...patch, updatedAt: now };
      byId.set(id, updated);
      return { ...updated };
    },
  };
}

export function createPostgresPlayerRepository(pool: Pool): PlayerRepository {
  const toRecord = (row: {
    id: string;
    auth_uid: string;
    college_email: string;
    display_name: string;
    avatar_id: string;
    eligibility_status: string;
    account_status: string;
    onboarding_completed_at: Date | null;
    created_at: Date;
    updated_at: Date;
  }): PlayerRecord => ({
    id: row.id as PlayerId,
    authUid: row.auth_uid,
    collegeEmail: row.college_email,
    displayName: row.display_name,
    avatarId: row.avatar_id as AvatarId,
    eligibilityStatus: row.eligibility_status as Player["eligibilityStatus"],
    accountStatus: row.account_status as Player["accountStatus"],
    onboardingCompletedAt: row.onboarding_completed_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  });

  return {
    async getOrCreate({ authUid, collegeEmail }, now) {
      const result = await pool.query<Parameters<typeof toRecord>[0]>(
        `INSERT INTO players (
           id, auth_uid, college_email, avatar_id, eligibility_status,
           account_status, created_at, updated_at
         )
         VALUES ($1, $2, $3, $4, 'eligible', 'active', $5, $5)
         ON CONFLICT (auth_uid) DO UPDATE SET auth_uid = EXCLUDED.auth_uid
         RETURNING *`,
        [
          `player_${randomUUID()}`,
          authUid,
          collegeEmail,
          DEFAULT_AVATAR_ID,
          now,
        ],
      );
      return toRecord(result.rows[0]!);
    },

    async findById(id) {
      const result = await pool.query<Parameters<typeof toRecord>[0]>(
        "SELECT * FROM players WHERE id = $1",
        [id],
      );
      const row = result.rows[0];
      return row ? toRecord(row) : undefined;
    },

    async update(id, patch, now) {
      const columns: Record<keyof PlayerPatch, string> = {
        displayName: "display_name",
        avatarId: "avatar_id",
        onboardingCompletedAt: "onboarding_completed_at",
        accountStatus: "account_status",
      };
      const assignments: string[] = [];
      const values: unknown[] = [id];
      for (const [key, column] of Object.entries(columns) as [
        keyof PlayerPatch,
        string,
      ][]) {
        const value = patch[key];
        if (value === undefined) continue;
        values.push(value);
        assignments.push(`${column} = $${values.length}`);
      }
      values.push(now);
      assignments.push(`updated_at = $${values.length}`);

      const result = await pool.query<Parameters<typeof toRecord>[0]>(
        `UPDATE players SET ${assignments.join(", ")} WHERE id = $1 RETURNING *`,
        values,
      );
      const row = result.rows[0];
      if (!row) throw new Error("Player not found");
      return toRecord(row);
    },
  };
}
