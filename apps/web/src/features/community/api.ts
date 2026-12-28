import type {} from "@frostbound/contracts";
import type { GameApi, GameOverview } from "../admin/GameOps.js";
import type {
  AdminAuditEvent,
  CommunityFeedItem,
  CommunityReportReason,
  ModerationAction,
  ModerationQueueItem,
  StaffRole,
} from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../../lib/api.js";

export interface ModerationWish {
  id: string;
  content: string;
  createdAt: string;
  playerId: string;
  hidden: boolean;
}

export interface PlayerWarningNotice {
  id: string;
  message: string;
  issuedAt: string;
}

export interface RewardHoldItem {
  playerId: string;
  reason: string;
  strikes: number;
  flaggedAt: string;
}

export interface CommunityApi {
  /** Staff: every public wish, hidden ones too, and who is locked. */
  listWishesForModeration?(): Promise<{
    items: ModerationWish[];
    locked: { playerId: string; reason: string }[];
  }>;
  /** Staff: accounts whose rewards are paused for scripted-looking claims. */
  listRewardHolds?(): Promise<RewardHoldItem[]>;
  releaseRewardHold?(playerId: string): Promise<void>;
  /** Staff: player ID to college email, for the given players. */
  playerEmails?(ids: readonly string[]): Promise<Record<string, string>>;
  setWishHidden?(wishId: string, hidden: boolean): Promise<void>;
  warnPlayer?(playerId: string, message: string): Promise<void>;
  setMessagingLocked?(
    playerId: string,
    locked: boolean,
    reason: string,
  ): Promise<void>;
  /** The player's own unread warnings. */
  getMyWarnings?(): Promise<PlayerWarningNotice[]>;
  acknowledgeWarning?(warningId: string): Promise<void>;
  getFeed(): Promise<CommunityFeedItem[]>;
  setSupported(wishId: string, supported: boolean): Promise<CommunityFeedItem>;
  reportWish(
    wishId: string,
    reason: CommunityReportReason,
    details: string,
  ): Promise<void>;
  getAdminContext(): Promise<{ roles: StaffRole[]; modules: string[] }>;
  getGame?: GameApi["getGame"];
  changeGame?: GameApi["changeGame"];
  getAnnouncements?(): Promise<{
    items: Array<{ id: string; title: string; body: string }>;
  }>;
  getModerationQueue(): Promise<ModerationQueueItem[]>;
  getAuditEvents(): Promise<AdminAuditEvent[]>;
  moderate(
    reportId: string,
    action: ModerationAction,
    reason: string,
  ): Promise<void>;
}

export function createCommunityApi(options: {
  getToken: (forceRefresh?: boolean) => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): CommunityApi {
  async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = new Headers(init.headers);
      headers.set(
        "authorization",
        `Bearer ${await options.getToken(attempt > 0)}`,
      );
      if (init.body) headers.set("content-type", "application/json");
      try {
        const result = await requestApi<T>(
          path,
          { ...init, headers },
          options.fetcher,
          options.baseUrl,
        );
        return result.data;
      } catch (error) {
        if (
          attempt === 0 &&
          error instanceof ApiRequestError &&
          error.code === "SESSION_EXPIRED"
        ) {
          continue;
        }
        throw error;
      }
    }
    throw new Error("Unreachable API retry state");
  }

  return {
    async getFeed() {
      const result = await call<{ items: CommunityFeedItem[] }>(
        "/v1/community/feed",
      );
      return result.items;
    },
    setSupported: (wishId, supported) =>
      call(`/v1/community/wishes/${encodeURIComponent(wishId)}/support`, {
        method: "POST",
        body: JSON.stringify({ supported }),
      }),
    reportWish: async (wishId, reason, details) => {
      await call("/v1/community/reports", {
        method: "POST",
        body: JSON.stringify({ wishId, reason, details }),
      });
    },
    getGame: () => call("/v1/admin/game") as Promise<GameOverview>,
    changeGame: (
      section: string,
      target: string,
      value: unknown,
      reason: string,
    ) =>
      call(`/v1/admin/game/${section}/${encodeURIComponent(target)}`, {
        method: "PUT",
        body: JSON.stringify({ value, reason }),
      }),
    getAnnouncements: () =>
      call("/v1/announcements") as Promise<{
        items: Array<{ id: string; title: string; body: string }>;
      }>,
    getAdminContext: () =>
      call("/v1/admin/context") as Promise<{
        roles: StaffRole[];
        modules: string[];
      }>,
    async getModerationQueue() {
      const result = await call<{ items: ModerationQueueItem[] }>(
        "/v1/admin/moderation/reports",
      );
      return result.items;
    },
    listWishesForModeration: () =>
      call("/v1/admin/moderation/wishes") as Promise<{
        items: ModerationWish[];
        locked: { playerId: string; reason: string }[];
      }>,
    listRewardHolds: async () =>
      (
        (await call("/v1/admin/moderation/reward-holds")) as {
          items: RewardHoldItem[];
        }
      ).items,
    releaseRewardHold: async (playerId) => {
      await call(
        `/v1/admin/moderation/reward-holds/${encodeURIComponent(playerId)}/release`,
        { method: "POST", body: JSON.stringify({}) },
      );
    },
    playerEmails: async (ids) => {
      // The server refuses addresses over 2,048 characters: ask in batches.
      const emails: Record<string, string> = {};
      for (let start = 0; start < ids.length; start += 20) {
        const batch = ids.slice(start, start + 20).join(",");
        const result = (await call(
          `/v1/admin/moderation/player-emails?ids=${encodeURIComponent(batch)}`,
        )) as { emails: Record<string, string> };
        Object.assign(emails, result.emails);
      }
      return emails;
    },
    setWishHidden: async (wishId, hidden) => {
      await call(
        `/v1/admin/moderation/wishes/${encodeURIComponent(wishId)}/hidden`,
        { method: "POST", body: JSON.stringify({ hidden }) },
      );
    },
    warnPlayer: async (playerId, message) => {
      await call(
        `/v1/admin/moderation/players/${encodeURIComponent(playerId)}/warn`,
        { method: "POST", body: JSON.stringify({ message }) },
      );
    },
    setMessagingLocked: async (playerId, locked, reason) => {
      await call(
        `/v1/admin/moderation/players/${encodeURIComponent(playerId)}/${locked ? "lock" : "unlock"}`,
        { method: "POST", body: JSON.stringify({ reason }) },
      );
    },
    getMyWarnings: async () =>
      (await call<{ items: PlayerWarningNotice[] }>("/v1/me/warnings")).items,
    acknowledgeWarning: async (warningId) => {
      await call(
        `/v1/me/warnings/${encodeURIComponent(warningId)}/acknowledge`,
        { method: "POST", body: "{}" },
      );
    },
    async getAuditEvents() {
      const result = await call<{ items: AdminAuditEvent[] }>(
        "/v1/admin/audit",
      );
      return result.items;
    },
    moderate: async (reportId, action, reason) => {
      await call(
        `/v1/admin/moderation/reports/${encodeURIComponent(reportId)}`,
        {
          method: "POST",
          body: JSON.stringify({ action, reason }),
        },
      );
    },
  };
}
