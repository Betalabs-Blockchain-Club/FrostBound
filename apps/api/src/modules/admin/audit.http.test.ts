/**
 * HTTP-level failure injection for the write-ahead admin audit: real server,
 * real routes, a fake audit database that can fail or hang, and a fake chain
 * client (no RPC is ever contacted). Receipts use their own throwaway database
 * when TEST_DATABASE_URL is set.
 */
import { spawnSync } from "node:child_process";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { InMemorySessionResolver } from "../../middleware/auth.js";
import { createInMemoryPlayerRepository } from "../../players/repository.js";
import { createApiServer } from "../../server.js";
import { ActivityService } from "../activities/service.js";
import { AdminAuditService } from "./audit.js";
import { dropDatabaseWhenIdle } from "../../test-support/dropDatabase.js";

const SECRET_ERROR =
  "connection to postgres://svc:s3cret-pw@db.internal/audit failed";
type Mode = "ok" | "fail" | "hang";

function auditDb() {
  const rows: { action: string; reason: string }[] = [];
  const state = { mode: "ok" as Mode };
  const pool = {
    query: async (_sql: string, p: string[]) => {
      if (state.mode === "fail") throw new Error(SECRET_ERROR);
      if (state.mode === "hang") return new Promise(() => {});
      rows.push({ action: p[2]!, reason: p[4]! });
      return { rows: [] };
    },
  } as unknown as pg.Pool;
  return { pool, rows, state };
}

const hash = `0x${"ab".repeat(32)}`;
const auth = new InMemorySessionResolver();
for (const [t, id, roles] of [
  ["t_alice", "player_alice", []],
  ["t_bob", "player_bob", []],
  ["t_mod", "player_mod", ["moderator"]],
  ["t_admin", "player_admin", ["admin"]],
] as const)
  auth.registerSession(t, {
    playerId: id,
    eligibilityStatus: "eligible",
    accountStatus: "active",
    roles,
  });

