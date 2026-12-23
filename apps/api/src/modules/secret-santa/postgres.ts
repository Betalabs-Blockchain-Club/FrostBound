import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type {
  SantaModerationAction,
  SantaOverview,
  SantaReportReason,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import { makePairs } from "./pairing.js";
import {
  alreadyPaired,
  noMessage,
  noReport,
  notPaired,
  registrationClosed,
  type CanPair,
  type Membership,
  type SantaEvent,
  type SantaRepository,
  type StoredMessage,
  type StoredReport,
} from "./repository.js";

/** The latest event is the current one. */
const CURRENT = `(SELECT id FROM secret_santa_events
                  ORDER BY created_at DESC, id DESC LIMIT 1)`;

interface MessageRow {
  seq: string;
  id: string;
  pair_id: string;
  sender_id: string;
  body: string;
  created_at: Date;
  removed_at: Date | null;
}

const toMessage = (row: MessageRow): StoredMessage => ({
  seq: Number(row.seq),
  id: row.id,
  pairId: row.pair_id,
  senderId: row.sender_id,
  body: row.removed_at ? "" : row.body,
  createdAt: row.created_at.toISOString(),
  removed: row.removed_at !== null,
});

/** Neon PostgreSQL is the source of truth; see migration 0014. */
export class PostgresSantaRepository implements SantaRepository {
  constructor(private readonly pool: Pool) {}

  private async inTransaction<T>(
    work: (client: PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async setRegistration(open: boolean, now: Date): Promise<SantaEvent> {
    return this.inTransaction(async (client) => {
      // Serializes concurrent first-time opens: a transaction-scoped lock.
      await client.query("SELECT pg_advisory_xact_lock(81746233)");
      const current = await client.query<{ id: string }>(
        `SELECT id FROM secret_santa_events
          ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
      );
      let id = current.rows[0]?.id;
      if (!id) {
        if (!open)
          throw new ApiRouteError(
            409,
            "NO_EVENT",
            "Registration was never opened",
          );
        id = `santa_${randomUUID()}`;
        await client.query(
          `INSERT INTO secret_santa_events
             (id, status, created_at, registration_changed_at)
           VALUES ($1, 'open', $2, $2)`,
          [id, now],
        );
        return { id, status: "open" as const };
      }
      const status = open ? "open" : "closed";
      await client.query(
        `UPDATE secret_santa_events
            SET status = $2,
                registration_changed_at = CASE WHEN status = $2
                  THEN registration_changed_at ELSE $3 END
          WHERE id = $1`,
        [id, status, now],
      );
      return { id, status };
    });
  }

  async membership(playerId: string): Promise<Membership> {
    const result = await this.pool.query<{
      event_id: string;
      status: "open" | "closed";
      player_id: string | null;
      pair_id: string | null;
      pair_created: Date | null;
      partner_id: string | null;
    }>(
      `SELECT e.id AS event_id, e.status, p.player_id, p.pair_id,
              pr.created_at AS pair_created,
              (SELECT q.player_id FROM secret_santa_participants q
                WHERE q.pair_id = p.pair_id AND q.player_id <> p.player_id
                LIMIT 1) AS partner_id
         FROM secret_santa_events e
         LEFT JOIN secret_santa_participants p
           ON p.event_id = e.id AND p.player_id = $1
         LEFT JOIN secret_santa_pairs pr ON pr.id = p.pair_id
        ORDER BY e.created_at DESC, e.id DESC LIMIT 1`,
      [playerId],
    );
    const row = result.rows[0];
    if (!row) return { event: null, joined: false, pair: null };
    return {
      event: { id: row.event_id, status: row.status },
      joined: row.player_id !== null,
      pair:
        row.pair_id && row.partner_id && row.pair_created
          ? {
              id: row.pair_id,
              partnerId: row.partner_id,
              pairedAt: row.pair_created.toISOString(),
            }
          : null,
    };
  }

  async join(playerId: string, now: Date): Promise<void> {
    await this.inTransaction(async (client) => {
      // A share lock: a concurrent close or pairing waits for this to finish.
      const event = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM secret_santa_events
          ORDER BY created_at DESC, id DESC LIMIT 1 FOR SHARE`,
      );
      const current = event.rows[0];
      if (!current || current.status !== "open") throw registrationClosed();
      await client.query(
        `INSERT INTO secret_santa_participants (event_id, player_id, joined_at)
         VALUES ($1, $2, $3) ON CONFLICT (event_id, player_id) DO NOTHING`,
        [current.id, playerId, now],
      );
    });
  }

  async leave(playerId: string): Promise<boolean> {
    return this.inTransaction(async (client) => {
      const removed = await client.query(
        `DELETE FROM secret_santa_participants
          WHERE player_id = $1 AND pair_id IS NULL AND event_id = ${CURRENT}`,
        [playerId],
      );
      if ((removed.rowCount ?? 0) > 0) return true;
      const paired = await client.query(
        `SELECT 1 FROM secret_santa_participants
          WHERE player_id = $1 AND pair_id IS NOT NULL AND event_id = ${CURRENT}`,
        [playerId],
      );
      if ((paired.rowCount ?? 0) > 0) throw alreadyPaired();
      return false;
    });
  }

  async pair(now: Date, canPair: CanPair): Promise<{ created: number }> {
    return this.inTransaction(async (client) => {
      // The event row is the lock: two pairing requests run one after another,
      // and the second finds nobody left to pair.
      const event = await client.query<{ id: string; status: string }>(
        `SELECT id, status FROM secret_santa_events
          ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
      );
      const current = event.rows[0];
      if (!current)
        throw new ApiRouteError(
          409,
          "NO_EVENT",
          "Registration was never opened",
        );
      if (current.status === "open")
        throw new ApiRouteError(
          409,
          "REGISTRATION_STILL_OPEN",
          "Close registration before pairing",
        );
      const waiting = await client.query<{ player_id: string }>(
        `SELECT player_id FROM secret_santa_participants
          WHERE event_id = $1 AND pair_id IS NULL
          ORDER BY player_id FOR UPDATE`,
        [current.id],
      );
      const { pairs } = makePairs(
        waiting.rows.map((row) => row.player_id),
        canPair,
      );
      for (const [a, b] of pairs) {
        const pairId = `pair_${randomUUID()}`;
        await client.query(
          `INSERT INTO secret_santa_pairs (id, event_id, created_at)
           VALUES ($1, $2, $3)`,
          [pairId, current.id, now],
        );
        const updated = await client.query(
          `UPDATE secret_santa_participants
              SET pair_id = $1,
                  pair_slot = CASE WHEN player_id = $3 THEN 1 ELSE 2 END
            WHERE event_id = $2 AND pair_id IS NULL AND player_id IN ($3, $4)`,
          [pairId, current.id, a, b],
        );
        // Both or neither: a short update would leave a pair of one.
        if (updated.rowCount !== 2)
          throw new Error("Pairing lost a participant");
      }
      if (pairs.length > 0)
        await client.query(
          "UPDATE secret_santa_events SET last_paired_at = $2 WHERE id = $1",
          [current.id, now],
        );
      return { created: pairs.length };
    });
  }

  async overview(): Promise<SantaOverview> {
    const result = await this.pool.query<{
      id: string;
      status: "open" | "closed";
      participants: string;
      paired: string;
      pairs: string;
      messages: string;
      reports: string;
    }>(
      `SELECT e.id, e.status,
          (SELECT count(*) FROM secret_santa_participants WHERE event_id = e.id) AS participants,
          (SELECT count(*) FROM secret_santa_participants
             WHERE event_id = e.id AND pair_id IS NOT NULL) AS paired,
          (SELECT count(*) FROM secret_santa_pairs WHERE event_id = e.id) AS pairs,
          (SELECT count(*) FROM secret_santa_messages m
             JOIN secret_santa_pairs p ON p.id = m.pair_id
            WHERE p.event_id = e.id) AS messages,
          (SELECT count(*) FROM secret_santa_reports r
             JOIN secret_santa_messages m ON m.id = r.message_id
             JOIN secret_santa_pairs p ON p.id = m.pair_id
            WHERE p.event_id = e.id AND r.status = 'open') AS reports
         FROM secret_santa_events e
        ORDER BY e.created_at DESC, e.id DESC LIMIT 1`,
    );
    const row = result.rows[0];
    if (!row)
      return {
        status: "none",
        eventId: null,
        participants: 0,
        pairs: 0,
        pairedParticipants: 0,
        unpaired: 0,
        messages: 0,
        openReports: 0,
      };
    const participants = Number(row.participants);
    const paired = Number(row.paired);
    return {
      status: row.status,
      eventId: row.id,
      participants,
      pairs: Number(row.pairs),
      pairedParticipants: paired,
      unpaired: participants - paired,
      messages: Number(row.messages),
      openReports: Number(row.reports),
    };
  }

  async recentMessageCount(playerId: string, since: Date): Promise<number> {
    const result = await this.pool.query<{ n: string }>(
      `SELECT count(*) AS n FROM secret_santa_messages
        WHERE sender_id = $1 AND created_at >= $2`,
      [playerId, since],
    );
    return Number(result.rows[0]?.n ?? 0);
  }

  async addMessage(playerId: string, id: string, body: string, now: Date) {
    // The pair comes from the sender's own membership, in the same statement
    // that writes, so a message can only land in the sender's own pair.
    const inserted = await this.pool.query<MessageRow>(
      `INSERT INTO secret_santa_messages (id, pair_id, sender_id, body, created_at)
       SELECT $1, p.pair_id, $2, $3, $4
         FROM secret_santa_participants p
        WHERE p.player_id = $2 AND p.pair_id IS NOT NULL
          AND p.event_id = ${CURRENT}
       RETURNING seq, id, pair_id, sender_id, body, created_at, removed_at`,
      [id, playerId, body, now],
    );
    const row = inserted.rows[0];
    if (!row) throw notPaired();
    const earliest = await this.pool.query<{ first: string }>(
      `SELECT min(seq) AS first FROM secret_santa_messages
        WHERE pair_id = $1 AND sender_id = $2`,
      [row.pair_id, playerId],
    );
    return {
      message: toMessage(row),
      first: earliest.rows[0]?.first === row.seq,
    };
  }

  async listMessages(playerId: string, afterSeq: number, limit: number) {
    const result = await this.pool.query<MessageRow>(
      `SELECT m.seq, m.id, m.pair_id, m.sender_id, m.body, m.created_at, m.removed_at
         FROM secret_santa_messages m
        WHERE m.pair_id = (
                SELECT p.pair_id FROM secret_santa_participants p
                 WHERE p.player_id = $1 AND p.pair_id IS NOT NULL
                   AND p.event_id = ${CURRENT})
          AND m.seq > $2
        ORDER BY m.seq LIMIT $3`,
      [playerId, afterSeq, limit],
    );
    return result.rows.map(toMessage);
  }

  async report(
    id: string,
    reporterId: string,
    messageId: string,
    reason: SantaReportReason,
    details: string,
    now: Date,
  ) {
    const inserted = await this.pool.query(
      `INSERT INTO secret_santa_reports
         (id, message_id, reporter_id, reason, details, created_at)
       SELECT $1, m.id, $2, $3, $4, $5
         FROM secret_santa_messages m
         JOIN secret_santa_participants p
           ON p.pair_id = m.pair_id AND p.player_id = $2
        WHERE m.id = $6 AND m.sender_id <> $2
       ON CONFLICT (message_id, reporter_id) DO NOTHING`,
      [id, reporterId, reason, details, now, messageId],
    );
    if ((inserted.rowCount ?? 0) > 0) return;
    // Nothing added: either already reported (fine) or not theirs to report.
    const existing = await this.pool.query(
      `SELECT 1 FROM secret_santa_reports WHERE message_id = $1 AND reporter_id = $2`,
      [messageId, reporterId],
    );
    if ((existing.rowCount ?? 0) === 0) throw noMessage();
  }

  private async reportRows(
    where: string,
    values: unknown[],
  ): Promise<StoredReport[]> {
    const result = await this.pool.query<{
      id: string;
      message_id: string;
      reporter_id: string;
      reason: SantaReportReason;
      details: string;
      status: "open" | "resolved" | "dismissed";
      created_at: Date;
      body: string;
      removed_at: Date | null;
    }>(
      `SELECT r.id, r.message_id, r.reporter_id, r.reason, r.details, r.status,
              r.created_at, m.body, m.removed_at
         FROM secret_santa_reports r
         JOIN secret_santa_messages m ON m.id = r.message_id
        ${where} ORDER BY r.created_at, r.id LIMIT 200`,
      values,
    );
    return result.rows.map((row) => ({
      id: row.id,
      messageId: row.message_id,
      reporterId: row.reporter_id,
      reason: row.reason,
      details: row.details,
      status: row.status,
      createdAt: row.created_at.toISOString(),
      content: row.removed_at ? "" : row.body,
      removed: row.removed_at !== null,
    }));
  }

  listReports(status: "open" | "all") {
    return this.reportRows(
      status === "open" ? "WHERE r.status = 'open'" : "",
      [],
    );
  }

  async moderate(
    reportId: string,
    action: SantaModerationAction,
    actorId: string,
    now: Date,
  ) {
    await this.inTransaction(async (client) => {
      const found = await client.query<{ status: string; message_id: string }>(
        "SELECT status, message_id FROM secret_santa_reports WHERE id = $1 FOR UPDATE",
        [reportId],
      );
      const report = found.rows[0];
      if (!report) throw noReport();
      if (report.status !== "open") return; // already handled: repeat is a no-op
      if (action === "remove_message") {
        await client.query(
          `UPDATE secret_santa_messages
              SET removed_at = COALESCE(removed_at, $2), removed_by = $3
            WHERE id = $1`,
          [report.message_id, now, actorId],
        );
        await client.query(
          `UPDATE secret_santa_reports
              SET status = 'resolved', resolved_at = $2, resolved_by = $3
            WHERE message_id = $1 AND status = 'open'`,
          [report.message_id, now, actorId],
        );
      } else {
        await client.query(
          `UPDATE secret_santa_reports
              SET status = $2, resolved_at = $3, resolved_by = $4
            WHERE id = $1`,
          [
            reportId,
            action === "dismiss" ? "dismissed" : "resolved",
            now,
            actorId,
          ],
        );
      }
    });
    const [report] = await this.reportRows("WHERE r.id = $1", [reportId]);
    if (!report) throw noReport();
    return report;
  }
}
