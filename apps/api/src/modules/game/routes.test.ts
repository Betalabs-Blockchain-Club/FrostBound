import { describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { createApiServer } from "../../server.js";

async function start() {
  const server = createApiServer({
    auth: {
      async resolve(request) {
        const who = request.headers.authorization?.slice(7);
        if (!who) return null;
        return {
          playerId: who,
          accountStatus: "active",
          eligibilityStatus: "eligible",
          roles:
            who === "root" ? ["admin"] : who === "mod" ? ["moderator"] : [],
        } as never;
      },
    },
  });
  await server.ready;
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (who: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, {
      method: body ? "PUT" : "GET",
      headers: {
        ...(who ? { authorization: `Bearer ${who}` } : {}),
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: res.status,
      data: (await res.json()) as {
        data?: any; // eslint-disable-line @typescript-eslint/no-explicit-any
        error?: unknown;
      },
    };
  };
  return { server, call };
}

describe("admin game routes", () => {
  it("refuses everyone but administrators", async () => {
    const { server, call } = await start();
    const change = { value: { stage: 3 }, reason: "test" };
    for (const who of ["", "player", "mod"]) {
      for (const result of [
        await call(who, "/v1/admin/game"),
        await call(who, "/v1/admin/game/stage", change),
      ])
        expect([401, 403]).toContain(result.status);
    }
    server.close();
  });

  it("applies a stage and a price for every player at once", async () => {
    const { server, call } = await start();
    const ok = await call("root", "/v1/admin/game/stage", {
      value: { stage: 3 },
      reason: "festive night",
    });
    expect(ok.data.error).toBeUndefined();
    expect(ok.status).toBe(200);
    const tree = await call("player", "/v1/tree/state");
    expect(tree.data.data).toMatchObject({ currentStage: 3 });

    const view = await call("root", "/v1/admin/game");
    const item = view.data.data!.items[0];
    await call("root", `/v1/admin/game/items/${item.id}`, {
      value: { price: 9 },
      reason: "sale over",
    });
    const after = await call("root", "/v1/admin/game");
    expect(after.data.data!.items[0].price).toBe(9);
    expect(after.data.data!.history).toHaveLength(2);

    const bad = await call("root", "/v1/admin/game/items/nothing", {
      value: { price: 5 },
      reason: "test",
    });
    expect(bad.status).toBe(400);
    const balance = await call("root", "/v1/admin/game/balances/player", {
      value: { amount: 100 },
      reason: "test",
    });
    expect(balance.status).toBe(400);
    server.close();
  });

  it("has no activity or place on/off settings, and lists no such toggles", async () => {
    const { server, call } = await start();
    for (const section of ["activities", "events"]) {
      const target = section === "events" ? "kitchen" : "daily_greeting";
      const result = await call("root", `/v1/admin/game/${section}/${target}`, {
        value: { enabled: false },
        reason: "try to close it",
      });
      expect(result.status, section).toBe(400);
    }
    const overview = await call("root", "/v1/admin/game");
    expect(overview.data.data).not.toHaveProperty("events");
    server.close();
  });
});
