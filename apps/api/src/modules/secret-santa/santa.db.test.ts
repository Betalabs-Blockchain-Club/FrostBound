/**
 * Runs against a throwaway PostgreSQL: set TEST_DATABASE_URL to one that holds
 * nothing you need (never the Neon database). Skipped otherwise.
 *   docker run -d -p 127.0.0.1:55432:5432 -e POSTGRES_PASSWORD=x postgres:16-alpine
 *   TEST_DATABASE_URL=postgres://postgres:x@127.0.0.1:55432/postgres npm test
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminAuditService } from "../admin/audit.js";
import { PostgresSantaRepository } from "./postgres.js";
import { SANTA_LIMITS, SecretSantaService } from "./service.js";

const configured = process.env.TEST_DATABASE_URL;
// This file drops and recreates tables. It refuses anything but a local server,
// so a real connection string left in the environment can never be wiped.
const local = (value: string) =>
  ["localhost", "127.0.0.1", "::1", "[::1]"].includes(new URL(value).hostname);
if (configured && !local(configured))
  throw new Error(
    "TEST_DATABASE_URL must point at a local throwaway database: this test drops tables",
  );
const url = configured;
const sql = (file: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../migrations/${file}`, import.meta.url)),
    "utf8",
  );
const PLAYERS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7"];
const now = new Date("2026-12-20T10:00:00Z");
const anyone = () => true;

describe.skipIf(!url)("Secret Santa in PostgreSQL", () => {
  const pool = new pg.Pool({ connectionString: url, max: 12 });
  const repo = () => new PostgresSantaRepository(pool);
  const refused = (work: Promise<unknown>) =>
    work.then(
      () => "allowed",
      (error: Error & { code?: string }) => error.code ?? error.message,
    );

  beforeAll(async () => {
    await pool.query(
      "DROP TABLE IF EXISTS secret_santa_reports, secret_santa_messages, secret_santa_participants, secret_santa_pairs, secret_santa_events CASCADE",
    );
    await pool.query("DROP TABLE IF EXISTS players CASCADE");
    await pool.query(`CREATE TABLE players (id text PRIMARY KEY)`);
    for (const id of PLAYERS)
      await pool.query("INSERT INTO players (id) VALUES ($1)", [id]);
    await pool.query(sql("0014_secret_santa.sql"));
    await pool.query(sql("0014_secret_santa.sql")); // safe to run twice
  });
  afterAll(async () => {
    await pool.end();
  });

  it("starts with nothing and refuses what cannot be done yet", async () => {
    const r = repo();
    expect((await r.overview()).status).toBe("none");
    expect(await refused(r.join("p1", now))).toBe("REGISTRATION_CLOSED");
    expect(await refused(r.pair(now, anyone))).toBe("NO_EVENT");
    expect(await refused(r.setRegistration(false, now))).toBe("NO_EVENT");
  });

  it("registers players once each, even when asked at the same moment", async () => {
    const r = repo();
    await r.setRegistration(true, now);
    await r.setRegistration(true, now); // repeat: same event
    await Promise.all(Array.from({ length: 10 }, () => r.join("p1", now)));
    for (const id of ["p2", "p3", "p4", "p5"]) await r.join(id, now);
    const rows = await pool.query(
      "SELECT count(*)::int n FROM secret_santa_participants",
    );
    expect(rows.rows[0].n).toBe(5);
    expect(
      (await pool.query("SELECT count(*)::int n FROM secret_santa_events"))
        .rows[0].n,
    ).toBe(1);
    expect(await refused(r.pair(now, anyone))).toBe("REGISTRATION_STILL_OPEN");
  });

  it("pairs five into two pairs and one waiting, once, however many ask at once", async () => {
    const r = repo();
    await r.setRegistration(false, now);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => repo().pair(now, anyone)),
    );
    expect(results.reduce((sum, x) => sum + x.created, 0)).toBe(2);
    const overview = await r.overview();
    expect(overview).toMatchObject({
      participants: 5,
      pairs: 2,
      pairedParticipants: 4,
      unpaired: 1,
    });
    // Exactly two per pair, in slots 1 and 2, nobody twice.
    const sizes = await pool.query(
      "SELECT pair_id, count(*)::int n, array_agg(pair_slot ORDER BY pair_slot) slots FROM secret_santa_participants WHERE pair_id IS NOT NULL GROUP BY pair_id",
    );
    expect(sizes.rows.map((x) => [x.n, x.slots])).toEqual([
      [2, [1, 2]],
      [2, [1, 2]],
    ]);
  });

  it("keeps the pairs across a restart and never reshuffles on repeat", async () => {
    const before = await Promise.all(
      PLAYERS.slice(0, 5).map((p) => repo().membership(p)),
    );
    const mapping = before.map((m) => m.pair?.partnerId ?? null);
    // A new pool stands in for an API restart.
    const other = new pg.Pool({ connectionString: url, max: 2 });
    const restarted = new PostgresSantaRepository(other);
    const after = await Promise.all(
      PLAYERS.slice(0, 5).map((p) => restarted.membership(p)),
    );
    expect(after.map((m) => m.pair?.partnerId ?? null)).toEqual(mapping);
    for (let i = 0; i < 3; i++)
      expect((await restarted.pair(now, anyone)).created).toBe(0);
    expect(
      (
        await Promise.all(
          PLAYERS.slice(0, 5).map((p) => restarted.membership(p)),
        )
      ).map((m) => m.pair?.partnerId ?? null),
    ).toEqual(mapping);
    // Partners are mutual and never the player.
    PLAYERS.slice(0, 5).forEach((p, i) => {
      const partner = mapping[i];
      if (partner) {
        expect(partner).not.toBe(p);
        expect(mapping[PLAYERS.indexOf(partner)]).toBe(p);
      }
    });
    await other.end();
  });

  it("pairs a late joiner with the one waiting, leaving the others alone", async () => {
    const r = repo();
    const before = await Promise.all(
      PLAYERS.slice(0, 5).map((p) => r.membership(p)),
    );
    const waiting = PLAYERS.slice(0, 5)[before.findIndex((m) => !m.pair)]!;
    await r.setRegistration(true, now);
    await r.join("p6", now);
    await r.setRegistration(false, now);
    expect((await r.pair(now, anyone)).created).toBe(1);
    expect((await r.membership("p6")).pair?.partnerId).toBe(waiting);
    for (const [i, m] of before.entries())
      if (m.pair)
        expect((await r.membership(PLAYERS[i]!)).pair?.partnerId).toBe(
          m.pair.partnerId,
        );
  });

  it("refuses leaving once paired, allows it before", async () => {
    const r = repo();
    expect(await refused(r.leave("p1"))).toBe("ALREADY_PAIRED");
    await r.setRegistration(true, now);
    await r.join("p7", now);
    expect(await r.leave("p7")).toBe(true);
    expect(await r.leave("p7")).toBe(false);
    await r.setRegistration(false, now);
  });

  it("holds its rules in the schema, whatever the code does", async () => {
    const event = (await pool.query("SELECT id FROM secret_santa_events"))
      .rows[0].id;
    const pair = (
      await pool.query(
        "SELECT pair_id FROM secret_santa_participants WHERE pair_id IS NOT NULL LIMIT 1",
      )
    ).rows[0].pair_id;
    await pool.query(
      "INSERT INTO players (id) VALUES ('x1') ON CONFLICT DO NOTHING",
    );
    // The same player twice in one event.
    expect(
      await refused(
        pool.query(
          "INSERT INTO secret_santa_participants (event_id, player_id) VALUES ($1, 'p1')",
          [event],
        ),
      ),
    ).toBe("23505");
    // A third member of a pair, and a slot that does not exist.
    expect(
      await refused(
        pool.query(
          "INSERT INTO secret_santa_participants (event_id, player_id, pair_id, pair_slot) VALUES ($1, 'x1', $2, 1)",
          [event, pair],
        ),
      ),
    ).toBe("23505");
    expect(
      await refused(
        pool.query(
          "INSERT INTO secret_santa_participants (event_id, player_id, pair_id, pair_slot) VALUES ($1, 'x1', $2, 3)",
          [event, pair],
        ),
      ),
    ).toBe("23514");
    // A pair id without a slot.
    expect(
      await refused(
        pool.query(
          "INSERT INTO secret_santa_participants (event_id, player_id, pair_id) VALUES ($1, 'x1', $2)",
          [event, pair],
        ),
      ),
    ).toBe("23514");
    // A pair in an event it does not belong to.
    expect(
      await refused(
        pool.query(
          "UPDATE secret_santa_participants SET pair_id = 'nope', pair_slot = 1 WHERE player_id = 'p1'",
        ),
      ),
    ).toBe("23503");
  });

  describe("messages", () => {
    const partnerOf = async (id: string) =>
      (await repo().membership(id)).pair!.partnerId;
    let a = "";
    let b = "";
    let c = "";
    let d = "";

    beforeAll(async () => {
      a = "p1";
      b = await partnerOf(a);
      c = PLAYERS.slice(0, 6).find((p) => p !== a && p !== b)!;
      d = await partnerOf(c);
    });

    it("lets only pair members write, orders them, flags the first", async () => {
      const r = repo();
      expect(await refused(r.addMessage("x1", "m0", "hi", now))).toBe(
        "NOT_PAIRED",
      );
      expect(await refused(r.listMessages("x1", 0, 50))).toBe("allowed"); // nothing, not someone's
      const one = await r.addMessage(
        a,
        "m1",
        "Merry Christmas",
        new Date(now.getTime() + 1000),
      );
      expect(one.first).toBe(true);
      expect(
        (await r.addMessage(a, "m2", "again", new Date(now.getTime() + 2000)))
          .first,
      ).toBe(false);
      expect(
        (
          await r.addMessage(
            b,
            "m3",
            "and to you",
            new Date(now.getTime() + 3000),
          )
        ).first,
      ).toBe(true);
      for (const who of [a, b])
        expect((await r.listMessages(who, 0, 50)).map((m) => m.body)).toEqual([
          "Merry Christmas",
          "again",
          "and to you",
        ]);
      const afterFirst = await r.listMessages(a, one.message.seq, 50);
      expect(afterFirst.map((m) => m.id)).toEqual(["m2", "m3"]);
      expect(await r.recentMessageCount(a, now)).toBe(2);
    });

    it("keeps one pair out of another's messages", async () => {
      const r = repo();
      await r.addMessage(c, "m4", "only for my partner", now);
      expect((await r.listMessages(d, 0, 50)).map((m) => m.body)).toEqual([
        "only for my partner",
      ]);
      for (const who of [a, b])
        expect(
          (await r.listMessages(who, 0, 50)).map((m) => m.body),
        ).not.toContain("only for my partner");
      expect(await r.listMessages("x1", 0, 50)).toEqual([]);
    });

    it("bounds a message in the schema as well", async () => {
      expect(
        await refused(repo().addMessage(a, "big", "x".repeat(501), now)),
      ).toBe("23514");
      expect(await refused(repo().addMessage(a, "none", "", now))).toBe(
        "23514",
      );
    });

    it("takes reports only from the pair, and a removal blanks the text for everyone", async () => {
      const r = repo();
      expect(await refused(r.report("r1", c, "m1", "spam", "", now))).toBe(
        "MESSAGE_NOT_FOUND",
      ); // another pair's
      expect(await refused(r.report("r2", a, "m1", "spam", "", now))).toBe(
        "MESSAGE_NOT_FOUND",
      ); // own message
      await r.report("r3", b, "m1", "harassment", "rude", now);
      await r.report("r4", b, "m1", "harassment", "rude", now); // repeat
      expect((await r.overview()).openReports).toBe(1);
      const [report] = await r.listReports("open");
      expect(report).toMatchObject({
        messageId: "m1",
        content: "Merry Christmas",
      });
      const done = await r.moderate(report!.id, "remove_message", "mod", now);
      expect(done).toMatchObject({
        status: "resolved",
        removed: true,
        content: "",
      });
      expect((await r.moderate(report!.id, "dismiss", "mod", now)).status).toBe(
        "resolved",
      ); // repeat: no change
      expect((await r.listMessages(b, 0, 50))[0]).toMatchObject({
        id: "m1",
        removed: true,
        body: "",
      });
      expect((await r.overview()).openReports).toBe(0);
      expect(await refused(r.moderate("missing", "dismiss", "mod", now))).toBe(
        "REPORT_NOT_FOUND",
      );
    });

    it("counts messages without exposing them", async () => {
      const overview = await repo().overview();
      expect(overview.messages).toBeGreaterThan(0);
      expect(JSON.stringify(overview)).not.toContain("Merry");
    });
  });

  describe("write limits, counted from the database", () => {
    const service = () =>
      new SecretSantaService({
        repository: repo(),
        profileOf: async (id) => ({ displayName: id, avatarId: "avatar_01" }),
        canPair: anyone,
        audit: new AdminAuditService(),
      });
    const send = (who: string, at: Date) =>
      service().send(who, { content: "Warm winter wishes" }, at);
    const code = (work: Promise<unknown>) =>
      work.then(
        () => "sent",
        (error: { code?: string; status?: number }) =>
          `${error.status}:${error.code}`,
      );
    const base = new Date("2026-12-21T12:00:00Z");
    const later = (seconds: number) =>
      new Date(base.getTime() + seconds * 1000);
    let writer = "";
    let heavy = "";

    beforeAll(async () => {
      const pairOf = async (id: string) => (await repo().membership(id)).pair!;
      writer = "p1";
      const other = (await pairOf(writer)).partnerId;
      heavy = PLAYERS.slice(0, 6).find((p) => p !== writer && p !== other)!;
    });

    it("allows one message at a time, then at most eight a minute", async () => {
      expect(SANTA_LIMITS.perMinute).toBe(8);
      expect(await code(send(writer, later(0)))).toBe("sent");
      // Too soon after the last one: refused, and nothing is stored for it.
      expect(await code(send(writer, later(1)))).toBe("429:RATE_LIMITED");
      for (let step = 1; step < 8; step++)
        expect(await code(send(writer, later(step * 3)))).toBe("sent");
      // Eight inside one minute; the ninth waits, even from a new service.
      expect(await code(send(writer, later(26)))).toBe("429:RATE_LIMITED");
      // The minute has passed: writing resumes.
      expect(await code(send(writer, later(90)))).toBe("sent");
      // The partner has their own allowance.
      const partner = (await repo().membership(writer)).pair!.partnerId;
      expect(await code(send(partner, later(27)))).toBe("sent");
    });

    it("allows at most sixty an hour", async () => {
      const { id: pairId } = (await repo().membership(heavy)).pair!;
      for (let k = 1; k <= SANTA_LIMITS.perHour; k++)
        await pool.query(
          "INSERT INTO secret_santa_messages (id, pair_id, sender_id, body, created_at) VALUES ($1, $2, $3, 'hello', $4)",
          [`bulk_${k}`, pairId, heavy, new Date(base.getTime() - k * 50_000)],
        );
      expect(await code(send(heavy, later(0)))).toBe("429:RATE_LIMITED");
      // An hour later the old ones no longer count.
      expect(await code(send(heavy, later(3 * 3600)))).toBe("sent");
    });
  });
});