async function start(extra: Record<string, unknown>) {
  const db = auditDb();
  let now = new Date("2026-12-11T00:00:00.000Z");
  const server = createApiServer({
    auth,
    now: () => now,
    adminAudit: new AdminAuditService(db.pool),
    ...extra,
  } as never);
  await server.ready;
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const call = async (
    method: string,
    path: string,
    token: string,
    body?: unknown,
  ) => {
    const reply = await fetch(base + path, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const text = await reply.text();
    now = new Date(now.getTime() + 4000);
    return { status: reply.status, text, json: JSON.parse(text || "null") };
  };
  return {
    call,
    db,
    close: () => new Promise<void>((r) => server.close(() => r())),
  };
}

const noLeak = (text: string) => {
  expect(text).not.toMatch(
    /s3cret|postgres:\/\/|db\.internal|stack|at .*\.ts/i,
  );
};

describe("community moderation over HTTP", () => {
  it("503s and changes nothing when the audit cannot be stored; succeeds and audits otherwise", async () => {
    const w = await start({});
    const wish = await w.call("POST", "/v1/wishes", "t_alice", {
      content: "Public wish for review",
      visibility: "public",
    });
    const report = await w.call("POST", "/v1/community/reports", "t_bob", {
      wishId: wish.json.data.id,
      reason: "spam",
      details: "Please review",
    });
    const url = `/v1/admin/moderation/reports/${report.json.data.id}`;
    const body = { action: "hide", reason: "Removed after review" };
    const queued = async () =>
      (await w.call("GET", "/v1/admin/moderation/reports", "t_mod")).json.data
        .items;

    for (const mode of ["fail"] as Mode[]) {
      w.db.state.mode = mode;
      const refused = await w.call("POST", url, "t_mod", body);
      expect(refused.status).toBe(503);
      expect(refused.json.error.code).toBe("AUDIT_UNAVAILABLE");
      noLeak(refused.text);
    }
    const still = await queued();
    expect(still).toHaveLength(1);
    expect(still[0].hidden).toBe(false);
    expect(w.db.rows).toHaveLength(0);

    w.db.state.mode = "ok";
    const done = await w.call("POST", url, "t_mod", body);
    expect(done.status).toBe(200);
    expect(w.db.rows.map((r) => r.action)).toEqual(["moderation_hide"]);
    expect(await queued()).toHaveLength(0);
    await w.close();
  });

  it("503s within the timeout when the audit database hangs", async () => {
    const w = await start({});
    const wish = await w.call("POST", "/v1/wishes", "t_alice", {
      content: "Another public wish",
      visibility: "public",
    });
    const report = await w.call("POST", "/v1/community/reports", "t_bob", {
      wishId: wish.json.data.id,
      reason: "spam",
      details: "Please review",
    });
    w.db.state.mode = "hang";
    const started = Date.now();
    const refused = await w.call(
      "POST",
      `/v1/admin/moderation/reports/${report.json.data.id}`,
      "t_mod",
      { action: "hide", reason: "Removed after review" },
    );
    expect(refused.status).toBe(503);
    expect(Date.now() - started).toBeLessThan(8000);
    await w.close();
  }, 20_000);

  it("keeps unauthorised callers out before any audit is attempted", async () => {
    const w = await start({});
    const url = "/v1/admin/moderation/reports/x";
    const body = { action: "hide", reason: "Removed after review" };
    expect((await w.call("POST", url, "t_alice", body)).status).toBe(403);
    expect(w.db.rows).toHaveLength(0);
    await w.close();
  });
});

describe("receipt-chain admin actions over HTTP", () => {
  const publishing = (fail: boolean) => ({
    recordDeployment: async () => {
      if (fail) throw new Error(SECRET_ERROR);
      return { address: `0x${"cd".repeat(20)}` };
    },
    submitTransaction: async () => {
      if (fail) throw new Error(SECRET_ERROR);
      return { receiptCount: 2 };
    },
  });
  const setup = (fail = false) =>
    ({ publishing: publishing(fail), minConfirmations: 1 }) as never;

  it("deployment: audit failure and hang refuse with 503 and never reach the chain client", async () => {
    let touched = 0;
    const receipts = {
      publishing: {
        recordDeployment: async () => {
          touched += 1;
          return { address: "0x" };
        },
      },
      minConfirmations: 1,
    };
    const w = await start({ receipts });
    w.db.state.mode = "fail";
    const refused = await w.call(
      "POST",
      "/v1/admin/chain/deployment",
      "t_admin",
      {
        transactionHash: hash,
      },
    );
    expect(refused.status).toBe(503);
    expect(refused.json.error.code).toBe("AUDIT_UNAVAILABLE");
    noLeak(refused.text);
    w.db.state.mode = "hang";
    const hung = await w.call("POST", "/v1/admin/chain/deployment", "t_admin", {
      transactionHash: hash,
    });
    expect(hung.status).toBe(503);
    expect(touched).toBe(0);
    await w.close();
  }, 20_000);

  it("deployment: success writes the audit row first; a failing chain step records a _failed event and leaks nothing", async () => {
    const ok = await start({ receipts: setup(false) });
    const good = await ok.call(
      "POST",
      "/v1/admin/chain/deployment",
      "t_admin",
      {
        transactionHash: hash,
      },
    );
    expect(good.status).toBe(200);
    expect(ok.db.rows.map((r) => r.action)).toEqual([
      "receipt_contract_deployed",
    ]);
    await ok.close();

    const bad = await start({ receipts: setup(true) });
    const failed = await bad.call(
      "POST",
      "/v1/admin/chain/deployment",
      "t_admin",
      {
        transactionHash: hash,
      },
    );
    expect(failed.status).toBeGreaterThanOrEqual(500);
    noLeak(failed.text);
    expect(bad.db.rows.map((r) => r.action)).toEqual([
      "receipt_contract_deployed",
      "receipt_contract_deployed_failed",
    ]);
    expect(bad.db.rows[1]!.reason).toContain("Error");
    expect(bad.db.rows[1]!.reason).not.toMatch(/s3cret|postgres:/);
    await bad.close();
  });

  it("refuses non-admins and malformed hashes without auditing", async () => {
    const w = await start({ receipts: setup() });
    expect(
      (
        await w.call("POST", "/v1/admin/chain/deployment", "t_mod", {
          transactionHash: hash,
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await w.call("POST", "/v1/admin/chain/deployment", "t_admin", {
          transactionHash: "0x12",
        })
      ).status,
    ).toBe(400);
    expect(w.db.rows).toHaveLength(0);
    await w.close();
  });
});

const adminUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!adminUrl)(
  "receipt publishing record over HTTP (own database)",
  () => {
    const name = `audit_http_${Date.now()}`;
    const admin = new pg.Pool({ connectionString: adminUrl, max: 1 });
    const own = new URL(adminUrl ?? "postgres://x@localhost/x");
    own.pathname = `/${name}`;
    let pool: pg.Pool;

    beforeAll(async () => {
      await admin.query(`CREATE DATABASE ${name}`);
      const run = spawnSync(
        process.execPath,
        ["--import", "tsx", "src/db/migrate.ts"],
        {
          env: { ...process.env, DATABASE_URL: own.toString() },
          encoding: "utf8",
        },
      );
      expect(run.status, run.stderr).toBe(0);
      pool = new pg.Pool({ connectionString: own.toString(), max: 4 });
    }, 60_000);
    afterAll(async () => {
      await pool?.end();
      await dropDatabaseWhenIdle(admin, name);
      await admin.end();
    });

    it("publishing: audit failure prevents submission; success and chain failure are classified", async () => {
      let submitted = 0;
      const receipts = (fail: boolean) =>
        ({
          publishing: {
            submitTransaction: async () => {
              submitted += 1;
              if (fail) throw new Error(SECRET_ERROR);
              return { receiptCount: 2 };
            },
          },
          recorder: {},
          minConfirmations: 1,
        }) as never;
      const post = (w: Awaited<ReturnType<typeof start>>) =>
        w.call("POST", "/v1/admin/chain/transactions", "t_admin", {
          transactionHash: hash,
        });

      const a = await start({ databasePool: pool, receipts: receipts(false) });
      a.db.state.mode = "fail";
      const refused = await post(a);
      expect(refused.status).toBe(503);
      expect(refused.json.error.code).toBe("AUDIT_UNAVAILABLE");
      noLeak(refused.text);
      expect(submitted).toBe(0);
      a.db.state.mode = "ok";
      const ok = await post(a);
      expect(ok.status).toBe(200);
      expect(a.db.rows.map((r) => r.action)).toEqual(["receipts_published"]);
      await a.close();

      const b = await start({ databasePool: pool, receipts: receipts(true) });
      const failed = await post(b);
      noLeak(failed.text);
      expect(failed.status).toBeGreaterThanOrEqual(500);
      expect(b.db.rows.map((r) => r.action)).toEqual([
        "receipts_published",
        "receipts_published_failed",
      ]);
      await b.close();
    }, 60_000);
  },
);

describe("post-office moderation over HTTP", () => {
  it("503s without touching the note when the audit fails; succeeds with a durable row otherwise", async () => {
    const players = createInMemoryPlayerRepository();
    const activities = new ActivityService();
    const at = new Date("2026-12-11T00:00:00.000Z");
    const ids: string[] = [];
    const resolver = new InMemorySessionResolver();
    for (const [i, name] of ["alice", "bob", "admin"].entries()) {
      const created = await players.getOrCreate(
        {
          authUid: `uid_${name}`,
          collegeEmail: `${name}@college.edu`,
          emailVerified: true,
          displayName: name,
          avatarId: "avatar_01",
        } as never,
        at.toISOString(),
      );
      const done = await players.update(
        created.id,
        { displayName: `Player ${i}`, onboardingCompletedAt: at.toISOString() },
        at.toISOString(),
      );
      ids.push(done.id);
      resolver.registerSession(`t_${name}`, {
        playerId: done.id,
        eligibilityStatus: "eligible",
        accountStatus: "active",
        roles: name === "admin" ? ["admin"] : [],
      });
    }
    const w = await start({
      auth: resolver,
      players,
      activities,
      now: () => at,
      optionalFeatures: { postOffice: true },
    });
    const note = await w.call("POST", "/v1/post-office/messages", "t_alice", {
      recipientPlayerId: ids[1],
      content: "A friendly winter note",
      idempotencyKey: "note-key-0001",
      giftTokens: 0,
    });
    expect(note.status).toBe(201);
    const report = await w.call(
      "POST",
      `/v1/post-office/messages/${note.json.data.id}/report`,
      "t_bob",
      { reason: "other", details: "Please review this note" },
    );
    expect(report.status).toBe(201);
    const url = `/v1/admin/post-office/reports/${report.json.data.id}`;
    const body = { action: "remove", reason: "Removed after review" };
    const open = async () =>
      (await w.call("GET", "/v1/admin/post-office/reports", "t_admin")).json
        .data.items;

    w.db.state.mode = "fail";
    const refused = await w.call("POST", url, "t_admin", body);
    expect(refused.status).toBe(503);
    expect(refused.json.error.code).toBe("AUDIT_UNAVAILABLE");
    noLeak(refused.text);
    expect(await open()).toHaveLength(1);
    expect(w.db.rows).toHaveLength(0);

    w.db.state.mode = "ok";
    expect((await w.call("POST", url, "t_alice", body)).status).toBe(403);
    expect((await w.call("POST", url, "t_admin", body)).status).toBe(200);
    expect(w.db.rows.map((r) => r.action)).toEqual(["post_office_remove"]);
    await w.close();
  });
});
