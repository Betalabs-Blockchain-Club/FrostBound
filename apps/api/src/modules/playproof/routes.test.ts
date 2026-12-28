/** Proof of play over the real routes: a script that skips the card is refused. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "../activities/service.js";
import { PlayProofService } from "./service.js";

const auth = new InMemorySessionResolver();
for (const [name, roles] of [
  ["alice", []],
  ["bob", []],
  ["admin", ["admin"]],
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
const playProof = new PlayProofService({
  secret: "route-test",
  minSeconds: { activity: 0, daily_quest: 0 },
});
const server = createApiServer({ auth, activities, players, playProof });
let base = "";

beforeAll(async () => {
  for (const name of ["alice", "bob"])
    await players.getOrCreate(
      { authUid: name, collegeEmail: `${name}@college.test` },
      "2026-12-01T00:00:00.000Z",
    );
  await new Promise<void>((resolve) => server.listen(0, resolve));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

async function call<T = Record<string, unknown>>(
  who: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
) {
  const response = await fetch(`${base}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      authorization: `Bearer token_${who}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await response.json()) as {
    data?: T;
    error?: { code: string };
  };
  return { status: response.status, data: json.data as T, error: json.error };
}
const balance = (who: string) =>
  activities.ledger.getBalanceOf(`player_${who}`, "snowflakes");

async function openActivity(who: string) {
  const list = await call<{
    activities: { status: string; activity: { id: string } }[];
  }>(who, "/v1/activities");
  const id = list.data.activities.find((a) => a.status === "available")!
    .activity.id;
  return id;
}

describe("a reward claim needs a ticket from opening the card", () => {
  it("refuses a bare call to the completion route and pays nothing", async () => {
    const id = await openActivity("alice");
    const before = balance("alice");
    const result = await call("alice", `/v1/activities/${id}/complete`, {
      idempotencyKey: "script_key_1",
    });
    expect(result.status).toBe(409);
    expect(result.error?.code).toBe("PLAY_TICKET_REQUIRED");
    expect(balance("alice")).toBe(before);
  });

  it("pays once for a real ticket, and refuses it a second time", async () => {
    const id = await openActivity("bob");
    const started = await call<{ ticket: string }>("bob", "/v1/play/start", {
      kind: "activity",
      id,
    });
    expect(started.status).toBe(200);
    const header = { "x-play-ticket": started.data.ticket };
    const first = await call(
      "bob",
      `/v1/activities/${id}/complete`,
      { idempotencyKey: "real_key_1" },
      header,
    );
    expect(first.status).toBeLessThan(300);
    const again = await call(
      "bob",
      `/v1/activities/${id}/complete`,
      { idempotencyKey: "real_key_2" },
      header,
    );
    expect(again.error?.code).toBe("PLAY_TICKET_USED");
  });

  it("rejects a made-up card when asking for a ticket", async () => {
    for (const body of [
      { kind: "nope", id: "act_a" },
      { kind: "activity", id: "../../x" },
      { kind: "activity" },
    ])
      expect((await call("alice", "/v1/play/start", body)).status).toBe(400);
  });
});

describe("an account that keeps skipping the card is paused", () => {
  it("holds rewards, tells admins, and lets an admin release it", async () => {
    const id = await openActivity("alice");
    for (let i = 0; i < 7; i++)
      await call("alice", `/v1/activities/${id}/complete`, {
        idempotencyKey: `spam_key_${i}`,
      });
    const paused = await call("alice", `/v1/activities/${id}/complete`, {
      idempotencyKey: "spam_key_after",
    });
    expect(paused.status).toBe(403);
    expect(paused.error?.code).toBe("REWARDS_ON_HOLD");
    expect(
      (await call("alice", "/v1/play/start", { kind: "activity", id })).status,
    ).toBe(403);

    // Players cannot see or clear holds; admins can.
    expect(
      (await call("alice", "/v1/admin/moderation/reward-holds")).status,
    ).toBe(403);
    const list = await call<{ items: { playerId: string }[] }>(
      "admin",
      "/v1/admin/moderation/reward-holds",
    );
    expect(list.data.items.map((h) => h.playerId)).toContain("player_alice");
    expect(
      (
        await call(
          "alice",
          "/v1/admin/moderation/reward-holds/player_alice/release",
          {},
        )
      ).status,
    ).toBe(403);
    const released = await call(
      "admin",
      "/v1/admin/moderation/reward-holds/player_alice/release",
      {},
    );
    expect(released.status).toBe(200);
    expect(
      (await call("alice", "/v1/play/start", { kind: "activity", id })).status,
    ).toBe(200);
  });
});
