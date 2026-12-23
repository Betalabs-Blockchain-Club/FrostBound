import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiServer } from "../../server.js";
import { InMemorySessionResolver } from "../../middleware/auth.js";

describe("purchase preview and settlement", () => {
  let base = "";
  let close = () => {};
  beforeAll(async () => {
    const server = createApiServer({ auth: new InMemorySessionResolver() });
    await server.ready;
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    close = () => void server.close();
  });
  afterAll(() => close());

  const post = async (path: string, body: unknown) => {
    const res = await fetch(base + path, {
      method: "POST",
      headers: {
        "x-dev-player-id": "player_alice",
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      body: (await res.json()) as {
        data?: { total: number; balance: number; remaining: number };
        error?: { code: string };
      },
    };
  };

  it("prices on the server, changes nothing, and refuses a stale price", async () => {
    const preview = () =>
      post("/v1/me/cottage/purchase-preview", {
        itemIds: ["snowflake_ornament"],
      });
    const first = await preview();
    expect(first.status).toBe(200);
    const { total, balance, remaining } = first.body.data!;
    expect(remaining).toBe(balance - total);
    // Snowflakes only: no POL, wallet or treasury in what the player is shown.
    expect(JSON.stringify(first.body.data)).not.toMatch(/wei|treasury|wallet/i);
    expect((await preview()).body.data!.balance).toBe(balance);

    const stale = await post("/v1/me/cottage/decoration-purchases", {
      itemId: "snowflake_ornament",
      idempotencyKey: "stale_price_1",
      shownPrice: total + 1,
    });
    expect([stale.status, stale.body.error?.code]).toEqual([
      409,
      "PRICE_CHANGED",
    ]);
    expect((await preview()).body.data!.balance).toBe(balance);
  });
});
