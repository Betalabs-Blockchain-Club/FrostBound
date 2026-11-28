import type { Me, Player, PublicPlayer } from "@frostbound/contracts";
import type { PlayerRecord } from "./repository.js";

/**
 * Explicit field-by-field projections. Never spread a PlayerRecord into a
 * response: that would leak `authUid` and `collegeEmail`.
 */
export function toPlayer(record: PlayerRecord): Player {
  return {
    id: record.id,
    displayName: record.displayName,
    avatarId: record.avatarId,
    eligibilityStatus: record.eligibilityStatus,
    accountStatus: record.accountStatus,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function toMe(record: PlayerRecord): Me {
  return {
    player: toPlayer(record),
    onboardingComplete: record.onboardingCompletedAt !== null,
  };
}

export function toPublicPlayer(record: PlayerRecord): PublicPlayer {
  return {
    id: record.id,
    displayNameOrAlias: record.displayName,
    avatarId: record.avatarId,
    // Achievements and contributions are filled in by later modules.
    publicAchievements: [],
    publicContributionSummary: 0,
    publicVisibility: true,
    updatedAt: record.updatedAt,
  };
}
