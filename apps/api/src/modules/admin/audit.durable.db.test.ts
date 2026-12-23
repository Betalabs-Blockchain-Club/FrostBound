/**
 * The write-ahead audit against a real, throwaway PostgreSQL with migration
 * 0013 applied:  TEST_DATABASE_URL=postgres://... npm test
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AdminAuditService } from "./audit.js";
import { dropDatabaseWhenIdle } from "../../test-support/dropDatabase.js";

const url = process.env.TEST_DATABASE_URL;
const base = {
  actorId: "player_durable_test",
  action: "durable_test",
  reason: "Test reason",
  timestamp: new Date().toISOString(),
};

describe.skipIf(!url)("write-ahead audit on PostgreSQL", () => {
  // Its own database: audit.db.test.ts drops and recreates the table, and the
  // two files run in parallel.
  const name = `audit_durable_${Date.now()}`;
  const admin = new pg.Pool({ connectionString: url, max: 1 });
  const own = new URL(url ?? "postgres://x@localhost/x");
  own.pathname = `/${name}`;
  const pool = new pg.Pool({ connectionString: own.toString(), max: 8 });
  beforeAll(async () => {
    await admin.query(`CREATE DATABASE ${name}`);
    await pool.query(
      readFileSync(
        fileURLToPath(
          new URL(
            "../../../migrations/0013_admin_audit_log.sql",
            import.meta.url,
          ),
        ),
        "utf8",
      ),
    );
  });
  afterAll(async () => {
    await pool.end();
    await dropDatabaseWhenIdle(admin, name);
    await admin.end();
  });

  it("stores 30 concurrent audited actions once each, in an intact chain", async () => {
    const audit = new AdminAuditService(pool);
    const target = `run:${Date.now()}`;
    let applied = 0;
    await Promise.all(
      Array.from({ length: 30 }, (_, i) =>
        audit.audited({ ...base, target: `${target}:${i}` }, () => {
          applied += 1;
        }),
      ),
    );
    expect(applied).toBe(30);
    const rows = await pool.query(
      "SELECT count(*)::int AS n, count(DISTINCT id)::int AS d FROM admin_audit_log WHERE target LIKE $1",
      [`${target}:%`],
    );
    expect(rows.rows[0]).toEqual({ n: 30, d: 30 });
    const broken = await pool.query("SELECT verify_admin_audit_chain() AS seq");
    expect(broken.rows[0].seq).toBeNull();
  });

  it("refuses and applies nothing when the database cannot be reached", async () => {
    const dead = new pg.Pool({
      connectionString: "postgres://postgres:x@127.0.0.1:1/postgres",
      connectionTimeoutMillis: 500,
    });
    dead.on("error", () => {});
    const audit = new AdminAuditService(dead);
    let applied = false;
    const error = await audit
      .audited({ ...base, target: "never" }, () => {
        applied = true;
      })
      .catch((e) => e);
    await dead.end();
    expect(error.code).toBe("AUDIT_UNAVAILABLE");
    expect(applied).toBe(false);
    const rows = await pool.query(
      "SELECT 1 FROM admin_audit_log WHERE target = 'never'",
    );
    expect(rows.rowCount).toBe(0);
  });

  it("is idempotent for a retried id and keeps the table append-only", async () => {
    await pool.query("SELECT append_admin_audit($1,$2,$3,$4,$5,$6)", [
      "audit_dup_1",
      "a",
      "x",
      "t",
      "r",
      base.timestamp,
    ]);
    await pool.query("SELECT append_admin_audit($1,$2,$3,$4,$5,$6)", [
      "audit_dup_1",
      "a",
      "x",
      "t",
      "r",
      base.timestamp,
    ]);
    const n = await pool.query(
      "SELECT count(*)::int AS n FROM admin_audit_log WHERE id = 'audit_dup_1'",
    );
    expect(n.rows[0].n).toBe(1);
    await expect(
      pool.query(
        "UPDATE admin_audit_log SET reason = 'x' WHERE id = 'audit_dup_1'",
      ),
    ).rejects.toThrow();
    await expect(pool.query("DELETE FROM admin_audit_log")).rejects.toThrow();
  });

  it("works for a least-privilege role: SELECT and INSERT only, nothing else", async () => {
    const role = `fb_app_${Date.now()}`;
    await admin.query(`CREATE ROLE ${role} NOLOGIN`);
    try {
      await pool.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
      const as = async (sql: string, params: unknown[] = []) => {
        const client = await pool.connect();
        try {
          await client.query(`SET ROLE ${role}`);
          return await client.query(sql, params);
        } finally {
          await client.query("RESET ROLE");
          client.release();
        }
      };
      const attempt = (sql: string, params: unknown[] = []) =>
        as(sql, params).then(
          () => "allowed",
          (error: Error) => error.message,
        );
      const append = "SELECT append_admin_audit($1,'a','x','t','r',now())";
      // No grants: nothing at all.
      expect(await attempt("SELECT count(*) FROM admin_audit_log")).toMatch(
        /permission denied/,
      );
      expect(await attempt(append, ["audit_role_0"])).toMatch(
        /permission denied/,
      );
      await pool.query(
        `GRANT SELECT, INSERT ON admin_audit_log TO ${role};
         GRANT USAGE ON SEQUENCE admin_audit_log_seq_seq TO ${role}`,
      );
      expect(await attempt(append, ["audit_role_1"])).toBe("allowed");
      expect(await attempt("SELECT count(*) FROM admin_audit_log")).toBe(
        "allowed",
      );
      // Still no way to change or remove history, or to purge it.
      for (const sql of [
        "UPDATE admin_audit_log SET reason = 'x'",
        "DELETE FROM admin_audit_log",
        "TRUNCATE admin_audit_log",
        "SELECT purge_admin_audit(interval '400 days')",
      ])
        expect(await attempt(sql), sql).toMatch(
          /permission denied|append-only|not allowed|refus/i,
        );
    } finally {
      await pool
        .query(`REVOKE ALL ON admin_audit_log FROM ${role}`)
        .catch(() => {});
      await pool
        .query(`REVOKE ALL ON SEQUENCE admin_audit_log_seq_seq FROM ${role}`)
        .catch(() => {});
      await pool
        .query(`REVOKE ALL ON SCHEMA public FROM ${role}`)
        .catch(() => {});
      await admin.query(`DROP ROLE IF EXISTS ${role}`).catch(() => {});
    }
  });
});
