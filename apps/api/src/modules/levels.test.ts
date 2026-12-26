/** Player and community levels over the real routes. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PlayerLevel, TreeState } from "@frostbound/contracts";
import { InMemorySessionResolver } from "../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../players/repository.js";
import { createApiServer } from "../server.js";
import { ActivityService } from "./activities/service.js";
import { COTTAGE_PRODUCTS } from "./market/cottageItems.js";
import { ProgressionService } from "./progression/service.js";

const auth = new InMemorySessionResolver();
for (const [name, roles] of [
  ["alice", []],
  ["bob", []],
  ["admin", ["admin"]],
  ["mod", ["moderator"]],
] as const)
  auth.registerSession(`token_${name}`, {
    playerId: `player_${name}`,
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [...roles],
  });

const ids = ["player_alice", "player_bob"];
const players = createInMemoryPlayerRepository(() => ids.shift()!);
const activities = new ActivityService();
const server = createApiServer({
  auth,
  activities,
  players,
  optionalFeatures: { cottageVisiting: true },
});
let base = "";

beforeAll(async () => {
  const now = "2026-12-01T00:00:00.000Z";
  for (const name of ["alice", "bob"]) {
    await players.getOrCreate(
      { authUid: name, collegeEmail: `${name}@college.test` },
      now,
    );
    await activities.ledger.credit({
      playerId: `player_${name}`,
      grants: [{ resource: "snowflakes", quantity: 2000 }],
      sourceType: "admin_adjustment",
      sourceId: "fixture",
      reason: "Test fixture",
      idempotencyKey: `fixture_${name}`,
      timestamp: now,
    });
  }
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call<T>(who: string, path: string, body?: unknown) {
  const response = await fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      authorization: `Bearer token_${who}`,
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const json = (await response.json()) as { data: T };
  return { status: response.status, data: json.data };
}
const level = async (who: string) =>
  (await call<PlayerLevel>(who, "/v1/me/level")).data;
const village = async () =>
  (await call<TreeState>("alice", "/v1/community/level")).data;
const balance = (who: string) =>
  activities.ledger.getBalanceOf(`player_${who}`, "snowflakes");
const buy = (who: string, itemId: string, key = `${who}_${itemId}`) =>
  call<{ purchase: { sourcePurchaseId?: string } }>(
    who,
    "/v1/me/cottage/decoration-purchases",
    {
      itemId,
      idempotencyKey: key,
    },
  );

describe("levels from purchases", () => {
  it("counts each settled purchase once, and only those", async () => {
    expect(await level("alice")).toMatchObject({ level: 1, lifetimeSpent: 0 });
    const item = COTTAGE_PRODUCTS[0]![0];
    const before = balance("alice");
    expect((await buy("alice", item)).status).toBe(200);
    const price = before - balance("alice");
    // The same request again, then the same item under a new key.
    await buy("alice", item);
    await buy("alice", item, "alice_second_try");
    expect((await level("alice")).lifetimeSpent).toBe(price);
    expect((await buy("alice", "no_such_item")).status).not.toBe(200);
    expect((await level("alice")).lifetimeSpent).toBe(price);
  });

  it("does not count a purchase that could not be paid for", async () => {
    await activities.ledger.debit({
      playerId: "player_bob",
      grants: [{ resource: "snowflakes", quantity: balance("bob") }],
      sourceType: "admin_adjustment",
      sourceId: "fixture",
      reason: "Test fixture",
      idempotencyKey: "empty_bob",
      timestamp: "2026-12-01T00:00:00.000Z",
    });
    expect((await buy("bob", COTTAGE_PRODUCTS[0]![0])).status).toBe(409);
    expect((await level("bob")).lifetimeSpent).toBe(0);
  });

  it("adds up spending, raises the village, and ranks by level", async () => {
    let spent = (await level("alice")).lifetimeSpent;
    for (const [id] of COTTAGE_PRODUCTS.slice(1)) {
      const before = balance("alice");
      expect((await buy("alice", id)).status, id).toBe(200);
      spent += before - balance("alice");
    }
    const now = await level("alice");
    expect(now.lifetimeSpent).toBe(spent);
    expect(now.level).toBeGreaterThanOrEqual(3);
    expect(spent % 10).toBe(0);
    expect(await village()).toMatchObject({
      eligiblePlayers: 2,
      communityLevel: now.level - 1,
    });
    const board = await call<{
      entries: { playerId: string; level: number; lifetimeSpent: number }[];
    }>("bob", "/v1/leaderboards");
    expect(board.data.entries.map((e) => e.playerId)).toEqual([
      "player_alice",
      "player_bob",
    ]);
    expect(board.data.entries[0]).toMatchObject({ lifetimeSpent: spent });
  });

  it("drops players who stop being eligible, and takes them back", async () => {
    const before = await village();
    await players.update(
      "player_alice",
      { accountStatus: "suspended" },
      "2026-12-02T00:00:00.000Z",
    );
    expect(await village()).toMatchObject({
      eligiblePlayers: 1,
      // The village keeps what it reached, though a player has gone.
      communityLevel: before.communityLevel,
    });
    await players.update(
      "player_alice",
      { accountStatus: "active" },
      "2026-12-03T00:00:00.000Z",
    );
    expect((await village()).communityLevel).toBe(before.communityLevel);
  });

  it("refunds once, by an admin, with a reason, and takes the item back", async () => {
    const [id] = COTTAGE_PRODUCTS[0]!;
    const spent = (await level("alice")).lifetimeSpent;
    const held = balance("alice");
    const body = {
      playerId: "player_alice",
      sourcePurchaseId: "",
      reason: "Bought by mistake",
    };
    body.sourcePurchaseId = (
      await call<{
        purchases: { itemId: string; sourcePurchaseId: string }[];
      }>("admin", "/v1/admin/purchases?playerId=player_alice")
    ).data.purchases.find((p) => p.itemId === id)!.sourcePurchaseId;
    expect((await call("alice", "/v1/admin/refunds", body)).status).toBe(403);
    expect((await call("mod", "/v1/admin/refunds", body)).status).toBe(403);
    expect(
      (await call("admin", "/v1/admin/refunds", { ...body, reason: "" }))
        .status,
    ).toBe(400);
    const refund = await call<{ refunded: number }>(
      "admin",
      "/v1/admin/refunds",
      body,
    );
    expect(refund.status).toBe(200);
    expect((await call("admin", "/v1/admin/refunds", body)).status).toBe(409);
    const { refunded } = refund.data;
    expect(balance("alice")).toBe(held + refunded);
    expect((await level("alice")).lifetimeSpent).toBe(spent - refunded);
    const owned = await call<{ ownedItems: { itemId: string }[] }>(
      "alice",
      "/v1/inventory",
    );
    expect(owned.data.ownedItems.some((i) => i.itemId === id)).toBe(false);
  });
});

describe("staff see player emails", () => {
  it("gives an admin the email of each player and refuses a player", async () => {
    const ask =
      "/v1/admin/moderation/player-emails?ids=player_alice,player_bob";
    const admin = await call<{ emails: Record<string, string> }>("admin", ask);
    expect(admin.status).toBe(200);
    expect(admin.data.emails).toEqual({
      player_alice: "alice@college.test",
      player_bob: "bob@college.test",
    });
    const mod = await call<{ emails: Record<string, string> }>("mod", ask);
    expect(mod.status).toBe(200);
    expect((await call("alice", ask)).status).toBe(403);
  });
});

describe("leaderboard pages", () => {
  it("pages through every player, with global ranks and a total", async () => {
    const progression = new ProgressionService(
      new ActivityService(),
      undefined,
      undefined,
      undefined,
      async () =>
        Array.from({ length: 7 }, (_, i) => ({
          playerId: `p${i}`,
          lifetimeSpent: (7 - i) * 10,
        })),
    );
    const first = await progression.getLeaderboard(3);
    expect(first).toMatchObject({ total: 7, offset: 0 });
    expect(first.entries.map((e) => e.rank)).toEqual([1, 2, 3]);
    const second = await progression.getLeaderboard(3, new Date(), 3);
    expect(second.entries.map((e) => e.rank)).toEqual([4, 5, 6]);
    expect(second.offset).toBe(3);
    const last = await progression.getLeaderboard(3, new Date(), 6);
    expect(last.entries.map((e) => e.rank)).toEqual([7]);
    const seen = [...first.entries, ...second.entries, ...last.entries];
    expect(new Set(seen.map((e) => e.playerId)).size).toBe(7);
    // A bad offset starts from the top; the page size is still capped.
    expect((await progression.getLeaderboard(3, new Date(), -4)).offset).toBe(
      0,
    );
    expect((await progression.getLeaderboard(3, new Date(), 1.5)).offset).toBe(
      0,
    );
    expect((await progression.getLeaderboard(9999)).entries).toHaveLength(7);
  });
});

describe("village stage", () => {
  it("moves through all four stages as players spend", async () => {
    const spent = new Map<string, number>();
    const progression = new ProgressionService(
      new ActivityService(),
      undefined,
      undefined,
      undefined,
      async () =>
        Array.from({ length: 200 }, (_, i) => ({
          playerId: `p${i}`,
          lifetimeSpent: spent.get(`p${i}`) ?? 0,
        })),
    );
    const raise = (count: number, amount: number) => {
      for (let i = 0; i < count; i++) spent.set(`p${i}`, amount);
    };
    const stage = async () => (await progression.getTreeState()).currentStage;
    expect(await stage()).toBe(1);
    // Every player at level 2 is one level-up, and the targets are 30/70/130.
    raise(29, 100);
    expect(await stage()).toBe(1);
    raise(30, 100);
    expect(await stage()).toBe(2);
    raise(70, 100);
    expect(await stage()).toBe(3);
    raise(130, 100);
    expect(await stage()).toBe(4);
    expect((await progression.getTreeState()).nextMilestone).toBeNull();
  });

  it("keeps the stage when players are refunded or leave", async () => {
    const spent = new Map<string, number>();
    let players = 200;
    const progression = new ProgressionService(
      new ActivityService(),
      undefined,
      undefined,
      undefined,
      async () =>
        Array.from({ length: players }, (_, i) => ({
          playerId: `p${i}`,
          lifetimeSpent: spent.get(`p${i}`) ?? 0,
        })),
    );
    for (let i = 0; i < 40; i++) spent.set(`p${i}`, 100);
    const state = async () => progression.getTreeState();
    expect((await state()).currentStage).toBe(2);
    expect((await state()).communityLevel).toBe(40);
    // Refunds: everyone's spending goes away.
    spent.clear();
    expect(await state()).toMatchObject({
      currentStage: 2,
      communityLevel: 40,
    });
    // The players leave.
    players = 5;
    expect(await state()).toMatchObject({
      currentStage: 2,
      communityLevel: 40,
    });
    // New progress still counts once it passes the old best.
    players = 200;
    for (let i = 0; i < 45; i++) spent.set(`p${i}`, 100);
    expect((await state()).communityLevel).toBe(45);
  });
});
