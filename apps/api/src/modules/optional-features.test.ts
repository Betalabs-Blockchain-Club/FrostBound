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
        { resource: "gift_tokens", quantity: 2 },
        { resource: "ingredients", quantity: 3 },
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

  it("keeps Post Office notes private, blocks delivery, and deduplicates gifts", async () => {
    const first = await sendNote(
      "token_alice",
      "player_bob",
      "A warm hello",
      "gift_note_1",
      1,
    );
    expect(first.status).toBe(201);
    const note = (await first.json()).data as { id: string };
    const replay = await sendNote(
      "token_alice",
      "player_bob",
      "A warm hello",
      "gift_note_1",
      1,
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
    expect(activities.ledger.getBalanceOf("player_alice", "gift_tokens")).toBe(
      1,
    );
    expect(activities.ledger.getBalanceOf("player_bob", "gift_tokens")).toBe(1);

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

  it("matches opted-in Secret Santa participants without self or blocked pairs", async () => {
    await request("/v1/secret-santa/participation", "token_alice", {
      method: "PUT",
      body: JSON.stringify({ optedIn: true }),
    });
    await request("/v1/secret-santa/participation", "token_bob", {
      method: "PUT",
      body: JSON.stringify({ optedIn: true }),
    });
    await request("/v1/secret-santa/participation", "token_cara", {
      method: "PUT",
      body: JSON.stringify({ optedIn: true }),
    });
    await request("/v1/secret-santa/participation", "token_drew", {
      method: "PUT",
      body: JSON.stringify({ optedIn: true }),
    });
    const draw = await request("/v1/admin/secret-santa/draw", "token_admin", {
      method: "POST",
      body: JSON.stringify({ reason: "Organizer approved the draw" }),
    });
    expect(draw.status).toBe(200);
    expect((await draw.json()).data.participantCount).toBe(4);

    const assignments = [];
    for (const [token, playerId] of [
      ["token_alice", "player_alice"],
      ["token_bob", "player_bob"],
      ["token_cara", "player_cara"],
      ["token_drew", "player_drew"],
    ]) {
      const response = await request("/v1/secret-santa/me", token);
      const assignment = (await response.json()).data.assignment as {
        recipientPlayerId: string;
      };
      expect(assignment.recipientPlayerId).not.toBe(playerId);
      if (token === "token_alice")
        expect(assignment.recipientPlayerId).not.toBe("player_bob");
      assignments.push(assignment.recipientPlayerId);
    }
    expect(new Set(assignments).size).toBe(4);
    expect((await request("/v1/secret-santa/me", "token_admin")).status).toBe(
      200,
    );
  });

  it("debits only a fixed free kitchen contribution and exposes a public cottage projection", async () => {
    const initialIngredients = activities.ledger.getBalanceOf(
      "player_alice",
      "ingredients",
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
    expect(activities.ledger.getBalanceOf("player_alice", "ingredients")).toBe(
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

  it("keeps optional routes hidden and unavailable unless explicitly enabled", async () => {
    const disabled = createApiServer({
      auth,
      optionalFeatures: { chainIndexer: true },
    });
    await new Promise<void>((resolve) => disabled.listen(0, resolve));
    const address = disabled.address();
    if (!address || typeof address === "string")
      throw new Error("Failed to bind disabled-feature server");
    try {
      const disabledUrl = `http://127.0.0.1:${address.port}`;
      const flags = (await (await fetch(`${disabledUrl}/v1/features`)).json())
        .data.optional;
      expect(flags).toEqual({
        postOffice: false,
        secretSanta: false,
        kitchen: false,
        cottageVisiting: false,
        purchases: false,
        distribution: false,
        chainIndexer: false,
        sponsoredGas: false,
      });
      expect(
        (
          await fetch(`${disabledUrl}/v1/post-office/messages`, {
            headers: { authorization: "Bearer token_alice" },
          })
        ).status,
      ).toBe(404);
      expect(
        (
          await fetch(`${disabledUrl}/v1/kitchen`, {
            headers: { authorization: "Bearer token_alice" },
          })
        ).status,
      ).toBe(404);
    } finally {
      await new Promise<void>((resolve) => disabled.close(() => resolve()));
    }
  });
});
