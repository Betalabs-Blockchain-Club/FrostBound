import { afterEach, describe, expect, it } from "vitest";
import { createActivitiesApi } from "../features/activities/api.js";
import { createPlayerSpacesApi } from "../features/playerSpaces/api.js";
import { createAuthenticatedApiRequest, setApiTransport } from "../lib/api.js";
import { createDemoFetch } from "./backend.js";
import { createDemoStore } from "./store.js";

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

const getToken = async () => "demo";
const baseUrl = "http://demo.invalid";

describe("demo backend behind the real API clients", () => {
  afterEach(() => setApiTransport(null));

  function start(storage = memoryStorage()) {
    setApiTransport(createDemoFetch(createDemoStore(storage)));
    return {
      storage,
      spaces: createPlayerSpacesApi({ getToken, baseUrl }),
      activities: createActivitiesApi({ getToken, baseUrl }),
      request: createAuthenticatedApiRequest({ getToken, baseUrl }),
    };
  }

  it("serves every feature's read route", async () => {
    const { request } = start();
    for (const path of [
      "me",
      "features",
      "village/state",
      "activities",
      "quests/today",
      "inventory",
      "item-catalogue",
      "me/cottage",
      "diary/entries",
      "wishes",
      "wishes/mine",
      "community/feed",
      "tree/state",
      "leaderboards?limit=25",
      "achievements/me",
      "catalogue",
      "wallet/status",
      "observatory/feed",
      "kitchen",
      "post-office/messages",
      "post-office/blocks",
      "secret-santa/me",
      "visitors/cottages/demo-ivy",
    ])
      await expect(request(`/v1/${path}`), path).resolves.toBeTruthy();
  });

  it("persists changes across a reload", async () => {
    const first = start();
    await first.spaces.submitWish("More snow", "public");
    await first.spaces.setCottageAnchor("cottage_door_wreath", "pine_wreath");
    await first.activities.completeActivity(
      (await first.activities.listActivities()).activities.find(
        (entry) => entry.status === "available",
      )!.activity.id,
      "key-1",
    );
    const { balances } = await first.activities.listActivities();

    const again = start(first.storage);
    expect((await again.spaces.getMyWishes())[0]?.content).toBe("More snow");
    expect((await again.spaces.getCottage()).anchors.cottage_door_wreath).toBe(
      "pine_wreath",
    );
    expect((await again.activities.listActivities()).balances).toEqual(
      balances,
    );
  });

  it("simulates a purchase from quote to owned item", async () => {
    const { request, spaces } = start();
    const post = (path: string, body: object) =>
      request<{ id: string }>(path, {
        method: "POST",
        body: JSON.stringify(body),
      });
    const quote = await post("/v1/purchase-quotes", { itemId: "golden_star" });
    await post("/v1/wallet/sponsored-purchase", { quoteId: quote.id });
    await post("/v1/purchases/submit-hash", {
      quoteId: quote.id,
      transactionHash: "0xabc",
    });
    expect(
      (await spaces.getInventory()).ownedItems.map((item) => item.itemId),
    ).toContain("golden_star");
  });

  it("answers unknown routes itself instead of reaching a server", async () => {
    const { request } = start();
    await expect(request("/v1/admin/context")).rejects.toMatchObject({
      code: "STAFF_ROLE_REQUIRED",
    });
    await expect(request("/v1/unknown")).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
