import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ActivityService } from "./activities/service.js";
import { InMemorySessionResolver } from "../middleware/auth.js";
import { InMemoryInventoryGrantSink } from "./inventory/grants.js";
import { VillageStateService } from "./village/service.js";
import { createApiServer } from "../server.js";

describe("player spaces and community APIs", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("token_alice", {
    playerId: "player_alice",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  auth.registerSession("token_bob", {
    playerId: "player_bob",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  const inventory = new InMemoryInventoryGrantSink();
  inventory.grantPurchasedItem("player_alice", {
    itemId: "pine_wreath",
    quantity: 1,
    sourcePurchaseId: "purchase_test_1",
    grantedAt: "2026-12-01T00:00:00.000Z",
    leaderboardPointsAwarded: 0,
  });
  inventory.grantPurchasedItem("player_alice", {
    itemId: "golden_star",
    quantity: 1,
    sourcePurchaseId: "purchase_test_2",
    grantedAt: "2026-12-01T00:00:00.000Z",
    leaderboardPointsAwarded: 0,
  });

  let now = new Date("2026-12-01T12:00:00.000Z");
  const activities = new ActivityService();
  activities.ledger.credit({
    playerId: "player_alice",
    grants: [{ resource: "snowflakes", quantity: 65 }],
    sourceType: "admin_adjustment",
    sourceId: "cottage_purchase_fixture",
    reason: "Cottage purchase test fixture",
    idempotencyKey: "cottage_purchase_fixture",
    timestamp: "2026-12-01T00:00:00.000Z",
  });
  activities.ledger.credit({
    playerId: "player_alice",
    grants: [{ resource: "snowflakes", quantity: 8 }],
    sourceType: "admin_adjustment",
    sourceId: "test_fixture",
    reason: "Seed tree contribution test",
    idempotencyKey: "tree_test_fixture",
    timestamp: now.toISOString(),
  });
  const villageState = new VillageStateService(() => now);
  const server = createApiServer({
    auth,
    activities,
    inventory,
    villageState,
    now: () => now,
  });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind test server");
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      ),
  );

  function request(
    path: string,
    token = "token_alice",
    init: RequestInit = {},
  ) {
    return fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        authorization: `Bearer ${token}`,
        ...(init.body ? { "content-type": "application/json" } : {}),
        ...init.headers,
      },
    });
  }

  it("serves only manifest-backed public village state", async () => {
    const response = await fetch(`${baseUrl}/v1/village/state`);
    const body = (await response.json()) as {
      data: {
        mapVersion: string;
        locations: Array<{ locationId: string; visualStateIds: string[] }>;
      };
    };
    expect(response.status).toBe(200);
    expect(body.data.mapVersion).toBe("v1");
    expect(body.data.locations).toContainEqual({
      locationId: "common_tree",
      visualStateIds: ["tree_stage_0"],
    });

    const contribution = await request(
      "/v1/tree/contributions",
      "token_alice",
      {
        method: "POST",
        body: JSON.stringify({
          resource: "snowflakes",
          quantity: 8,
          idempotencyKey: "village_state_test",
        }),
      },
    );
    expect(contribution.status).toBe(201);
    const updatedState = (await (
      await fetch(`${baseUrl}/v1/village/state`)
    ).json()) as {
      data: {
        locations: Array<{ locationId: string; visualStateIds: string[] }>;
      };
    };
    expect(
      updatedState.data.locations.find(
        (location) => location.locationId === "common_tree",
      )?.visualStateIds,
    ).toEqual(["tree_stage_1"]);

    expect(
      (
        await request("/v1/village/state", "token_alice", {
          method: "POST",
          body: JSON.stringify({
            locationId: "common_tree",
            visualStateIds: ["anything"],
          }),
        })
      ).status,
    ).toBe(404);
    expect(villageState.getPublicState().locations).toContainEqual({
      locationId: "common_tree",
      visualStateIds: ["tree_stage_1"],
    });
  });

  it("returns catalogue and inventory from server-owned grants only", async () => {
    const catalogueResponse = await fetch(`${baseUrl}/v1/item-catalogue`);
    const catalogue = (await catalogueResponse.json()) as {
      data: {
        items: Array<{ id: string; category: string; available: boolean }>;
      };
    };
    expect(catalogue.data.items.map((item) => item.id)).toContain(
      "pine_wreath",
    );

    const aliceResponse = await request("/v1/inventory");
    const alice = (await aliceResponse.json()) as {
      data: { ownedItems: Array<{ itemId: string; quantity: number }> };
    };
    expect(alice.data.ownedItems).toContainEqual(
      expect.objectContaining({ itemId: "pine_wreath", quantity: 1 }),
    );
    expect((await request("/v1/inventory", "token_bob")).status).toBe(200);
    const bob = (await (
      await request("/v1/inventory", "token_bob")
    ).json()) as { data: { ownedItems: unknown[] } };
    expect(bob.data.ownedItems).toEqual([]);
    expect(
      (
        await request("/v1/inventory", "token_alice", {
          method: "POST",
          body: JSON.stringify({ itemId: "pine_wreath", quantity: 99 }),
        })
      ).status,
    ).toBe(404);
  });

  it("restricts cottage placement to owned items and compatible fixed anchors", async () => {
    const place = (token: string, anchor: string, itemId: string | null) =>
      request(`/v1/me/cottage/anchors/${anchor}`, token, {
        method: "PUT",
        body: JSON.stringify({ itemId }),
      });

    expect(
      (await place("token_alice", "cottage_door_wreath", "pine_wreath")).status,
    ).toBe(200);
    expect(
      (
        await request(
          "/v1/me/cottage/anchors/cottage_window_left",
          "token_alice",
          {
            method: "PUT",
            body: JSON.stringify({
              itemId: "golden_star",
              x: 25,
              y: 80,
              playerId: "player_bob",
            }),
          },
        )
      ).status,
    ).toBe(400);
    const saved = (await (await request("/v1/me/cottage")).json()) as {
      data: { anchors: Record<string, string | null>; updatedAt: string };
    };
    expect(saved.data.anchors.cottage_door_wreath).toBe("pine_wreath");
    expect(saved.data.updatedAt).toBe(now.toISOString());
    const otherPlayer = (await (
      await request("/v1/me/cottage", "token_bob")
    ).json()) as { data: { anchors: Record<string, string | null> } };
    expect(otherPlayer.data.anchors.cottage_door_wreath).toBeNull();
    expect(
      (await place("token_alice", "cottage_window_left", "pine_wreath")).status,
    ).toBe(400);
    expect(
      (await place("token_bob", "cottage_door_wreath", "pine_wreath")).status,
    ).toBe(403);
    expect(
      (await place("token_alice", "cottage_not_a_slot", "pine_wreath")).status,
    ).toBe(400);
    expect(
      (await place("token_alice", "cottage_door_wreath", null)).status,
    ).toBe(200);
    const cottage = (await (await request("/v1/me/cottage")).json()) as {
      data: { anchors: Record<string, string | null> };
    };
    expect(cottage.data.anchors.cottage_door_wreath).toBeNull();
  });

  it("charges the catalogue snowflake price once and records the ledger debit", async () => {
    const purchase = () =>
      request("/v1/me/cottage/decoration-purchases", "token_alice", {
        method: "POST",
        body: JSON.stringify({
          itemId: "snowflake_ornament",
          idempotencyKey: "snowflake_ornament_test_1",
        }),
      });

    expect((await purchase()).status).toBe(200);
    expect((await purchase()).status).toBe(200);
    expect(activities.ledger.getBalanceOf("player_alice", "snowflakes")).toBe(
      45,
    );
    expect(
      activities.ledger
        .getLedgerEntries("player_alice")
        .items.filter(
          (entry) =>
            entry.sourceType === "cottage_purchase" && entry.delta === -20,
        ),
    ).toHaveLength(1);
    expect(
      inventory
        .getOwnedItems("player_alice")
        .filter((item) => item.itemId === "snowflake_ornament")
        .reduce((quantity, item) => quantity + item.quantity, 0),
    ).toBe(1);
  });

  it("sells one of each, and sells keepsakes", async () => {
    const buy = (itemId: string, key: string) =>
      request("/v1/me/cottage/decoration-purchases", "token_alice", {
        method: "POST",
        body: JSON.stringify({ itemId, idempotencyKey: key }),
      });
    const before = activities.ledger.getBalanceOf("player_alice", "snowflakes");
    // Two requests at once for the same keepsake: one succeeds.
    const both = await Promise.all([
      buy("swirl_lollipop", "lollipop_key_one"),
      buy("swirl_lollipop", "lollipop_key_two"),
    ]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(activities.ledger.getBalanceOf("player_alice", "snowflakes")).toBe(
      before - 20,
    );
    expect((await buy("swirl_lollipop", "lollipop_key_new")).status).toBe(409);
    expect(
      inventory
        .getOwnedItems("player_alice")
        .filter((item) => item.itemId === "swirl_lollipop"),
    ).toHaveLength(1);
  });

  it("saves one look per player and refuses clothes not owned", async () => {
    const save = (body: unknown, token = "token_alice") =>
      request("/v1/me/avatar", token, {
        method: "PUT",
        body: JSON.stringify(body),
      });
    const look = {
      body: "child",
      wear: { hat: "pirate-hat" },
      colours: { hat: "#112233" },
    };
    expect((await save(look)).status).toBe(400);
    expect((await save({ ...look, wear: { hat: "scarf" } })).status).toBe(400);
    activities.ledger.credit({
      playerId: "player_alice",
      grants: [{ resource: "snowflakes", quantity: 200 }],
      sourceType: "admin_adjustment",
      sourceId: "wardrobe_fixture",
      reason: "Wardrobe test fixture",
      idempotencyKey: "wardrobe_fixture",
      timestamp: "2026-12-01T00:00:00.000Z",
    });
    const bought = await request(
      "/v1/me/cottage/decoration-purchases",
      "token_alice",
      {
        method: "POST",
        body: JSON.stringify({
          itemId: "wear_pirate_hat",
          idempotencyKey: "wear_pirate_hat_test",
        }),
      },
    );
    expect(bought.status).toBe(200);
    expect((await request("/v1/inventory")).status).toBe(200);
    expect((await save(look)).status).toBe(200);
    const read = (await (await request("/v1/me/avatar")).json()) as {
      data: unknown;
    };
    expect(read.data).toEqual(look);

    const keep = (outfits: unknown) =>
      request("/v1/me/avatar/outfits", "token_alice", {
        method: "PUT",
        body: JSON.stringify({ outfits }),
      });
    const mine = { name: "Sea day", wear: look.wear, colours: look.colours };
    expect((await keep([mine])).status).toBe(200);
    expect((await keep([{ ...mine, wear: { hat: "antlers" } }])).status).toBe(
      400,
    );
    expect((await keep([mine, mine])).status).toBe(400);
    const kept = (await (await request("/v1/me/avatar/outfits")).json()) as {
      data: unknown;
    };
    expect(kept.data).toEqual([mine]);
  });

  it("keeps diary entries private and supports owner-only draft editing and deletion", async () => {
    const create = await request("/v1/diary/entries", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        title: "First snow",
        content: "The village is quiet tonight.",
        status: "draft",
      }),
    });
    expect(create.status).toBe(201);
    const created = (await create.json()) as { data: { id: string } };
    const entryId = created.data.id;

    const bobList = (await (
      await request("/v1/diary/entries", "token_bob")
    ).json()) as { data: { items: unknown[] } };
    expect(bobList.data.items).toEqual([]);
    expect(
      (
        await request(`/v1/diary/entries/${entryId}`, "token_bob", {
          method: "PATCH",
          body: JSON.stringify({
            title: "Stolen",
            content: "No",
            status: "saved",
          }),
        })
      ).status,
    ).toBe(404);

    const update = await request(
      `/v1/diary/entries/${entryId}`,
      "token_alice",
      {
        method: "PATCH",
        body: JSON.stringify({
          title: "First snow",
          content: "The lights are on.",
          status: "saved",
        }),
      },
    );
    expect(update.status).toBe(200);
    expect(
      (
        await request(`/v1/diary/entries/${entryId}`, "token_alice", {
          method: "DELETE",
        })
      ).status,
    ).toBe(200);
    expect((await fetch(`${baseUrl}/v1/diary/entries`)).status).toBe(401);
  });

  it("validates wish visibility, omits anonymous identity and limits spam", async () => {
    const privateWish = await request("/v1/wishes", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        content: "A peaceful winter",
        visibility: "private",
      }),
    });
    expect(privateWish.status).toBe(201);
    now = new Date(now.getTime() + 4000);
    const anonymousWish = await request("/v1/wishes", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        content: "Snow for everyone",
        visibility: "anonymous_public",
      }),
    });
    expect(anonymousWish.status).toBe(201);
    now = new Date(now.getTime() + 4000);
    await request("/v1/wishes", "token_bob", {
      method: "POST",
      body: JSON.stringify({
        content: "A warm welcome",
        visibility: "public",
      }),
    });

    const publicWishes = (await (
      await request("/v1/wishes", "token_bob")
    ).json()) as {
      data: {
        items: Array<Record<string, unknown>>;
      };
    };
    expect(publicWishes.data.items).toHaveLength(2);
    const anonymous = publicWishes.data.items.find(
      (wish) => wish.visibility === "anonymous_public",
    );
    expect(anonymous).not.toHaveProperty("author");
    expect(
      publicWishes.data.items.some((wish) => wish.visibility === "private"),
    ).toBe(false);

    const aliceWishes = (await (await request("/v1/wishes/mine")).json()) as {
      data: { items: Array<{ visibility: string }> };
    };
    expect(aliceWishes.data.items.map((wish) => wish.visibility)).toContain(
      "private",
    );
    const bobsWishes = (await (
      await request("/v1/wishes/mine", "token_bob")
    ).json()) as { data: { items: unknown[] } };
    expect(bobsWishes.data.items).toEqual([
      expect.objectContaining({ visibility: "public" }),
    ]);

    now = new Date(now.getTime() + 4000);
    expect(
      (
        await request("/v1/wishes", "token_alice", {
          method: "POST",
          body: JSON.stringify({
            content: "Bad visibility",
            visibility: "world",
          }),
        })
      ).status,
    ).toBe(400);

    for (let index = 0; index < 3; index += 1) {
      now = new Date(now.getTime() + 4000);
      await request("/v1/wishes", "token_alice", {
        method: "POST",
        body: JSON.stringify({
          content: `Additional wish ${index}`,
          visibility: "private",
        }),
      });
    }
    now = new Date(now.getTime() + 4000);
    const limited = await request("/v1/wishes", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        content: "One too many wishes",
        visibility: "private",
      }),
    });
    expect(limited.status).toBe(429);
  });
});
