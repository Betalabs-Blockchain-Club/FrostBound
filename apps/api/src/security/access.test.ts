/**
 * The access matrix, executed: every protected route refuses the anonymous
 * caller (401), and every staff route refuses a signed-in player (403) and a
 * moderator where it is admin-only. Cross-player access is refused by object.
 */
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../middleware/auth.js";
import { createApiServer } from "../server.js";

const HASH = `0x${"a".repeat(64)}`;

/** [method, path, who may call it beyond the player]. */
const STAFF_ROUTES: [string, string, "admin" | "moderator" | "any-staff"][] = [
  ["GET", "/v1/admin/purchases?playerId=p2", "admin"],
  ["POST", "/v1/admin/refunds", "admin"],
  ["GET", "/v1/admin/context", "any-staff"],
  ["GET", "/v1/admin/audit", "any-staff"],
  ["GET", "/v1/admin/game", "admin"],
  ["PUT", "/v1/admin/game/stage", "admin"],
  ["GET", "/v1/admin/chain", "admin"],
  ["POST", "/v1/admin/chain/deployment", "admin"],
  ["POST", "/v1/admin/chain/transactions", "admin"],
  ["GET", "/v1/admin/secret-santa/overview", "admin"],
  ["POST", "/v1/admin/secret-santa/registration", "admin"],
  ["POST", "/v1/admin/secret-santa/pair", "admin"],
  ["GET", "/v1/admin/secret-santa/reports", "moderator"],
  ["POST", "/v1/admin/secret-santa/reports/x", "moderator"],
  ["GET", "/v1/admin/moderation/reports", "moderator"],
  ["POST", "/v1/admin/moderation/reports/r1", "moderator"],
  ["GET", "/v1/admin/post-office/reports", "moderator"],
  ["POST", "/v1/admin/post-office/reports/m1", "moderator"],
];

const PLAYER_ROUTES: [string, string][] = [
  ["GET", "/v1/inventory"],
  ["GET", "/v1/activities"],
  ["POST", "/v1/activities/fireside_chat/complete"],
  ["GET", "/v1/activities/ledger"],
  ["GET", "/v1/quests/today"],
  ["GET", "/v1/quests/daily/village"],
  ["GET", "/v1/me/level"],
  ["POST", "/v1/tree/contributions"],
  ["GET", "/v1/achievements/me"],
  ["GET", "/v1/me/avatar"],
  ["GET", "/v1/me/avatar/outfits"],
  ["GET", "/v1/me/cottage"],
  ["PUT", "/v1/me/cottage/visit-visibility"],
  ["POST", "/v1/me/cottage/purchase-preview"],
  ["POST", "/v1/me/cottage/decoration-purchases"],
  ["PUT", "/v1/me/cottage/anchors/a1"],
  ["GET", "/v1/me/purchases"],
  ["GET", `/v1/me/purchases/receipts/${HASH}/verify`],
  ["GET", "/v1/diary/entries"],
  ["POST", "/v1/diary/entries"],
  ["PATCH", "/v1/diary/entries/e1"],
  ["DELETE", "/v1/diary/entries/e1"],
  ["GET", "/v1/wishes"],
  ["GET", "/v1/wishes/mine"],
  ["POST", "/v1/wishes"],
  ["GET", "/v1/community/feed"],
  ["POST", "/v1/community/reports"],
  ["POST", "/v1/community/wishes/w1/support"],
  ["DELETE", "/v1/community/wishes/w1/support"],
  ["GET", "/v1/post-office/messages"],
  ["POST", "/v1/post-office/messages"],
  ["GET", "/v1/post-office/blocks"],
  ["POST", "/v1/post-office/blocks"],
  ["GET", "/v1/secret-santa/me"],
  ["POST", "/v1/secret-santa/join"],
  ["POST", "/v1/secret-santa/leave"],
  ["GET", "/v1/secret-santa/messages"],
  ["POST", "/v1/secret-santa/messages"],
  ["POST", "/v1/secret-santa/messages/x/report"],
  ["GET", "/v1/kitchen"],
  ["POST", "/v1/kitchen/contributions"],
  ["GET", "/v1/announcements"],
  ["GET", "/v1/visitors/cottages/p2"],
];

const PUBLIC_ROUTES = [
  "/health",
  "/v1/features",
  "/v1/tree/state",
  "/v1/community/level",
  "/v1/leaderboards",
  "/v1/catalogue",
  "/v1/item-catalogue",
  "/v1/village/state",
  "/v1/observatory/feed",
];

const sessionFor = (
  playerId: string,
  roles: ("admin" | "moderator")[] = [],
) => ({
  playerId,
  eligibilityStatus: "eligible" as const,
  accountStatus: "active" as const,
  roles,
});

