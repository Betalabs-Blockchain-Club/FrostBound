import type {
  AdminAuditEvent,
  CommunityFeedItem,
  CommunityReportReason,
  ModerationAction,
  ModerationQueueItem,
  StaffRole,
} from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../../lib/api.js";

export interface CommunityApi {
  getFeed(): Promise<CommunityFeedItem[]>;
  setSupported(wishId: string, supported: boolean): Promise<CommunityFeedItem>;
  reportWish(
    wishId: string,
    reason: CommunityReportReason,
    details: string,
  ): Promise<void>;
  getAdminContext(): Promise<{ roles: StaffRole[]; modules: string[] }>;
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
