/* eslint-disable @typescript-eslint/no-explicit-any -- responses are read loosely in this test */
/** Secret Santa over HTTP: pairing, privacy between pairs, and messages. */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";

const NAMES = ["ann", "ben", "cat", "dan", "eve", "fay"] as const;
let clock = new Date("2026-12-20T10:00:00.000Z");
const tick = (ms = 5_000) => (clock = new Date(clock.getTime() + ms));

let base = "";
let server: ReturnType<typeof createApiServer>;

beforeAll(async () => {
  const ids = [...NAMES, "admin", "mod"].map((n) => `player_${n}`);
  let next = 0;
  const players = createInMemoryPlayerRepository(() => ids[next++]!);
  const auth = new InMemorySessionResolver();
  for (const name of [...NAMES, "admin", "mod"]) {
    const record = await players.getOrCreate(
      { authUid: `uid_${name}`, collegeEmail: `${name}@college.edu` },
      clock.toISOString(),
    );
    await players.update(
      record.id,
      {
        displayName: name.toUpperCase(),
        onboardingCompletedAt: clock.toISOString(),
      },
      clock.toISOString(),
    );
    auth.registerSession(`token_${name}`, {
      playerId: record.id,
      eligibilityStatus: "eligible",
      accountStatus: "active",
      roles: name === "admin" ? ["admin"] : name === "mod" ? ["moderator"] : [],
    });
  }
  server = createApiServer({
    auth,
    players,
    now: () => clock,
    optionalFeatures: { secretSanta: true },
    // Plenty for this test: it is the Secret Santa limits that are under test.
    security: { userWritesPerMinute: 100_000, userReadsPerMinute: 100_000 },
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

async function call(
  who: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; data: any; code?: string }> {
  const response = await fetch(base + path, {
    method,
    headers: {
      authorization: `Bearer token_${who}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const json = (await response.json()) as any;
  return { status: response.status, data: json.data, code: json.error?.code };
}
const me = (who: string) => call(who, "GET", "/v1/secret-santa/me");
const join = (who: string) => call(who, "POST", "/v1/secret-santa/join", {});
const admin = (path: string, body: unknown) =>
  call("admin", "POST", `/v1/admin/secret-santa/${path}`, body);
const setOpen = (open: boolean) =>
  admin("registration", { open, reason: "organizer decision" });
const runPairing = () => admin("pair", { reason: "organizer decision" });
const partnerOf = async (who: string) =>
  (await me(who)).data.santa.partner?.displayName as string | undefined;
const send = (who: string, content: unknown) => {
  tick();
  return call(who, "POST", "/v1/secret-santa/messages", { content });
};
const read = (who: string, after?: string) =>
  call(
    who,
    "GET",
    `/v1/secret-santa/messages${after ? `?after=${after}` : ""}`,
  );

describe("Secret Santa", () => {
  it("is closed until an administrator opens registration", async () => {
    expect((await me("ann")).data.santa).toMatchObject({
      status: "closed",
      registrationOpen: false,
    });
    const refused = await join("ann");
    expect([refused.status, refused.code]).toEqual([
      409,
      "REGISTRATION_CLOSED",
    ]);
    expect(
      (await call("admin", "GET", "/v1/admin/secret-santa/overview")).data
        .overview.status,
    ).toBe("none");
  });

  it("lets players join once, and counts them", async () => {
    await setOpen(true);
    expect((await me("ann")).data.santa.status).toBe("open");
    for (const who of ["ann", "ben", "cat"])
      expect((await join(who)).status).toBe(200);
    expect((await join("ann")).status).toBe(200); // repeat is harmless
    expect((await me("ann")).data.santa.status).toBe("registered");
    const overview = (
      await call("admin", "GET", "/v1/admin/secret-santa/overview")
    ).data.overview;
    expect(overview).toMatchObject({
      status: "open",
      participants: 3,
      pairs: 0,
      unpaired: 3,
    });
  });

  it("will not pair while registration is open", async () => {
    const early = await runPairing();
    expect([early.status, early.code]).toEqual([
      409,
      "REGISTRATION_STILL_OPEN",
    ]);
  });

  it("pairs an odd group, leaving one waiting, and repeating changes nothing", async () => {
    await setOpen(false);
    const first = await runPairing();
    expect(first.data.created).toBe(1);
    expect(first.data.overview).toMatchObject({
      participants: 3,
      pairs: 1,
      pairedParticipants: 2,
      unpaired: 1,
    });
    const states = await Promise.all(
      ["ann", "ben", "cat"].map(
        async (w) => [w, (await me(w)).data.santa] as const,
      ),
    );
    const waiting = states.filter(([, s]) => s.status === "waiting");
    expect(waiting).toHaveLength(1);
    const paired = states.filter(([, s]) => s.status === "paired");
    expect(paired).toHaveLength(2);
    // Mutual, and never with themselves.
    const [w1, s1] = paired[0]!;
    const [w2, s2] = paired[1]!;
    expect(s1!.partner.displayName).toBe(w2!.toUpperCase());
    expect(s2!.partner.displayName).toBe(w1!.toUpperCase());

    const before = await Promise.all(["ann", "ben", "cat"].map(partnerOf));
    for (let i = 0; i < 3; i++)
      expect((await runPairing()).data.created).toBe(0);
    expect(await Promise.all(["ann", "ben", "cat"].map(partnerOf))).toEqual(
      before,
    );
    // Revisiting does not reshuffle either.
    for (let i = 0; i < 3; i++) await me("ann");
    expect(await Promise.all(["ann", "ben", "cat"].map(partnerOf))).toEqual(
      before,
    );
  });

  it("pairs a late joiner with the one who was waiting, leaving existing pairs alone", async () => {
    const before = await Promise.all(["ann", "ben", "cat"].map(partnerOf));
    await setOpen(true);
    expect((await join("dan")).status).toBe(200);
    expect((await me("dan")).data.santa.status).toBe("waiting");
    await setOpen(false);
    expect((await runPairing()).data.created).toBe(1);
    const after = await Promise.all(["ann", "ben", "cat"].map(partnerOf));
    // Whoever was paired keeps their partner; the waiting one now has dan.
    before.forEach((name, i) => name && expect(after[i]).toBe(name));
    expect(after.filter(Boolean)).toHaveLength(3);
    expect(await partnerOf("dan")).toBeDefined();
    const overview = (
      await call("admin", "GET", "/v1/admin/secret-santa/overview")
    ).data.overview;
    expect(overview).toMatchObject({
      participants: 4,
      pairs: 2,
      pairedParticipants: 4,
      unpaired: 0,
    });
  });

  it("refuses leaving once paired and lets a waiting person leave", async () => {
    const stuck = await call("ann", "POST", "/v1/secret-santa/leave", {});
    expect([stuck.status, stuck.code]).toEqual([409, "ALREADY_PAIRED"]);
    await setOpen(true);
    await join("eve");
    expect(
      (await call("eve", "POST", "/v1/secret-santa/leave", {})).data.santa
        .status,
    ).toBe("open");
    await setOpen(false);
  });
});

describe("Secret Santa messages", () => {
  let pairA: [string, string];
  let pairB: [string, string];

  beforeAll(async () => {
    const byPartner = new Map<string, string>();
    for (const w of ["ann", "ben", "cat", "dan"])
      byPartner.set(w, (await partnerOf(w))!.toLowerCase());
    const seen = new Set<string>();
    const pairs: [string, string][] = [];
    for (const [a, b] of byPartner) {
      if (seen.has(a)) continue;
      seen.add(a).add(b);
      pairs.push([a, b]);
    }
    [pairA, pairB] = pairs as [[string, string], [string, string]];
  });

  it("lets both members write and read, in order, with names and avatars", async () => {
    const [x, y] = pairA;
    expect((await read(x)).data).toEqual({ messages: [], cursor: null });
    const first = await send(x, "Merry Christmas! 🎄");
    expect(first.status).toBe(201);
    expect(first.data.first).toBe(true);
    expect(first.data.message).toMatchObject({
      mine: true,
      content: "Merry Christmas! 🎄",
      sender: { displayName: x.toUpperCase() },
    });
    expect((await send(x, "Second note")).data.first).toBe(false);
    const reply = await send(y, "Warm wishes back");
    expect(reply.data.first).toBe(true);

    for (const who of [x, y]) {
      const list = (await read(who)).data;
      expect(list.messages.map((m: any) => m.content)).toEqual([
        "Merry Christmas! 🎄",
        "Second note",
        "Warm wishes back",
      ]);
      expect(list.messages.map((m: any) => m.mine)).toEqual(
        who === x ? [true, true, false] : [false, false, true],
      );
      expect(list.messages[0].sender).toMatchObject({
        displayName: x.toUpperCase(),
      });
      expect(list.messages[0].sender.avatarId).toBeTruthy();
      expect(list.messages[0].createdAt).toMatch(/^2026-12-20T/);
    }
    // A cursor returns only what is newer.
    const all = (await read(x)).data;
    await send(y, "One more");
    const newer = (await read(x, all.cursor)).data;
    expect(newer.messages.map((m: any) => m.content)).toEqual(["One more"]);
  });

  it("keeps each pair's messages from everyone else", async () => {
    const [x] = pairA;
    const [p, q] = pairB;
    await send(x, "private to pair A");
    for (const outsider of [p, q]) {
      const list = (await read(outsider)).data.messages.map(
        (m: any) => m.content,
      );
      expect(list).not.toContain("private to pair A");
    }
    // Someone waiting, never paired, has no access at all.
    for (const who of ["eve", "fay"]) {
      const read403 = await read(who);
      expect([read403.status, read403.code]).toEqual([403, "NOT_PAIRED"]);
      const send403 = await send(who, "hello?");
      expect([send403.status, send403.code]).toEqual([403, "NOT_PAIRED"]);
    }
    // The pair is never taken from the request: extra fields are refused.
    const forged = await call(p, "POST", "/v1/secret-santa/messages", {
      content: "x",
      pairId: "other",
      senderId: x,
    });
    expect(forged.status).toBe(400);
    expect(
      (await read(x)).data.messages.some((m: any) => m.content === "x"),
    ).toBe(false);
    expect(
      (
        await call(p, "GET", "/v1/secret-santa/messages?pairId=whatever")
      ).data.messages.map((m: any) => m.content),
    ).not.toContain("private to pair A");
  });

  it("cleans and bounds what is written", async () => {
    const [p] = pairB;
    const tagged = await send(p, "Hi <b>there</b> <script>x()</script>");
    expect(tagged.data.message.content).toBe("Hi there x()");
    expect((await send(p, "")).status).toBe(400);
    expect((await send(p, "   ")).status).toBe(400);
    expect((await send(p, "y".repeat(501))).status).toBe(400);
    expect((await send(p, 12)).status).toBe(400);
    expect((await send(p, "y".repeat(500))).status).toBe(201);
  });

  it("slows a sender who writes too fast", async () => {
    const [, q] = pairB;
    tick(120_000);
    const one = await call(q, "POST", "/v1/secret-santa/messages", {
      content: "a",
    });
    expect(one.status).toBe(201);
    const quick = await call(q, "POST", "/v1/secret-santa/messages", {
      content: "b",
    });
    expect([quick.status, quick.code]).toEqual([429, "RATE_LIMITED"]);
    // Eight in a minute is the ceiling.
    let refused = 0;
    for (let i = 0; i < 12; i++) {
      tick(2_500);
      if (
        (
          await call(q, "POST", "/v1/secret-santa/messages", {
            content: `n${i}`,
          })
        ).status === 429
      )
        refused += 1;
    }
    expect(refused).toBeGreaterThan(0);
    tick(3_700_000);
    expect(
      (await call(q, "POST", "/v1/secret-santa/messages", { content: "later" }))
        .status,
    ).toBe(201);
  });

  it("lets a player report the partner's message only, and moderators act on it", async () => {
    const [x, y] = pairA;
    tick(400_000);
    const rude = (await send(y, "an unkind word")).data.message;
    const mine = (await send(x, "my own words")).data.message;
    const report = (reporter: string, id: string) =>
      call(reporter, "POST", `/v1/secret-santa/messages/${id}/report`, {
        reason: "harassment",
        details: "not nice",
      });
    expect((await report(x, rude.id)).status).toBe(201);
    expect((await report(x, rude.id)).status).toBe(201); // repeat is harmless
    expect((await report(x, mine.id)).status).toBe(404); // not the partner's
    expect((await report(pairB[0], rude.id)).status).toBe(404); // not their pair
    expect((await report("eve", rude.id)).status).toBe(404);
    expect(
      (
        await call(x, "POST", `/v1/secret-santa/messages/${rude.id}/report`, {
          reason: "boring",
        })
      ).status,
    ).toBe(400);

    // The overview counts, and shows no message text anywhere.
    const overview = await call(
      "admin",
      "GET",
      "/v1/admin/secret-santa/overview",
    );
    expect(overview.data.overview.openReports).toBe(1);
    expect(JSON.stringify(overview.data)).not.toContain("unkind");

    // Players cannot reach moderation.
    expect(
      (await call(x, "GET", "/v1/admin/secret-santa/reports")).status,
    ).toBe(403);
    const list = await call("mod", "GET", "/v1/admin/secret-santa/reports");
    expect(list.data.items).toHaveLength(1);
    expect(list.data.items[0]).toMatchObject({
      content: "an unkind word",
      reason: "harassment",
      status: "open",
    });
    // A moderator may act, but only an administrator may pair or open.
    expect(
      (
        await call("mod", "POST", "/v1/admin/secret-santa/pair", {
          reason: "nope",
        })
      ).status,
    ).toBe(403);
    const removed = await call(
      "mod",
      "POST",
      `/v1/admin/secret-santa/reports/${list.data.items[0].id}`,
      { action: "remove_message", reason: "unkind to a partner" },
    );
    expect(removed.status).toBe(200);
    expect(removed.data).toMatchObject({
      status: "resolved",
      removed: true,
      content: "",
    });
    const shown = (await read(x)).data.messages.find(
      (m: any) => m.id === rude.id,
    );
    expect(shown).toMatchObject({ removed: true, content: "" });
    expect(
      (await call("admin", "GET", "/v1/admin/secret-santa/overview")).data
        .overview.openReports,
    ).toBe(0);
    // The action is in the audit log.
    const audit = await call("admin", "GET", "/v1/admin/audit");
    expect(JSON.stringify(audit.data)).toContain("secret_santa_remove_message");
  });
});
