import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createInMemoryPlayerRepository } from "../players/repository.js";
import { ActivityService } from "./activities/service.js";
import { InMemorySessionResolver } from "../middleware/auth.js";
import { createApiServer } from "../server.js";

describe("optional community modules", () => {
  const playerIds = [
    "player_alice",
    "player_bob",
    "player_cara",
    "player_drew",
    "player_admin",
  ];
  let nextPlayerId = 0;
  const players = createInMemoryPlayerRepository(
    () => playerIds[nextPlayerId++] ?? "player_extra",
  );
  const auth = new InMemorySessionResolver();
  const activities = new ActivityService();
  const now = new Date("2026-12-11T00:00:00.000Z");
  let baseUrl = "";
  let server: ReturnType<typeof createApiServer>;

  beforeAll(async () => {
    const records = [];
    for (const [index, authUid] of [
      "uid_alice",
      "uid_bob",
      "uid_cara",
      "uid_drew",
      "uid_admin",
    ].entries()) {
      const record = await players.getOrCreate(
        {
          authUid,
          collegeEmail: `${authUid.slice(4)}@college.edu`,
        },
        now.toISOString(),
      );
      records.push(
        await players.update(
          record.id,
          {
            displayName: `Player ${index}`,
            onboardingCompletedAt: now.toISOString(),
          },
          now.toISOString(),
        ),
      );
    }

    const tokens = ["alice", "bob", "cara", "drew", "admin"] as const;
    records.forEach((record, index) => {
      auth.registerSession(`token_${tokens[index]}`, {
        playerId: record.id,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        roles: index === 4 ? ["admin"] : [],
      });
    });

    activities.ledger.credit({
      playerId: records[0]!.id,
      grants: [
        { resource: "snowflakes", quantity: 2 },
        { resource: "snowflakes", quantity: 3 },
      ],
      sourceType: "admin_adjustment",
      sourceId: "optional_feature_fixture",
      reason: "Test fixture",
      idempotencyKey: "optional_feature_fixture",
      timestamp: now.toISOString(),
    });

    server = createApiServer({
      auth,
      players,
      activities,
      now: () => now,
      optionalFeatures: {
        postOffice: true,
        secretSanta: true,
        kitchen: true,
        cottageVisiting: true,
      },
    });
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

  async function sendNote(
    token: string,
    recipientPlayerId: string,
    content: string,
    idempotencyKey: string,
    giftTokens: 0 | 1 = 0,
  ) {
    return request("/v1/post-office/messages", token, {
      method: "POST",
      body: JSON.stringify({
        recipientPlayerId,
        content,
        idempotencyKey,
        giftTokens,
      }),
    });
  }

  it("keeps Post Office notes private, blocks delivery, and refuses gifts", async () => {
    // A gift would be a way to earn without a quest.
    expect(
      (await sendNote("token_alice", "player_bob", "Take this", "gift_1", 1))
        .status,
    ).toBe(400);
    const first = await sendNote(
      "token_alice",
      "player_bob",
      "A warm hello",
      "gift_note_1",
    );
    expect(first.status).toBe(201);
    const note = (await first.json()).data as { id: string };
    const replay = await sendNote(
      "token_alice",
      "player_bob",
      "A warm hello",
      "gift_note_1",
    );
    expect((await replay.json()).data.id).toBe(note.id);
    expect(
      (
        await request("/v1/post-office/messages", "token_bob").then((r) =>
          r.json(),
        )
      ).data.items,
    ).toHaveLength(1);
    expect(
      (
        await request("/v1/post-office/messages", "token_cara").then((r) =>
          r.json(),
        )
      ).data.items,
    ).toEqual([]);
    const report = await request(
      `/v1/post-office/messages/${note.id}/report`,
      "token_bob",
      {
        method: "POST",
        body: JSON.stringify({
          reason: "other",
          details: "Please review this note",
        }),
      },
    );
    expect(report.status).toBe(201);
    const { id: reportId } = (await report.json()).data as { id: string };
    const staffReports = (
      await (
        await request("/v1/admin/post-office/reports", "token_admin")
      ).json()
    ).data.items as Array<Record<string, unknown>>;
    expect(staffReports).toHaveLength(1);
    expect(staffReports[0]?.content).toBe("A warm hello");

    const moderated = await request(
      `/v1/admin/post-office/reports/${reportId}`,
      "token_admin",
      {
        method: "POST",
        body: JSON.stringify({
          action: "remove",
          reason: "Removed after review",
        }),
      },
    );
    expect(moderated.status).toBe(200);
    expect(
      (
        await request("/v1/post-office/messages", "token_bob").then((r) =>
          r.json(),
        )
      ).data.items,
    ).toEqual([]);

    expect(
      (
        await request("/v1/post-office/blocks", "token_alice", {
          method: "POST",
          body: JSON.stringify({ playerId: "player_bob" }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await sendNote(
          "token_bob",
          "player_alice",
          "A blocked note",
          "blocked_note_1",
        )
      ).status,
    ).toBe(404);
  });

  it("pairs Secret Santa participants two by two, never self or blocked", async () => {
    const post = (path: string, token: string, body: unknown = {}) =>
      request(path, token, { method: "POST", body: JSON.stringify(body) });
    expect(
      (
        await post("/v1/admin/secret-santa/registration", "token_admin", {
          open: true,
          reason: "Open the exchange",
        })
      ).status,
    ).toBe(200);
    for (const token of ["alice", "bob", "cara", "drew"])
      expect(
        (await post("/v1/secret-santa/join", `token_${token}`)).status,
      ).toBe(200);
    await post("/v1/admin/secret-santa/registration", "token_admin", {
      open: false,
      reason: "Close the exchange",
    });
    const paired = await post("/v1/admin/secret-santa/pair", "token_admin", {
      reason: "Organizer approved the pairing",
    });
    expect(paired.status).toBe(200);
    expect((await paired.json()).data.created).toBe(2);

    const partners = new Map<string, string>();
    for (const token of ["alice", "bob", "cara", "drew"]) {
      const santa = (
        await (await request("/v1/secret-santa/me", `token_${token}`)).json()
      ).data.santa as { status: string; partner: { displayName: string } };
      expect(santa.status).toBe("paired");
      partners.set(token, santa.partner.displayName);
    }
    const names: Record<string, string> = {
      alice: "Player 0",
      bob: "Player 1",
      cara: "Player 2",
      drew: "Player 3",
    };
    for (const [token, partner] of partners) {
      expect(partner).not.toBe(names[token]);
      // Mutual: the partner's partner is the player.
      const back = [...partners].find(([, name]) => name === names[token]);
      expect(names[back![0]]).toBe(partner);
    }
    // alice blocked bob earlier in this file, so they are not put together.
    expect(partners.get("alice")).not.toBe(names.bob);
  });

  it("debits only a fixed free kitchen contribution and exposes a public cottage projection", async () => {
    const initialIngredients = activities.ledger.getBalanceOf(
      "player_alice",
      "snowflakes",
    );
    const first = await request("/v1/kitchen/contributions", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        recipeId: "winter_supper",
        idempotencyKey: "kitchen_key_1",
      }),
    });
    expect(first.status).toBe(200);
    await request("/v1/kitchen/contributions", "token_alice", {
      method: "POST",
      body: JSON.stringify({
        recipeId: "winter_supper",
        idempotencyKey: "kitchen_key_1",
      }),
    });
    expect(activities.ledger.getBalanceOf("player_alice", "snowflakes")).toBe(
      initialIngredients - 1,
    );
    expect(
      (
        await request("/v1/kitchen/contributions", "token_alice", {
          method: "POST",
          body: JSON.stringify({
            recipeId: "winter_supper",
            idempotencyKey: "kitchen_key_2",
            quantity: 100,
          }),
        })
      ).status,
    ).toBe(400);

    const privateVisit = await request(
      "/v1/visitors/cottages/player_bob",
      "token_alice",
    );
    expect(privateVisit.status).toBe(404);

    const publishCottage = await request(
      "/v1/me/cottage/visit-visibility",
      "token_bob",
      { method: "PUT", body: JSON.stringify({ visibility: "public" }) },
    );
    expect(publishCottage.status).toBe(200);

    const visit = await request(
      "/v1/visitors/cottages/player_bob",
      "token_alice",
    );
    expect(visit.status).toBe(200);
    const data = (await visit.json()).data as Record<string, unknown>;
    expect(data).toHaveProperty("player.displayNameOrAlias", "Player 1");
    expect(data).toHaveProperty("cottage.anchors");
    expect(data).not.toHaveProperty("player.collegeEmail");
    expect(data).not.toHaveProperty("inventory");
    expect(data).not.toHaveProperty("diary");
  });

  it("opens every implemented place from the start, with no setting to close one", async () => {
    const open = createApiServer({
      auth,
      optionalFeatures: { chainIndexer: true },
    });
    await new Promise<void>((resolve) => open.listen(0, resolve));
    const address = open.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind server");
    try {
      const url = `http://127.0.0.1:${address.port}`;
      const flags = (await (await fetch(`${url}/v1/features`)).json()).data
        .optional;
      expect(flags).toEqual({
        postOffice: true,
        secretSanta: true,
        kitchen: true,
        cottageVisiting: true,
        // The built-in indexer reads a stand-in chain, so it is never live.
        chainIndexer: false,
      });
      for (const path of ["/v1/post-office/messages", "/v1/kitchen"])
        expect(
          (
            await fetch(`${url}${path}`, {
              headers: { authorization: "Bearer token_alice" },
            })
          ).status,
        ).toBe(200);
    } finally {
      await new Promise<void>((resolve) => open.close(() => resolve()));
    }
  });
});
