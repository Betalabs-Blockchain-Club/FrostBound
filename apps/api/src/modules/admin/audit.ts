import { randomUUID } from "node:crypto";
import type { AdminAuditEvent, PlayerId } from "@frostbound/contracts";
import type { Pool } from "pg";
import { ApiRouteError } from "../../http/router.js";

/** Most recent events kept in memory for the admin screen. */
const KEEP = 1000;
/** Events waiting to be written by the best-effort path; beyond this they are counted as dropped, never queued. */
const MAX_PENDING = 1000;
/** How long a durable audit write may take before the action is refused. */
const DURABLE_TIMEOUT_MS = 5000;

/**
 * The administrator audit trail. Events are shown from memory and written to
 * the append-only `admin_audit_log` table (migration 0013) when a pool is
 * given. A write that fails is retried with backoff and never lost silently:
 * the failure is logged by class, and `flush()` reports what is still unsaved.
 */
export class AdminAuditService {
  private events: AdminAuditEvent[] = [];
  private pending: AdminAuditEvent[] = [];
  private writing: Promise<void> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private failures = 0;
  private droppedCount = 0;

  constructor(private readonly pool?: Pool) {}

  /** Loads the latest events, so a restart does not blank the admin screen. */
  async initialize(): Promise<void> {
    if (!this.pool) return;
    const found = await this.pool.query<{
      id: string;
      actor_id: string;
      action: string;
      target: string;
      reason: string;
      occurred_at: Date;
    }>(
      `SELECT id, actor_id, action, target, reason, occurred_at
         FROM admin_audit_log ORDER BY seq DESC LIMIT $1`,
      [KEEP],
    );
    this.events = found.rows.reverse().map((row) => ({
      id: row.id,
      actorId: row.actor_id,
      action: row.action,
      target: row.target,
      reason: row.reason,
      timestamp: row.occurred_at.toISOString(),
    }));
  }

  record(input: Omit<AdminAuditEvent, "id">): AdminAuditEvent {
    const event: AdminAuditEvent = {
      id: `audit_${randomUUID()}`,
      ...input,
    };
    this.events.push(event);
    if (this.events.length > KEEP)
      this.events.splice(0, this.events.length - KEEP);
    if (this.pool) {
      if (this.pending.length >= MAX_PENDING) {
        // Bounded: memory never grows without limit. A dropped event is
        // counted and logged, so the loss is visible rather than silent.
        this.droppedCount += 1;
        console.error(
          `Audit event dropped (${this.droppedCount} so far): backlog is full, the database is unreachable`,
        );
      } else {
        this.pending.push(event);
        void this.write();
      }
    }
    return { ...event };
  }

  /** Best-effort events refused because the backlog was full. */
  get dropped(): number {
    return this.droppedCount;
  }

  /**
   * Stores one event in the database and only then returns. Throws a 503
   * `AUDIT_UNAVAILABLE` when it cannot, so the caller must not go on with the
   * action. The same id is safe to send twice (the database ignores a repeat).
   * Without a pool (development and tests) the event is kept in memory only.
   */
  async recordDurable(
    input: Omit<AdminAuditEvent, "id">,
  ): Promise<AdminAuditEvent> {
    const event: AdminAuditEvent = { id: `audit_${randomUUID()}`, ...input };
    if (this.pool) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.pool.query("SELECT append_admin_audit($1,$2,$3,$4,$5,$6)", [
            event.id,
            event.actorId,
            event.action.slice(0, 100),
            event.target.slice(0, 300),
            event.reason.slice(0, 1000),
            event.timestamp,
          ]),
          new Promise((_, reject) => {
            timer = setTimeout(
              () => reject(new Error("timeout")),
              DURABLE_TIMEOUT_MS,
            );
          }),
        ]);
      } catch (error) {
        // Only the kind of failure: messages can carry connection details.
        console.error(
          `Durable audit write failed (${error instanceof Error ? error.name : "error"})`,
        );
        throw new ApiRouteError(
          503,
          "AUDIT_UNAVAILABLE",
          "The audit log is unavailable, so the action was not performed. Try again shortly.",
        );
      } finally {
        clearTimeout(timer);
      }
    }
    this.events.push(event);
    if (this.events.length > KEEP)
      this.events.splice(0, this.events.length - KEEP);
    return { ...event };
  }

  /**
   * Write-ahead audit for a mutation: the event is stored first, the mutation
   * runs only afterwards. If the mutation then fails, a `<action>_failed`
   * event says so (best effort). This orders the two within one process; it
   * does not make a change in another system (a blockchain transaction, say)
   * atomic with the audit row.
   */
  async audited<T>(
    input: Omit<AdminAuditEvent, "id">,
    mutate: () => Promise<T> | T,
  ): Promise<{ result: T; audit: AdminAuditEvent }> {
    const audit = await this.recordDurable(input);
    try {
      return { result: await mutate(), audit };
    } catch (error) {
      await this.recordDurable({
        ...input,
        action: `${input.action}_failed`.slice(0, 100),
        reason: `Not applied after ${audit.id}: ${error instanceof Error ? error.name : "error"}`,
      }).catch(() => undefined);
      throw error;
    }
  }

  list(): AdminAuditEvent[] {
    return this.events.map((event) => ({ ...event }));
  }

  /** Events accepted but not yet stored. */
  get unsaved(): number {
    return this.pending.length;
  }

  /** Waits until everything recorded so far is stored, or gives up. */
  async flush(timeoutMs = 10_000): Promise<number> {
    const deadline = Date.now() + timeoutMs;
    while (this.pending.length > 0 && Date.now() < deadline) {
      clearTimeout(this.retry);
      this.retry = undefined;
      await this.write();
      if (this.pending.length > 0) await new Promise((r) => setTimeout(r, 100));
    }
    return this.pending.length;
  }

  private write(): Promise<void> {
    if (!this.pool || this.writing) return this.writing ?? Promise.resolve();
    this.writing = (async () => {
      try {
        while (this.pending.length > 0) {
          const event = this.pending[0]!;
          await this.pool!.query(
            "SELECT append_admin_audit($1,$2,$3,$4,$5,$6)",
            [
              event.id,
              event.actorId,
              event.action.slice(0, 100),
              event.target.slice(0, 300),
              event.reason.slice(0, 1000),
              event.timestamp,
            ],
          );
          this.pending.shift();
          this.failures = 0;
        }
      } catch (error) {
        this.failures += 1;
        // Only the kind of failure: messages can carry connection details.
        console.error(
          `Audit write failed (${error instanceof Error ? error.name : "error"}), ` +
            `${this.pending.length} waiting`,
        );
        const wait = Math.min(60_000, 1000 * 2 ** Math.min(this.failures, 6));
        this.retry = setTimeout(() => void this.write(), wait);
        this.retry.unref?.();
      } finally {
        this.writing = undefined;
      }
    })();
    return this.writing;
  }

  recordAction(
    actorId: PlayerId,
    action: string,
    target: string,
    reason: string,
    timestamp: string,
  ): AdminAuditEvent {
    return this.record({ actorId, action, target, reason, timestamp });
  }
}
