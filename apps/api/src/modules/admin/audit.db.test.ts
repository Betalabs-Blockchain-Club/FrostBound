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
import { AdminAuditService } from "./audit.js";

const url = process.env.TEST_DATABASE_URL;
const migration = readFileSync(
  fileURLToPath(
    new URL("../../../migrations/0013_admin_audit_log.sql", import.meta.url),
  ),
  "utf8",
);

describe.skipIf(!url)("durable admin audit log", () => {
  const pool = new pg.Pool({ connectionString: url, max: 2 });
  const refused = async (sql: string) =>
    pool.query(sql).then(
      () => "allowed",
      (error: Error) => error.message,
    );

  beforeAll(async () => {
    await pool.query("DROP TABLE IF EXISTS admin_audit_log CASCADE");
    await pool.query(migration);
    // Applying it twice must be harmless.
    await pool.query(migration);
  });
  afterAll(async () => {
    await pool.end();
  });

  const append = (id: string, at = new Date().toISOString(), reason = "r") =>
    pool.query("SELECT append_admin_audit($1,'a1','refund','p2',$2,$3)", [
      id,
      reason,
      at,
    ]);

  it("stores events and ignores a repeated id", async () => {
    await append("e1");
    await append("e1");
    await append("e2");
    const rows = await pool.query(
      "SELECT id FROM admin_audit_log ORDER BY seq",
    );
    expect(rows.rows.map((r) => r.id)).toEqual(["e1", "e2"]);
  });

  it("refuses to change, delete or truncate a row, whoever asks", async () => {
    expect(await refused("UPDATE admin_audit_log SET reason='x'")).toMatch(
      /append-only/,
    );
    expect(await refused("DELETE FROM admin_audit_log")).toMatch(/append-only/);
    expect(await refused("TRUNCATE admin_audit_log")).toMatch(/append-only/);
  });

  it("chains rows and notices tampering", async () => {
    expect(
      (await pool.query("SELECT verify_admin_audit_chain() v")).rows[0].v,
    ).toBeNull();
    await pool.query(
      "ALTER TABLE admin_audit_log DISABLE TRIGGER admin_audit_no_change",
    );
    await pool.query(
      "UPDATE admin_audit_log SET reason='forged' WHERE id='e1'",
    );
    await pool.query(
      "ALTER TABLE admin_audit_log ENABLE TRIGGER admin_audit_no_change",
    );
    const bad = (await pool.query("SELECT verify_admin_audit_chain() v"))
      .rows[0].v;
    expect(Number(bad)).toBeGreaterThan(0);
    await pool.query(
      "ALTER TABLE admin_audit_log DISABLE TRIGGER admin_audit_no_change",
    );
    await pool.query("UPDATE admin_audit_log SET reason='r' WHERE id='e1'");
    await pool.query(
      "ALTER TABLE admin_audit_log ENABLE TRIGGER admin_audit_no_change",
    );
    expect(
      (await pool.query("SELECT verify_admin_audit_chain() v")).rows[0].v,
    ).toBeNull();
  });

  it("purges only rows older than a year", async () => {
    const old = new Date(Date.now() - 500 * 86_400_000).toISOString();
    await append("old1", old);
    expect(
      await refused("SELECT purge_admin_audit(interval '30 days')"),
    ).toMatch(/never purged/);
    const done = await pool.query(
      "SELECT purge_admin_audit(interval '400 days') n",
    );
    expect(Number(done.rows[0].n)).toBe(1);
    const left = await pool.query("SELECT id FROM admin_audit_log");
    expect(left.rows.map((r) => r.id)).not.toContain("old1");
    expect(left.rows.length).toBeGreaterThanOrEqual(2);
    // The purge switch does not stay on for the session.
    expect(await refused("DELETE FROM admin_audit_log")).toMatch(/append-only/);
  });

  it("bounds the stored text", async () => {
    expect(
      await refused(
        `SELECT append_admin_audit('big','a','x','t','${"r".repeat(1001)}',now())`,
      ),
    ).toMatch(/check/i);
  });

  it("writes what the service records, and reloads it after a restart", async () => {
    const audit = new AdminAuditService(pool);
    audit.recordAction(
      "a9",
      "stage_changed",
      "village",
      "launch",
      new Date().toISOString(),
    );
    expect(await audit.flush()).toBe(0);
    const reloaded = new AdminAuditService(pool);
    await reloaded.initialize();
    expect(reloaded.list().some((e) => e.action === "stage_changed")).toBe(
      true,
    );
    expect(
      (await pool.query("SELECT verify_admin_audit_chain() v")).rows[0].v,
    ).toBeNull();
  });

  it("keeps events and retries when the database is down", async () => {
    const broken = {
      query: async () => {
        throw new Error("down");
      },
    } as unknown as pg.Pool;
    const audit = new AdminAuditService(broken);
    audit.recordAction(
      "a9",
      "refund",
      "p2",
      "reason",
      new Date().toISOString(),
    );
    expect(audit.list()).toHaveLength(1);
    expect(await audit.flush(300)).toBe(1);
    expect(audit.unsaved).toBe(1);
  });
});
