import type {
  CommunityFeed,
  CommunityTransaction,
} from "@frostbound/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";
import type { PublicTransactionRow } from "../receipts/store.js";
import {
  ObservatoryService,
  toCommunityTransaction,
  type PublicTransactionSource,
} from "./service.js";

const hex = (c: string) => `0x${c.repeat(64)}`;

/** Rows as the receipt publisher records them, from several players. */
const ROWS: PublicTransactionRow[] = [
  {
    transactionHash: hex("e"),
    status: "confirming",
    blockNumber: null,
    submittedAt: new Date("2026-12-16T12:00:00.000Z"),
    confirmedAt: null,
    cursorAt: "2026-12-16T12:00:00.000000Z",
    purchases: 3,
    refunds: 0,
    snowflakes: 45,
  },
  {
    transactionHash: hex("d"),
    status: "confirmed",
    blockNumber: 15200200,
    submittedAt: new Date("2026-12-16T11:00:00.000Z"),
    confirmedAt: new Date("2026-12-16T11:01:00.000Z"),
    cursorAt: "2026-12-16T11:00:00.000000Z",
    purchases: 1,
    refunds: 1,
    snowflakes: 12,
  },
  {
    transactionHash: hex("c"),
    status: "failed",
    blockNumber: 15200100,
    submittedAt: new Date("2026-12-16T10:00:00.000Z"),
    confirmedAt: null,
    cursorAt: "2026-12-16T10:00:00.000000Z",
    purchases: 2,
    refunds: 0,
    snowflakes: 20,
  },
  {
    transactionHash: hex("b"),
    status: "confirmed",
    blockNumber: 15200000,
    submittedAt: new Date("2026-12-16T09:00:00.000Z"),
    confirmedAt: new Date("2026-12-16T09:01:00.000Z"),
    cursorAt: "2026-12-16T09:00:00.000000Z",
    purchases: 1,
    refunds: 0,
    snowflakes: 5,
  },
];

/** An in-memory stand-in for the receipt tables, with the same paging. */
class FakeSource implements PublicTransactionSource {
  constructor(private rows: PublicTransactionRow[] = ROWS) {}
  async publicTransactions(options: {
    limit: number;
    status?: "pending" | "confirmed" | "failed" | undefined;
    after?: { at: string; hash: string } | undefined;
    hash?: string | undefined;
  }) {
    let rows = this.rows;
    if (options.hash)
      rows = rows.filter((r) => r.transactionHash === options.hash);
    if (options.status)
      rows = rows.filter(
        (r) =>
          (r.status === "confirming" ? "pending" : r.status) === options.status,
      );
    const after = options.after;
    if (after)
      rows = rows.filter(
        (r) =>
          r.cursorAt < after.at ||
          (r.cursorAt === after.at && r.transactionHash < after.hash),
      );
    return rows.slice(0, options.limit);
  }
}

