import type {
  CottageVisit,
  KitchenSnapshot,
  OptionalFeatureFlags,
  PostOfficeMessage,
  PostOfficeMessageReport,
  SantaMessageList,
  SantaModerationAction,
  SantaOverview,
  SantaPairingResult,
  SantaReport,
  SantaReportReason,
  SantaSendResult,
  SantaState,
} from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../../lib/api.js";

export interface OptionalFeatureApi {
  getFlags(): Promise<OptionalFeatureFlags>;
  getMessages(): Promise<PostOfficeMessage[]>;
  sendMessage(input: {
    recipientPlayerId: string;
    content: string;
    giftTokens: 0 | 1;
    idempotencyKey: string;
  }): Promise<PostOfficeMessage>;
  getBlocks(): Promise<string[]>;
  addBlock(playerId: string): Promise<string[]>;
  removeBlock(playerId: string): Promise<string[]>;
  reportMessage(
    messageId: string,
    reason: "spam" | "harassment" | "unsafe" | "other",
    details: string,
  ): Promise<void>;
  getMessageReports(): Promise<PostOfficeMessageReport[]>;
  moderateMessage(
    reportId: string,
    action: "remove" | "dismiss",
    reason: string,
  ): Promise<void>;
  getSanta(): Promise<SantaState>;
  joinSanta(): Promise<SantaState>;
  leaveSanta(): Promise<SantaState>;
  getSantaMessages(after?: string | null): Promise<SantaMessageList>;
  sendSantaMessage(content: string): Promise<SantaSendResult>;
  reportSantaMessage(
    messageId: string,
    reason: SantaReportReason,
    details: string,
  ): Promise<void>;
  getSantaOverview(): Promise<SantaOverview>;
  setSantaRegistration(open: boolean, reason: string): Promise<SantaOverview>;
  runSantaPairing(reason: string): Promise<SantaPairingResult>;
  getSantaReports(): Promise<SantaReport[]>;
  moderateSantaReport(
    reportId: string,
    action: SantaModerationAction,
    reason: string,
  ): Promise<SantaReport>;
  getKitchen(): Promise<KitchenSnapshot>;
  contributeKitchen(idempotencyKey: string): Promise<KitchenSnapshot>;
  getCottageVisit(playerId: string): Promise<CottageVisit>;
}

export function createOptionalFeatureApi(options: {
  getToken: (forceRefresh?: boolean) => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): OptionalFeatureApi {
  async function call<T>(
    path: string,
    init: RequestInit = {},
    authenticated = true,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = new Headers(init.headers);
      if (authenticated) {
        headers.set(
          "authorization",
          `Bearer ${await options.getToken(attempt > 0)}`,
        );
      }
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
          authenticated &&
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
    async getFlags() {
      const result = await call<{ optional: OptionalFeatureFlags }>(
        "/v1/features",
        {},
        false,
      );
      return result.optional;
    },
    async getMessages() {
      const result = await call<{ items: PostOfficeMessage[] }>(
        "/v1/post-office/messages",
      );
      return result.items;
    },
    sendMessage: (input) =>
      call("/v1/post-office/messages", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    async getBlocks() {
      const result = await call<{ items: string[] }>("/v1/post-office/blocks");
      return result.items;
    },
    async addBlock(playerId) {
      const result = await call<{ items: string[] }>("/v1/post-office/blocks", {
        method: "POST",
        body: JSON.stringify({ playerId }),
      });
      return result.items;
    },
    async removeBlock(playerId) {
      const result = await call<{ items: string[] }>(
        `/v1/post-office/blocks/${encodeURIComponent(playerId)}`,
        { method: "DELETE" },
      );
      return result.items;
    },
    reportMessage: async (messageId, reason, details) => {
      await call(
        `/v1/post-office/messages/${encodeURIComponent(messageId)}/report`,
        {
          method: "POST",
          body: JSON.stringify({ reason, details }),
        },
      );
    },
    async getMessageReports() {
      const result = await call<{ items: PostOfficeMessageReport[] }>(
        "/v1/admin/post-office/reports",
      );
      return result.items;
    },
    moderateMessage: async (reportId, action, reason) => {
      await call(
        `/v1/admin/post-office/reports/${encodeURIComponent(reportId)}`,
        { method: "POST", body: JSON.stringify({ action, reason }) },
      );
    },
    async getSanta() {
      return (await call<{ santa: SantaState }>("/v1/secret-santa/me")).santa;
    },
    async joinSanta() {
      return (
        await call<{ santa: SantaState }>("/v1/secret-santa/join", {
          method: "POST",
          body: "{}",
        })
      ).santa;
    },
    async leaveSanta() {
      return (
        await call<{ santa: SantaState }>("/v1/secret-santa/leave", {
          method: "POST",
          body: "{}",
        })
      ).santa;
    },
    getSantaMessages: (after) =>
      call(
        `/v1/secret-santa/messages${after ? `?after=${encodeURIComponent(after)}` : ""}`,
      ),
    sendSantaMessage: (content) =>
      call("/v1/secret-santa/messages", {
        method: "POST",
        body: JSON.stringify({ content }),
      }),
    reportSantaMessage: async (messageId, reason, details) => {
      await call(
        `/v1/secret-santa/messages/${encodeURIComponent(messageId)}/report`,
        { method: "POST", body: JSON.stringify({ reason, details }) },
      );
    },
    async getSantaOverview() {
      return (
        await call<{ overview: SantaOverview }>(
          "/v1/admin/secret-santa/overview",
        )
      ).overview;
    },
    async setSantaRegistration(open, reason) {
      return (
        await call<{ overview: SantaOverview }>(
          "/v1/admin/secret-santa/registration",
          { method: "POST", body: JSON.stringify({ open, reason }) },
        )
      ).overview;
    },
    runSantaPairing: (reason) =>
      call("/v1/admin/secret-santa/pair", {
        method: "POST",
        body: JSON.stringify({ reason }),
      }),
    async getSantaReports() {
      return (
        await call<{ items: SantaReport[] }>("/v1/admin/secret-santa/reports")
      ).items;
    },
    moderateSantaReport: (reportId, action, reason) =>
      call(`/v1/admin/secret-santa/reports/${encodeURIComponent(reportId)}`, {
        method: "POST",
        body: JSON.stringify({ action, reason }),
      }),
    getKitchen: () => call("/v1/kitchen"),
    contributeKitchen: (idempotencyKey) =>
      call("/v1/kitchen/contributions", {
        method: "POST",
        body: JSON.stringify({ recipeId: "winter_supper", idempotencyKey }),
      }),
    getCottageVisit: (playerId) =>
      call(`/v1/visitors/cottages/${encodeURIComponent(playerId)}`),
  };
}
