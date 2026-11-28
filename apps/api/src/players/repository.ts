import { randomUUID } from "node:crypto";
import {
  DEFAULT_AVATAR_ID,
  type AvatarId,
  type ISODateTime,
  type Player,
  type PlayerId,
} from "@frostbound/contracts";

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
 * in one synchronous step. Data is lost on restart, so production needs a
 * durable implementation (Firestore transaction keyed by auth UID).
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
