import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import { MockAmoyRpcClient } from "../chain-indexer/rpc.js";
import { ChainIndexerService } from "../chain-indexer/service.js";

describe("Observatory APIs & privacy filtering (FB-26)", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("tok_p1", {
    playerId: "player_example_01",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  auth.registerSession("tok_p2", {
    playerId: "player_example_02",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });

  const indexer = new ChainIndexerService(new MockAmoyRpcClient());
  indexer.seedFixtures();

  const server = createApiServer({ auth, indexer });
  let baseUrl = "";

  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const addr = server.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(
    async () =>
      new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve())),
      ),
  );

  it("excludes private player identities from public feed and enforces auth on /v1/observatory/me", async () => {
    const feedRes = await fetch(`${baseUrl}/v1/observatory/feed`);
    expect(feedRes.status).toBe(200);
    const feedBody = (await feedRes.json()) as {
      data: { items: Array<Record<string, unknown>> };
    };
    expect(feedBody.data.items.length).toBeGreaterThanOrEqual(3);
    for (const item of feedBody.data.items) {
      expect("playerId" in item).toBe(false);
      expect("email" in item).toBe(false);
      expect("relatedOperationId" in item).toBe(false);
      expect(String(item.explorerUrl)).toContain("amoy.polygonscan.com");
    }

    const unauthMe = await fetch(`${baseUrl}/v1/observatory/me`);
    expect(unauthMe.status).toBe(401);

    const p1Me = await fetch(`${baseUrl}/v1/observatory/me`, {
      headers: { authorization: "Bearer tok_p1" },
    });
    expect(p1Me.status).toBe(200);
    const p1Body = (await p1Me.json()) as {
      data: { items: Array<{ playerId: string }> };
    };
    expect(p1Body.data.items).toHaveLength(2);
    expect(
      p1Body.data.items.every((tx) => tx.playerId === "player_example_01"),
    ).toBe(true);
  });

  it("exposes owner-only detail fields while keeping public transaction detail privacy-safe", async () => {
    const hash = `0x${"2".repeat(64)}`;
    const anonDetail = await fetch(
      `${baseUrl}/v1/observatory/transactions/${hash}`,
    );
    expect(anonDetail.status).toBe(200);
    const anonBody = (await anonDetail.json()) as {
      data: Record<string, unknown>;
    };
    expect("relatedOperationId" in anonBody.data).toBe(false);
    expect("itemName" in anonBody.data).toBe(false);

    const ownerDetail = await fetch(
      `${baseUrl}/v1/observatory/transactions/${hash}`,
      { headers: { authorization: "Bearer tok_p1" } },
    );
    const ownerBody = (await ownerDetail.json()) as {
      data: {
        relatedOperationId?: string;
        itemName?: string;
        status: string;
        fulfillmentState: string;
      };
    };
    expect(ownerBody.data.relatedOperationId).toBe("pur_fixture_01");
    expect(ownerBody.data.itemName).toBe("Pine Wreath");
    expect(ownerBody.data.status).toBe("confirmed");
    expect(ownerBody.data.fulfillmentState).toBe("fulfilled");
  });
});
