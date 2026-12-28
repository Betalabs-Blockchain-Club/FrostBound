/** Stock that opens at higher player levels, over the real routes. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PREMIUM_ITEMS,
  PREMIUM_PRICE,
  type ItemCatalogueEntry,
  type PlayerLevel,
} from "@frostbound/contracts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "../activities/service.js";
import { COTTAGE_PRODUCTS } from "./cottageItems.js";

const auth = new InMemorySessionResolver();
auth.registerSession("token_dana", {
  playerId: "player_dana",
  eligibilityStatus: "eligible",
  accountStatus: "active",
  roles: [],
});
const players = createInMemoryPlayerRepository(() => "player_dana");
const activities = new ActivityService();
const server = createApiServer({ auth, activities, players });
let base = "";

beforeAll(async () => {
  const now = "2026-12-01T00:00:00.000Z";
  await players.getOrCreate(
    { authUid: "dana", collegeEmail: "dana@college.test" },
    now,
  );
  await activities.ledger.credit({
    playerId: "player_dana",
    grants: [{ resource: "snowflakes", quantity: 5000 }],
    sourceType: "admin_adjustment",
    sourceId: "fixture",
    reason: "Test fixture",
    idempotencyKey: "fixture_dana",
    timestamp: now,
  });
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call<T>(path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: "Bearer token_dana",
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await response.json()) as {
    data: T;
    error?: { code: string };
  };
  return { status: response.status, data: json.data, error: json.error };
}
const buy = (itemId: string) =>
  call("/v1/me/cottage/decoration-purchases", {
    itemId,
    idempotencyKey: `dana_${itemId}`,
  });
const byLevel = (level: number) =>
  PREMIUM_ITEMS.find((item) => item.level === level)!;

describe("the shops' level-locked stock", () => {
  it("is four pieces in each of five shops, one per level, rising in price", () => {
    expect(PREMIUM_ITEMS).toHaveLength(20);
    expect(new Set(PREMIUM_ITEMS.map((i) => i.id)).size).toBe(20);
    const taken = new Set(COTTAGE_PRODUCTS.map(([id]) => id));
    for (const item of PREMIUM_ITEMS) expect(taken.has(item.id)).toBe(false);
    for (const shop of new Set(PREMIUM_ITEMS.map((i) => i.shop))) {
      const rows = PREMIUM_ITEMS.filter((i) => i.shop === shop);
      expect(rows.map((i) => i.level)).toEqual([2, 3, 4, 5]);
      expect(rows.map((i) => i.price)).toEqual(Object.values(PREMIUM_PRICE));
    }
  });

  it("is listed with its level and price", async () => {
    const { data } = await call<{ items: ItemCatalogueEntry[] }>(
      "/v1/item-catalogue",
    );
    for (const item of PREMIUM_ITEMS) {
      const entry = data.items.find((e) => e.id === item.id);
      expect(entry, item.id).toMatchObject({
        requiredLevel: item.level,
        snowflakePrice: item.price,
        available: true,
      });
      expect(entry!.compatibleAnchorIds.length).toBeGreaterThan(0);
    }
  });

  it("refuses a purchase below the level, and charges nothing", async () => {
    const level2 = byLevel(2);
    const before = activities.ledger.getBalanceOf("player_dana", "snowflakes");
    const refused = await buy(level2.id);
    expect(refused.status).toBe(403);
    expect(refused.error?.code).toBe("LEVEL_TOO_LOW");
    expect(activities.ledger.getBalanceOf("player_dana", "snowflakes")).toBe(
      before,
    );
  });

  it("opens each piece once the player reaches its level", async () => {
    // Spend 100 on ordinary furniture to reach level 2.
    let spent = 0;
    for (const [id, , , , price] of COTTAGE_PRODUCTS) {
      if (spent >= 100) break;
      const before = activities.ledger.getBalanceOf(
        "player_dana",
        "snowflakes",
      );
      expect((await buy(id)).status, id).toBe(200);
      spent +=
        before - activities.ledger.getBalanceOf("player_dana", "snowflakes");
      void price;
    }
    expect(
      (await call<PlayerLevel>("/v1/me/level")).data.level,
    ).toBeGreaterThanOrEqual(2);
    const level2 = byLevel(2);
    expect((await buy(level2.id)).status).toBe(200);
    // A level 5 piece is still out of reach.
    expect((await buy(byLevel(5).id)).error?.code).toBe("LEVEL_TOO_LOW");
  });
});
