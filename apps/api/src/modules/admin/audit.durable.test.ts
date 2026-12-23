/**
 * Failure injection for the write-ahead admin audit: a fake pool stands in for
 * PostgreSQL so every failure mode can be forced without a database.
 */
import type { Pool } from "pg";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiRouteError } from "../../http/router.js";
import { AdminAuditService } from "./audit.js";

type Row = unknown[];

function fakePool(behaviour: (params: Row) => Promise<unknown>) {
  const calls: Row[] = [];
  const pool = {
    query: vi.fn(async (_sql: string, params: Row) => {
      calls.push(params);
      return behaviour(params);
    }),
  } as unknown as Pool;
  return { pool, calls };
}

const input = {
  actorId: "player_admin",
  action: "moderation_hide",
  target: "wish:1",
  reason: "Test reason",
  timestamp: "2026-12-22T00:00:00.000Z",
};

afterEach(() => vi.useRealTimers());

describe("write-ahead admin audit", () => {
  it("refuses with 503 and runs no mutation when the audit write fails", async () => {
    const { pool } = fakePool(async () => {
      throw new Error("connection refused postgres://user:secret@host/db");
    });
    const audit = new AdminAuditService(pool);
    const mutate = vi.fn();
    const error = await audit.audited(input, mutate).catch((e) => e);
    expect(error).toBeInstanceOf(ApiRouteError);
    expect(error.status).toBe(503);
    expect(error.code).toBe("AUDIT_UNAVAILABLE");
    expect(error.message).not.toMatch(/secret|postgres:/);
    expect(mutate).not.toHaveBeenCalled();
    expect(audit.list()).toHaveLength(0);
  });

  it("stores the audit row before the mutation runs", async () => {
    const order: string[] = [];
    const { pool } = fakePool(async () => void order.push("audit"));
    const audit = new AdminAuditService(pool);
    const { result } = await audit.audited(input, () => {
      order.push("mutation");
      return "done";
    });
    expect(result).toBe("done");
    expect(order).toEqual(["audit", "mutation"]);
    expect(audit.list()).toHaveLength(1);
  });

  it("records a _failed event and rethrows when the mutation fails", async () => {
    const { pool, calls } = fakePool(async () => undefined);
    const audit = new AdminAuditService(pool);
    await expect(
      audit.audited(input, () => {
        throw new TypeError("boom");
      }),
    ).rejects.toThrow("boom");
    expect(calls.map((c) => c[2])).toEqual([
      "moderation_hide",
      "moderation_hide_failed",
    ]);
    expect(String(calls[1]![4])).toContain("TypeError");
  });

  it("still reports the mutation error when the _failed record also fails", async () => {
    let n = 0;
    const { pool } = fakePool(async () => {
      if (++n > 1) throw new Error("down");
    });
    const audit = new AdminAuditService(pool);
    await expect(
      audit.audited(input, () => {
        throw new RangeError("real cause");
      }),
    ).rejects.toThrow("real cause");
  });

  it("gives up on a hung database within the timeout", async () => {
    vi.useFakeTimers();
    const { pool } = fakePool(() => new Promise(() => {}));
    const audit = new AdminAuditService(pool);
    const outcome = audit.recordDurable(input).catch((e) => e);
    await vi.advanceTimersByTimeAsync(5001);
    expect((await outcome).code).toBe("AUDIT_UNAVAILABLE");
  });

  it("keeps every concurrent action: distinct ids, each stored exactly once", async () => {
    const { pool, calls } = fakePool(async () => {
      await new Promise((r) => setTimeout(r, Math.random() * 5));
    });
    const audit = new AdminAuditService(pool);
    await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        audit.audited({ ...input, target: `wish:${i}` }, () => i),
      ),
    );
    const ids = calls.map((c) => c[0]);
    expect(new Set(ids).size).toBe(40);
    expect(audit.list()).toHaveLength(40);
  });

  it("never lets the best-effort backlog grow without limit", async () => {
    const { pool } = fakePool(async () => {
      throw new Error("down");
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const audit = new AdminAuditService(pool);
    for (let i = 0; i < 1500; i += 1) audit.record(input);
    expect(audit.unsaved).toBeLessThanOrEqual(1000);
    expect(audit.dropped).toBeGreaterThanOrEqual(500);
    vi.restoreAllMocks();
  });

  it("works in memory when no database is configured (development)", async () => {
    const audit = new AdminAuditService();
    const { audit: event } = await audit.audited(input, () => 1);
    expect(audit.list().map((e) => e.id)).toEqual([event.id]);
  });
});
