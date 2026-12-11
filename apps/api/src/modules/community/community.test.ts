import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createApiServer } from "../../server.js";

describe("community feed and moderation API", () => {
  const auth = new InMemorySessionResolver();
  for (const [token, playerId, roles] of [
    ["token_alice", "player_alice", []],
    ["token_bob", "player_bob", []],
    ["token_mod", "player_mod", ["moderator"]],
    ["token_admin", "player_admin", ["admin"]],
  ] as const) {
    auth.registerSession(token, {
      playerId,
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles,
    });
  }
  let now = new Date("2026-12-11T00:00:00.000Z");
  const server = createApiServer({ auth, now: () => now });
  let baseUrl = "";

  beforeAll(async () => {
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

  async function submitWish(
    token: string,
    content: string,
    visibility: "private" | "public" | "anonymous_public",
  ) {
    const response = await request("/v1/wishes", token, {
      method: "POST",
      body: JSON.stringify({ content, visibility }),
    });
    now = new Date(now.getTime() + 4000);
    return (await response.json()).data as { id: string };
  }

  it("only feeds public wishes and makes support reactions idempotent", async () => {
    await submitWish("token_alice", "Private journal-like wish", "private");
    const publicWish = await submitWish(
      "token_alice",
      "A warm winter welcome",
      "public",
    );
    await submitWish(
      "token_alice",
      "Snow for every neighbor",
      "anonymous_public",
    );

    const feedResponse = await request("/v1/community/feed", "token_bob");
    expect(feedResponse.status).toBe(200);
    const feed = (await feedResponse.json()).data.items as Array<
      Record<string, unknown>
    >;
    expect(feed).toHaveLength(2);
    expect(
      feed.every((item) => item.content !== "Private journal-like wish"),
    ).toBe(true);
    expect(
      feed.find((item) => item.visibility === "anonymous_public"),
    ).not.toHaveProperty("author");

    for (let attempt = 0; attempt < 2; attempt += 1) {
      const reaction = await request(
        `/v1/community/wishes/${publicWish.id}/support`,
        "token_bob",
        { method: "POST", body: JSON.stringify({ supported: true }) },
      );
      expect(reaction.status).toBe(200);
    }
    const afterReaction = (
      await (await request("/v1/community/feed", "token_bob")).json()
    ).data.items as Array<Record<string, unknown>>;
    expect(
      afterReaction.find((item) => item.id === publicWish.id),
    ).toMatchObject({ supportCount: 1, supportedByMe: true });
  });

  it("limits reports, hides content through moderator-only audited actions", async () => {
    const privateWish = await submitWish(
      "token_alice",
      "This remains private",
      "private",
    );
    const publicWish = await submitWish(
      "token_alice",
      "Public wish for review",
      "public",
    );

    expect(
      (
        await request("/v1/community/reports", "token_bob", {
          method: "POST",
          body: JSON.stringify({
            wishId: privateWish.id,
            reason: "spam",
            details: "This should not be reportable publicly",
          }),
        })
      ).status,
    ).toBe(404);

    const reportResponse = await request("/v1/community/reports", "token_bob", {
      method: "POST",
      body: JSON.stringify({
        wishId: publicWish.id,
        reason: "spam",
        details: "Please review this public post",
      }),
    });
    expect(reportResponse.status).toBe(201);
    const { id: reportId } = (await reportResponse.json()).data as {
      id: string;
    };
    expect(
      (
        await request("/v1/community/reports", "token_bob", {
          method: "POST",
          body: JSON.stringify({
            wishId: publicWish.id,
            reason: "spam",
            details: "Duplicate report",
          }),
        })
      ).status,
    ).toBe(409);

    expect((await request("/v1/admin/moderation/reports")).status).toBe(403);
    expect((await request("/v1/admin/audit", "token_bob")).status).toBe(403);
    const queueResponse = await request(
      "/v1/admin/moderation/reports",
      "token_mod",
    );
    expect(queueResponse.status).toBe(200);
    const queue = (await queueResponse.json()).data.items as Array<{
      content: { id: string; content: string };
    }>;
    expect(queue).toHaveLength(1);
    expect(queue[0]?.content).toEqual({
      id: publicWish.id,
      content: "Public wish for review",
      visibility: "public",
      author: "player_alice",
      createdAt: expect.any(String),
    });

    const action = await request(
      `/v1/admin/moderation/reports/${reportId}`,
      "token_mod",
      {
        method: "POST",
        body: JSON.stringify({
          action: "hide",
          reason: "Removed after moderator review",
        }),
      },
    );
    expect(action.status).toBe(200);
    const hiddenFromCommunity = (
      await (await request("/v1/community/feed", "token_bob")).json()
    ).data.items as Array<{ id: string }>;
    expect(hiddenFromCommunity.some((item) => item.id === publicWish.id)).toBe(
      false,
    );
    const hiddenFromWishingWell = (
      await (await request("/v1/wishes", "token_bob")).json()
    ).data.items as Array<{ id: string }>;
    expect(
      hiddenFromWishingWell.some((item) => item.id === publicWish.id),
    ).toBe(false);

    const auditResponse = await request("/v1/admin/audit", "token_admin");
    const audit = (await auditResponse.json()).data.items as Array<
      Record<string, unknown>
    >;
    expect(audit).toContainEqual(
      expect.objectContaining({
        actorId: "player_mod",
        action: "moderation_hide",
        target: `wish:${publicWish.id}`,
        reason: "Removed after moderator review",
        timestamp: now.toISOString(),
      }),
    );
    expect(JSON.stringify(queue)).not.toContain("This remains private");
  });

  it("does not grant staff access based on a client-supplied role", async () => {
    const response = await fetch(`${baseUrl}/v1/admin/context`, {
      headers: {
        authorization: "Bearer token_bob",
        "x-frostbound-role": "admin",
      },
    });
    expect(response.status).toBe(403);
  });
});
