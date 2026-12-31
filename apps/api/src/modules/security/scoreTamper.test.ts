/**
 * Scores, levels and the village cannot be edited from a browser: every number
 * is worked out on the server, and a player's requests are checked and capped.
 * These drive the real routes as an ordinary player.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  MAX_TREE_GIFT,
  type PlayerLevel,
  type TreeState,
} from "@frostbound/contracts";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "../activities/service.js";

const auth = new InMemorySessionResolver();
for (const [name, roles] of [
  ["alice", []],
  ["bob", []],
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
const server = createApiServer({ auth, activities, players });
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
      grants: [{ resource: "snowflakes", quantity: 500 }],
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

async function call<T = unknown>(
  who: string,
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      authorization: `Bearer token_${who}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let data: T | undefined;
  try {
    data = (JSON.parse(text) as { data: T }).data;
  } catch {
    data = undefined;
  }
  return { status: response.status, data, text };
}
const balance = (who: string) =>
  activities.ledger.getBalanceOf(`player_${who}`, "snowflakes");
const level = async (who: string) =>
  (await call<PlayerLevel>(who, "/v1/me/level")).data!;
const village = async () =>
  (await call<TreeState>("alice", "/v1/community/level")).data!;

describe("a player cannot write their own score", () => {
  it("has no way to set a level, rank, village stage or balance", async () => {
    const before = { level: await level("alice"), village: await village() };
    const heldBefore = balance("alice");
    const forged = {
      level: 99,
      lifetimeSpent: 999999,
      communityLevel: 999,
      stage: 4,
      snowflakes: 999999,
      playerId: "player_alice",
    };
    for (const path of [
      "/v1/me/level",
      "/v1/leaderboards",
      "/v1/community/level",
      "/v1/tree/state",
      "/v1/me/balances",
      "/v1/activities/ledger",
    ])
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const { status } = await call("alice", path, forged, method);
        expect(status, `${method} ${path}`).toBeGreaterThanOrEqual(400);
      }
    expect(balance("alice")).toBe(heldBefore);
    expect(await level("alice")).toEqual(before.level);
    expect(await village()).toEqual(before.village);
  });

  it("cannot reach the staff routes", async () => {
    for (const [method, path, body] of [
      ["GET", "/v1/admin/moderation/player-emails?ids=player_bob", undefined],
      ["GET", "/v1/admin/moderation/wishes", undefined],
      ["POST", "/v1/admin/moderation/players/player_bob/lock", { reason: "x" }],
      [
        "POST",
        "/v1/admin/moderation/players/player_bob/warn",
        { message: "x" },
      ],
      ["POST", "/v1/admin/refunds", { playerId: "player_alice" }],
    ] as const) {
      const result = await call("alice", path, body, method);
      expect(result.status, `${method} ${path}`).toBe(403);
      expect(result.text).not.toContain("@college.test");
    }
  });
});

describe("spending is checked on the server", () => {
  const contribute = (
    who: string,
    quantity: unknown,
    key: string,
    extra = {},
  ) =>
    call(who, "/v1/tree/contributions", {
      resource: "snowflakes",
      quantity,
      idempotencyKey: key,
      ...extra,
    });

  it("refuses a bad quantity and leaves everything unchanged", async () => {
    const held = balance("alice");
    const lvl = await level("alice");
    let n = 0;
    for (const quantity of [
      -1,
      0,
      1.5,
      "5",
      1e21,
      MAX_TREE_GIFT + 1,
      null,
      NaN,
    ])
      expect(
        (await contribute("alice", quantity, `bad_${++n}_key`)).status,
        String(quantity),
      ).toBe(400);
    expect(balance("alice")).toBe(held);
    expect(await level("alice")).toEqual(lvl);
  });

  it("cannot spend more than the balance", async () => {
    const held = balance("bob");
    await activities.ledger.debit({
      playerId: "player_bob",
      grants: [{ resource: "snowflakes", quantity: held - 5 }],
      sourceType: "admin_adjustment",
      sourceId: "fixture",
      reason: "Test fixture",
      idempotencyKey: "drain_bob",
      timestamp: "2026-12-01T00:00:00.000Z",
    });
    const result = await contribute("bob", 100, "overspend_key");
    expect(result.status).toBeGreaterThanOrEqual(400);
    expect(balance("bob")).toBe(5);
  });

  it("takes the money from the signed-in player, whatever the body says", async () => {
    const aliceBefore = balance("alice");
    const bobBefore = balance("bob");
    const result = await contribute("alice", 3, "other_player_key", {
      playerId: "player_bob",
      level: 99,
    });
    expect([200, 201, 400]).toContain(result.status);
    expect(balance("bob")).toBe(bobBefore);
    if (result.status !== 400) expect(balance("alice")).toBe(aliceBefore - 3);
  });

  it("charges once when a request is repeated with the same key", async () => {
    const before = balance("alice");
    await contribute("alice", 2, "same_key_twice");
    await contribute("alice", 2, "same_key_twice");
    expect(balance("alice")).toBe(before - 2);
  });
});

describe("earning is decided by the server", () => {
  type Listed = {
    status: string;
    activity: {
      id: string;
      reward: { resources: { resource: string; quantity: number }[] };
    };
  };

  it("pays the catalogue reward, not a number the client sends", async () => {
    const list = await call<{ activities: Listed[] }>(
      "alice",
      "/v1/activities",
    );
    const activity = list.data?.activities.find(
      (entry) => entry.status === "available",
    );
    expect(activity, "an activity is available to complete").toBeDefined();
    const reward =
      activity!.activity.reward.resources.find(
        (r) => r.resource === "snowflakes",
      )?.quantity ?? 0;
    const before = balance("alice");
    const result = await call(
      "alice",
      `/v1/activities/${activity!.activity.id}/complete`,
      {
        idempotencyKey: "forged_reward_1",
        reward: {
          resources: [{ resource: "snowflakes", quantity: 1_000_000 }],
        },
        score: 1_000_000,
        quantity: 1_000_000,
      },
    );
    // Refused, or paid exactly the catalogue's own amount: never the forged one.
    if (result.status < 400) expect(balance("alice") - before).toBe(reward);
    else expect(balance("alice")).toBe(before);
  });

  it("does not pay again for the same completion key", async () => {
    const list = await call<{ activities: Listed[] }>("bob", "/v1/activities");
    const activity = list.data?.activities.find(
      (entry) => entry.status === "available",
    );
    expect(activity).toBeDefined();
    const path = `/v1/activities/${activity!.activity.id}/complete`;
    const before = balance("bob");
    await call("bob", path, { idempotencyKey: "replay_key_1" });
    const once = balance("bob");
    await call("bob", path, { idempotencyKey: "replay_key_1" });
    expect(balance("bob")).toBe(once);
    expect(once).toBeGreaterThanOrEqual(before);
  });
});