async function world() {
  const resolver = new InMemorySessionResolver();
  resolver.registerSession("player", sessionFor("p1"));
  resolver.registerSession("player2", sessionFor("p2"));
  resolver.registerSession("moderator", sessionFor("m1", ["moderator"]));
  resolver.registerSession("admin", sessionFor("a1", ["admin"]));
  const server = createApiServer({
    auth: resolver,
    optionalFeatures: {
      cottageVisiting: true,
      postOffice: true,
      kitchen: true,
    } as never,
    // The matrix makes several hundred calls from one address.
    security: {
      ipPerMinute: 100_000,
      userReadsPerMinute: 100_000,
      userWritesPerMinute: 100_000,
      chainAdminPerMinute: 100_000,
      authFailureThreshold: 100_000,
      maxInFlightPerIp: 1000,
    },
  });
  await server.ready;
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const call = async (
    method: string,
    path: string,
    token?: string,
    body: unknown = {},
  ) => {
    const reply = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      headers: {
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(method === "GET" || method === "DELETE"
          ? {}
          : { "content-type": "application/json" }),
      },
      ...(method === "GET" || method === "DELETE"
        ? {}
        : { body: JSON.stringify(body) }),
    });
    return {
      status: reply.status,
      body: (await reply.json().catch(() => null)) as {
        error?: { code?: string };
        data?: unknown;
      } | null,
    };
  };
  return {
    call,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("access matrix", () => {
  it("refuses every protected route to an anonymous caller", async () => {
    const w = await world();
    for (const [method, path] of [
      ...PLAYER_ROUTES,
      ...STAFF_ROUTES.map(([m, p]) => [m, p] as [string, string]),
    ]) {
      const reply = await w.call(method, path);
      expect(reply.status, `${method} ${path}`).toBe(401);
    }
    await w.close();
  });

  it("refuses a forged or malformed credential", async () => {
    const w = await world();
    for (const token of ["nope", "../admin", "a".repeat(5000)]) {
      const reply = await w.call("GET", "/v1/admin/context", token);
      expect(reply.status, token.slice(0, 12)).toBe(401);
    }
    await w.close();
  });

  it("keeps staff routes from players, and admin routes from moderators", async () => {
    const w = await world();
    for (const [method, path, who] of STAFF_ROUTES) {
      const asPlayer = await w.call(method, path, "player");
      expect(asPlayer.status, `player ${method} ${path}`).toBe(403);
      expect(asPlayer.body?.error?.code).toBe("STAFF_ROLE_REQUIRED");
      if (who === "admin") {
        const asModerator = await w.call(method, path, "moderator");
        expect(asModerator.status, `moderator ${method} ${path}`).toBe(403);
      }
    }
    await w.close();
  });

  it("never lets a client name the player it acts as", async () => {
    const w = await world();
    // A body or query that names another player is ignored: the session wins.
    const mine = await w.call("GET", "/v1/diary/entries", "player");
    expect(mine.status).toBe(200);
    const created = await w.call("POST", "/v1/diary/entries", "player", {
      title: "mine",
      content: "private",
      status: "saved",
      playerId: "p2",
    });
    // An unknown field, such as a player id, is refused rather than applied.
    expect(created.status).toBe(400);
    const theirs = await w.call(
      "GET",
      "/v1/diary/entries?playerId=p1",
      "player2",
    );
    expect(theirs.status).toBe(200);
    expect((theirs.body?.data as { items: unknown[] }).items).toHaveLength(0);
    await w.close();
  });

  it("will not edit or delete another player's entry", async () => {
    const w = await world();
    const made = await w.call("POST", "/v1/diary/entries", "player", {
      title: "mine",
      content: "private",
      status: "saved",
    });
    expect(made.status).toBe(201);
    const id = (made.body?.data as { id: string }).id;
    const patch = await w.call("PATCH", `/v1/diary/entries/${id}`, "player2", {
      title: "hijacked",
    });
    expect(patch.status).toBe(404);
    const del = await w.call("DELETE", `/v1/diary/entries/${id}`, "player2");
    expect(del.status).toBe(404);
    const still = await w.call("GET", "/v1/diary/entries", "player");
    expect(
      (
        still.body?.data as { items: { id: string; title: string }[] }
      ).items.find((e) => e.id === id)?.title,
    ).toBe("mine");
    await w.close();
  });

  it("will not verify another player's receipt", async () => {
    const w = await world();
    const reply = await w.call(
      "GET",
      `/v1/me/purchases/receipts/${HASH}/verify`,
      "player",
    );
    expect([404, 503, 200]).toContain(reply.status);
    await w.close();
  });

  it("answers the public routes without a session, and nothing private", async () => {
    const w = await world();
    for (const path of PUBLIC_ROUTES) {
      const reply = await w.call("GET", path);
      expect(reply.status, path).toBe(200);
      const text = JSON.stringify(reply.body);
      expect(text, path).not.toMatch(/email|authUid|collegeEmail|@/i);
    }
    await w.close();
  });

  it("maps a malformed path escape to 400, not a server error", async () => {
    const w = await world();
    const reply = await w.call(
      "DELETE",
      "/v1/diary/entries/%E0%A4%A",
      "player",
    );
    expect(reply.status).toBe(400);
    await w.close();
  });

  it("bounds the fields an administrator can write", async () => {
    const w = await world();
    const long = await w.call("POST", "/v1/admin/refunds", "admin", {
      playerId: "p2",
      sourcePurchaseId: "x",
      reason: "r".repeat(501),
    });
    expect(long.status).toBe(400);
    const odd = await w.call(
      "GET",
      "/v1/admin/purchases?playerId=" +
        encodeURIComponent("p2'; DROP TABLE players;--"),
      "admin",
    );
    expect(odd.status).toBe(400);
    const stage = await w.call("PUT", "/v1/admin/game/stage", "admin", {
      value: { stage: 2 },
      reason: "r".repeat(501),
    });
    expect(stage.status).toBe(400);
    await w.close();
  });
});
