import type {
  CottageDecorationPurchaseResult,
  CottageConfiguration,
  DiaryEntry,
  DiaryEntryInput,
  ItemCatalogueEntry,
  PlayerInventorySnapshot,
  PublicWish,
  VillageState,
  Wish,
  WishVisibility,
} from "@frostbound/contracts";
import { ApiRequestError, requestApi } from "../../lib/api.js";

export interface PlayerSpacesApi {
  getVillageState(): Promise<VillageState>;
  getCatalogue(): Promise<ItemCatalogueEntry[]>;
  getInventory(): Promise<PlayerInventorySnapshot>;
  getCottage(): Promise<CottageConfiguration>;
  setCottageAnchor(
    anchorId: string,
    itemId: string | null,
  ): Promise<CottageConfiguration>;
  setCottageVisitVisibility(
    visibility: CottageConfiguration["visitVisibility"],
  ): Promise<CottageConfiguration>;
  purchaseCottageDecoration(
    itemId: string,
    idempotencyKey: string,
  ): Promise<CottageDecorationPurchaseResult>;
  getDiaryEntries(): Promise<DiaryEntry[]>;
  createDiaryEntry(input: DiaryEntryInput): Promise<DiaryEntry>;
  updateDiaryEntry(id: string, input: DiaryEntryInput): Promise<DiaryEntry>;
  deleteDiaryEntry(id: string): Promise<void>;
  getPublicWishes(): Promise<PublicWish[]>;
  getMyWishes(): Promise<Wish[]>;
  submitWish(content: string, visibility: WishVisibility): Promise<Wish>;
}

export function createPlayerSpacesApi(options: {
  getToken: (forceRefresh?: boolean) => Promise<string>;
  fetcher?: typeof fetch;
  baseUrl?: string;
}): PlayerSpacesApi {
  async function call<T>(
    path: string,
    init: RequestInit = {},
    authenticated = true,
  ): Promise<T> {
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const headers = new Headers(init.headers);
      if (authenticated)
        headers.set(
          "authorization",
          `Bearer ${await options.getToken(attempt > 0)}`,
        );
      if (init.body) headers.set("content-type", "application/json");
      try {
        const response = await requestApi<T>(
          path,
          { ...init, headers },
          options.fetcher,
          options.baseUrl,
        );
        return response.data;
      } catch (error) {
        if (
          authenticated &&
          attempt === 0 &&
          error instanceof ApiRequestError &&
          error.code === "SESSION_EXPIRED"
        )
          continue;
        throw error;
      }
    }
    throw new Error("Unreachable API retry state");
  }

  return {
    getVillageState: () => call("/v1/village/state", {}, false),
    getCatalogue: async () => {
      const response = await call<{ items: ItemCatalogueEntry[] }>(
        "/v1/item-catalogue",
        {},
        false,
      );
      return response.items;
    },
    getInventory: () =>
      call<PlayerInventorySnapshot & { playerId: string }>("/v1/inventory"),
    getCottage: () => call<CottageConfiguration>("/v1/me/cottage"),
    setCottageAnchor: (anchorId, itemId) =>
      call<CottageConfiguration>(
        `/v1/me/cottage/anchors/${encodeURIComponent(anchorId)}`,
        {
          method: "PUT",
          body: JSON.stringify({ itemId }),
        },
      ),
    setCottageVisitVisibility: (visibility) =>
      call<CottageConfiguration>("/v1/me/cottage/visit-visibility", {
        method: "PUT",
        body: JSON.stringify({ visibility }),
      }),
    purchaseCottageDecoration: (itemId, idempotencyKey) =>
      call<CottageDecorationPurchaseResult>(
        "/v1/me/cottage/decoration-purchases",
        {
          method: "POST",
          body: JSON.stringify({ itemId, idempotencyKey }),
        },
      ),
    getDiaryEntries: async () => {
      const response = await call<{ items: DiaryEntry[] }>("/v1/diary/entries");
      return response.items;
    },
    createDiaryEntry: (input) =>
      call("/v1/diary/entries", {
        method: "POST",
        body: JSON.stringify(input),
      }),
    updateDiaryEntry: (id, input) =>
      call(`/v1/diary/entries/${encodeURIComponent(id)}`, {
        method: "PATCH",
        body: JSON.stringify(input),
      }),
    deleteDiaryEntry: async (id) => {
      await call(`/v1/diary/entries/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
    },
    getPublicWishes: async () => {
      const response = await call<{ items: PublicWish[] }>("/v1/wishes");
      return response.items;
    },
    getMyWishes: async () => {
      const response = await call<{ items: Wish[] }>("/v1/wishes/mine");
      return response.items;
    },
    submitWish: (content, visibility) =>
      call("/v1/wishes", {
        method: "POST",
        body: JSON.stringify({ content, visibility }),
      }),
  };
}
