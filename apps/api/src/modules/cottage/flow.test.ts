/** Buying furniture through to a visitor seeing it, over the real routes. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ActivityService } from "../activities/service.js";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { COTTAGE_PRODUCTS } from "../market/cottageItems.js";

const auth = new InMemorySessionResolver();
for (const name of ["alice", "bob"])
  auth.registerSession(`token_${name}`, {
    playerId: `player_${name}`,
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
const activities = new ActivityService();
for (const name of ["alice", "bob"])
  activities.ledger.credit({
    playerId: `player_${name}`,
    grants: [{ resource: "snowflakes", quantity: 2000 }],
    sourceType: "admin_adjustment",
    sourceId: "fixture",
    reason: "Test fixture",
    idempotencyKey: `fixture_${name}`,
    timestamp: "2026-12-01T00:00:00.000Z",
  });
const players = {
  findById: async (id: string) => ({
    id,
    displayNameOrAlias: id,
    avatarId: "avatar_default",
    onboardingCompletedAt: "2026-12-01T00:00:00.000Z",
    accountStatus: "active",
  }),
};
const server = createApiServer({
  auth,
  activities,
  players: players as never,
  optionalFeatures: { cottageVisiting: true },
  // This test buys and places every piece in the shop in one go, far faster
  // than a player could; the limits themselves are tested in security/.
  security: { userWritesPerMinute: 100_000, userReadsPerMinute: 100_000 },
});
let base = "";

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call<T>(
  who: string,
  path: string,
  method = "GET",
  body?: unknown,
): Promise<{ status: number; data: T }> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer token_${who}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await response.json()) as { data: T };
  return { status: response.status, data: json.data };
}
type Cottage = { anchors: Record<string, string | null> };
type Item = { id: string; compatibleAnchorIds: string[] };

const buy = (who: string, itemId: string) =>
  call(who, "/v1/me/cottage/decoration-purchases", "POST", {
    itemId,
    idempotencyKey: `${who}_${itemId}`,
  });
const place = (who: string, anchor: string, itemId: string | null) =>
  call<Cottage>(who, `/v1/me/cottage/anchors/${anchor}`, "PUT", { itemId });

describe("cottage furnishing, from shop to visitor", () => {
  it("buys, owns, places and keeps every piece of furniture", async () => {
    const catalogue = (
      await call<{ items: Item[] }>("alice", "/v1/item-catalogue")
    ).data.items;
    for (const [id] of COTTAGE_PRODUCTS) {
      const slot = catalogue.find((item) => item.id === id)!
        .compatibleAnchorIds[0]!;
      expect(slot, id).toBeDefined();
      expect((await place("alice", slot, id)).status, id).not.toBe(200);
      expect((await buy("alice", id)).status, id).toBe(200);
      const placed = await place("alice", slot, id);
      expect(placed.status, id).toBe(200);
      expect(placed.data.anchors[slot]).toBe(id);
      const saved = await call<Cottage>("alice", "/v1/me/cottage");
      expect(saved.data.anchors[slot]).toBe(id);
      expect((await place("alice", slot, null)).status).toBe(200);
      expect((await place("alice", slot, id)).status).toBe(200);
    }
  });

  it("never mixes two players' cottages or ownership", async () => {
    const bobs = (await call<Cottage>("bob", "/v1/me/cottage")).data;
    expect(Object.values(bobs.anchors).filter(Boolean)).toEqual([]);
    const before = (await call<Cottage>("alice", "/v1/me/cottage")).data;
    // Alice owning a sofa does not let Bob place one.
    expect((await place("bob", "cottage_sofa", "sofa_red")).status).not.toBe(
      200,
    );
    // The wreath is something only Bob buys.
    expect((await buy("bob", "pine_wreath")).status).toBe(200);
    expect(
      (await place("bob", "cottage_door_wreath", "pine_wreath")).status,
    ).toBe(200);
    expect(
      (await place("alice", "cottage_door_wreath", "pine_wreath")).status,
    ).not.toBe(200);
    const alices = (await call<Cottage>("alice", "/v1/me/cottage")).data;
    expect(alices.anchors).toEqual(before.anchors);
  });

  it("shows a public cottage to visitors and hides a private one", async () => {
    const visit = () =>
      call<{ cottage: Cottage }>("bob", "/v1/visitors/cottages/player_alice");
    const visibility = (value: string) =>
      call("alice", "/v1/me/cottage/visit-visibility", "PUT", {
        visibility: value,
      });
    expect((await visit()).status).toBe(404);
    expect((await visibility("public")).status).toBe(200);
    const mine = (await call<Cottage>("alice", "/v1/me/cottage")).data;
    const seen = (await visit()).data.cottage;
    expect(seen.anchors).toEqual(mine.anchors);
    expect(Object.values(seen.anchors)).not.toContain("pine_wreath");
    expect((await visibility("private")).status).toBe(200);
    expect((await visit()).status).toBe(404);
  });
});