describe("The Observatory's community feed", () => {
  it("lists published transactions newest first with honest states", async () => {
    const feed = await new ObservatoryService(
      new FakeSource(),
      () => true,
    ).getCommunityFeed();
    expect(feed.available).toBe(true);
    expect(feed.recording).toBe(true);
    expect(feed.items.map((i) => i.status)).toEqual([
      "pending",
      "confirmed",
      "failed",
      "confirmed",
    ]);
    const [pending, confirmed] = feed.items as [
      CommunityTransaction,
      CommunityTransaction,
    ];
    expect(pending.blockNumber).toBeNull();
    expect(pending.confirmedAt).toBeNull();
    expect(confirmed.blockNumber).toBe(15200200);
    expect(confirmed.description).toBe(
      "Recorded 1 Snowflake purchase receipt and 1 refund receipt from the FrostBound community.",
    );
    expect(pending.explorerUrl).toBe(
      `https://amoy.polygonscan.com/tx/${hex("e")}`,
    );
    expect(pending.networkName).toBe("Polygon Amoy Testnet");
  });

  it("exposes nothing about players, wallets or items", async () => {
    const feed = await new ObservatoryService(
      new FakeSource(),
    ).getCommunityFeed();
    const text = JSON.stringify(feed);
    for (const forbidden of [
      "playerId",
      "player_",
      "email",
      "sender",
      "itemId",
      "playerReference",
      "@",
    ])
      expect(text).not.toContain(forbidden);
    expect(Object.keys(feed.items[0]!).sort()).toEqual(
      [
        "blockNumber",
        "chainId",
        "confirmedAt",
        "description",
        "eventType",
        "explorerUrl",
        "hash",
        "networkName",
        "purchaseReceipts",
        "refundReceipts",
        "snowflakesRecorded",
        "status",
        "submittedAt",
      ].sort(),
    );
  });

  it("pages without gaps or duplicates", async () => {
    const service = new ObservatoryService(new FakeSource());
    const first = await service.getCommunityFeed({ limit: 3 });
    expect(first.items).toHaveLength(3);
    expect(first.nextCursor).not.toBeNull();
    const second = await service.getCommunityFeed({
      limit: 3,
      cursor: first.nextCursor!,
    });
    expect(second.items).toHaveLength(1);
    expect(second.nextCursor).toBeNull();
    const hashes = [...first.items, ...second.items].map((i) => i.hash);
    expect(new Set(hashes).size).toBe(4);
    expect(hashes).toEqual(ROWS.map((r) => r.transactionHash));
  });

  it("filters by status and rejects a malformed cursor", async () => {
    const service = new ObservatoryService(new FakeSource());
    const confirmed = await service.getCommunityFeed({ status: "confirmed" });
    expect(confirmed.items.every((i) => i.status === "confirmed")).toBe(true);
    await expect(
      service.getCommunityFeed({ cursor: "nonsense" }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("is empty and unavailable only in the ways it says", async () => {
    const empty = await new ObservatoryService(
      new FakeSource([]),
    ).getCommunityFeed();
    expect(empty).toMatchObject({
      items: [],
      nextCursor: null,
      available: true,
    });
    const none = await new ObservatoryService(undefined).getCommunityFeed();
    expect(none).toMatchObject({ items: [], available: false });
    const broken = new ObservatoryService({
      publicTransactions: async () => {
        throw new Error("connection string postgres://secret");
      },
    });
    const failure = await broken.getCommunityFeed().catch((e: Error) => e);
    expect(failure).toMatchObject({ status: 503 });
    expect((failure as Error).message).not.toContain("secret");
  });

  it("describes a transaction without receipts plainly", () => {
    const text = toCommunityTransaction({
      ...ROWS[0]!,
      purchases: 0,
      refunds: 0,
    });
    expect(text.description).toBe("A FrostBound receipt transaction.");
  });
});

describe("Observatory API routes", () => {
  const auth = new InMemorySessionResolver();
  auth.registerSession("tok_player", {
    playerId: "player_example_01",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles: [],
  });
  const server = createApiServer({
    auth,
    observatory: new ObservatoryService(new FakeSource(), () => true),
  });
  const bare = createApiServer({ auth });
  let baseUrl = "";
  let bareUrl = "";

  const listen = async (s: typeof server) => {
    await new Promise<void>((resolve) => s.listen(0, resolve));
    const addr = s.address();
    if (!addr || typeof addr === "string") throw new Error("Bind failed");
    return `http://127.0.0.1:${addr.port}`;
  };
  beforeAll(async () => {
    baseUrl = await listen(server);
    bareUrl = await listen(bare);
  });
  afterAll(async () => {
    for (const s of [server, bare])
      await new Promise<void>((resolve, reject) =>
        s.close((e) => (e ? reject(e) : resolve())),
      );
  });

  it("serves the public feed without sign-in and pages it", async () => {
    const res = await fetch(`${baseUrl}/v1/observatory/feed?limit=2`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: CommunityFeed };
    expect(body.data.items).toHaveLength(2);
    const next = await fetch(
      `${baseUrl}/v1/observatory/feed?limit=2&cursor=${encodeURIComponent(body.data.nextCursor!)}`,
    );
    const more = (await next.json()) as { data: CommunityFeed };
    expect(more.data.items.map((i) => i.hash)).toEqual([hex("c"), hex("b")]);
  });

  it("shows one transaction, and 404s one that was never published", async () => {
    const found = await fetch(
      `${baseUrl}/v1/observatory/transactions/${hex("d")}`,
    );
    expect(found.status).toBe(200);
    const body = (await found.json()) as { data: CommunityTransaction };
    expect(body.data.status).toBe("confirmed");
    expect(body.data.blockNumber).toBe(15200200);
    const missing = await fetch(
      `${baseUrl}/v1/observatory/transactions/${hex("9")}`,
    );
    expect(missing.status).toBe(404);
  });

  it("never presents the stand-in indexer's fixtures as real activity", async () => {
    const res = await fetch(`${bareUrl}/v1/observatory/feed`);
    const body = (await res.json()) as { data: CommunityFeed };
    expect(body.data).toMatchObject({ items: [], available: false });
    expect(JSON.stringify(body)).not.toContain("1".repeat(64));
  });

  it("has no personal or administrative routes", async () => {
    const mine = await fetch(`${baseUrl}/v1/observatory/me`, {
      headers: { authorization: "Bearer tok_player" },
    });
    expect(mine.status).toBe(404);
    const health = await fetch(`${baseUrl}/v1/observatory/health`);
    expect(health.status).toBe(404);
  });

  it("keeps Purchase History personal and the Chain page administrator-only", async () => {
    expect((await fetch(`${baseUrl}/v1/me/purchases`)).status).toBe(401);
    for (const path of ["/v1/admin/chain"]) {
      expect((await fetch(`${baseUrl}${path}`)).status).toBe(401);
      const player = await fetch(`${baseUrl}${path}`, {
        headers: { authorization: "Bearer tok_player" },
      });
      expect(player.status).toBe(403);
    }
  });
});
