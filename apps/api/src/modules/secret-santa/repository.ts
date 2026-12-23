import type {
  SantaModerationAction,
  SantaOverview,
  SantaReportReason,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import { makePairs } from "./pairing.js";

export interface SantaEvent {
  id: string;
  status: "open" | "closed";
}

export interface Membership {
  event: SantaEvent | null;
  joined: boolean;
  pair: { id: string; partnerId: string; pairedAt: string } | null;
}

export interface StoredMessage {
  seq: number;
  id: string;
  pairId: string;
  senderId: string;
  body: string;
  createdAt: string;
  removed: boolean;
}

export interface StoredReport {
  id: string;
  messageId: string;
  reporterId: string;
  reason: SantaReportReason;
  details: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
  content: string;
  removed: boolean;
}

export type CanPair = (a: string, b: string) => boolean;

/**
 * The only door to Secret Santa data. Every method that acts for a player
 * takes that player's id and finds the pair itself; no caller can name a pair,
 * so there is nothing to forge.
 */
export interface SantaRepository {
  /** Opens (creating the event the first time, otherwise reopening) or closes. */
  setRegistration(open: boolean, now: Date): Promise<SantaEvent>;
  membership(playerId: string): Promise<Membership>;
  /** Idempotent. Refused with REGISTRATION_CLOSED unless registration is open. */
  join(playerId: string, now: Date): Promise<void>;
  /** Refused with ALREADY_PAIRED once paired. Returns whether a row was removed. */
  leave(playerId: string): Promise<boolean>;
  /**
   * Pairs everyone who is registered and not yet paired. Existing pairs are
   * never touched. Needs registration closed. Safe to repeat.
   */
  pair(now: Date, canPair: CanPair): Promise<{ created: number }>;
  overview(): Promise<SantaOverview>;
  recentMessageCount(playerId: string, since: Date): Promise<number>;
  /** NOT_PAIRED unless the player is in a pair of the current event. */
  addMessage(
    playerId: string,
    id: string,
    body: string,
    now: Date,
  ): Promise<{ message: StoredMessage; first: boolean }>;
  listMessages(
    playerId: string,
    afterSeq: number,
    limit: number,
  ): Promise<StoredMessage[]>;
  /** Idempotent. The message must be the partner's, in the reporter's pair. */
  report(
    id: string,
    reporterId: string,
    messageId: string,
    reason: SantaReportReason,
    details: string,
    now: Date,
  ): Promise<void>;
  listReports(status: "open" | "all"): Promise<StoredReport[]>;
  moderate(
    reportId: string,
    action: SantaModerationAction,
    actorId: string,
    now: Date,
  ): Promise<StoredReport>;
}

export const notPaired = () =>
  new ApiRouteError(403, "NOT_PAIRED", "You are not paired yet");
export const registrationClosed = () =>
  new ApiRouteError(
    409,
    "REGISTRATION_CLOSED",
    "Secret Santa registration is closed",
  );
export const alreadyPaired = () =>
  new ApiRouteError(
    409,
    "ALREADY_PAIRED",
    "You are already paired, so you cannot leave",
  );
export const noMessage = () =>
  new ApiRouteError(404, "MESSAGE_NOT_FOUND", "Message not found");
export const noReport = () =>
  new ApiRouteError(404, "REPORT_NOT_FOUND", "Report not found");

/** The same rules as the database, for development and tests without one. */
export class InMemorySantaRepository implements SantaRepository {
  private event: SantaEvent | undefined;
  /** playerId -> { pairId, slot } */
  private readonly participants = new Map<
    string,
    { pairId?: string; slot?: 1 | 2; joinedAt: string }
  >();
  private readonly pairs = new Map<
    string,
    { a: string; b: string; at: string }
  >();
  private readonly messages: StoredMessage[] = [];
  private readonly reports: StoredReport[] = [];
  private seq = 0;
  private pairCounter = 0;

  async setRegistration(open: boolean): Promise<SantaEvent> {
    if (!this.event) {
      if (!open)
        throw new ApiRouteError(
          409,
          "NO_EVENT",
          "Registration was never opened",
        );
      this.event = { id: "event_1", status: "open" };
    }
    this.event.status = open ? "open" : "closed";
    return { ...this.event };
  }

  async membership(playerId: string): Promise<Membership> {
    const row = this.participants.get(playerId);
    const pair = row?.pairId ? this.pairs.get(row.pairId) : undefined;
    return {
      event: this.event ? { ...this.event } : null,
      joined: Boolean(row),
      pair:
        row?.pairId && pair
          ? {
              id: row.pairId,
              partnerId: pair.a === playerId ? pair.b : pair.a,
              pairedAt: pair.at,
            }
          : null,
    };
  }

  async join(playerId: string, now: Date): Promise<void> {
    if (this.event?.status !== "open") throw registrationClosed();
    if (!this.participants.has(playerId))
      this.participants.set(playerId, { joinedAt: now.toISOString() });
  }

  async leave(playerId: string): Promise<boolean> {
    const row = this.participants.get(playerId);
    if (!row) return false;
    if (row.pairId) throw alreadyPaired();
    this.participants.delete(playerId);
    return true;
  }

  async pair(now: Date, canPair: CanPair): Promise<{ created: number }> {
    if (!this.event)
      throw new ApiRouteError(409, "NO_EVENT", "Registration was never opened");
    if (this.event.status === "open")
      throw new ApiRouteError(
        409,
        "REGISTRATION_STILL_OPEN",
        "Close registration before pairing",
      );
    const waiting = [...this.participants]
      .filter(([, row]) => !row.pairId)
      .map(([id]) => id)
      .sort();
    const { pairs } = makePairs(waiting, canPair);
    for (const [a, b] of pairs) {
      const pairId = `pair_${(this.pairCounter += 1)}`;
      this.pairs.set(pairId, { a, b, at: now.toISOString() });
      Object.assign(this.participants.get(a)!, { pairId, slot: 1 });
      Object.assign(this.participants.get(b)!, { pairId, slot: 2 });
    }
    return { created: pairs.length };
  }

  async overview(): Promise<SantaOverview> {
    const participants = this.participants.size;
    const paired = [...this.participants.values()].filter(
      (p) => p.pairId,
    ).length;
    return {
      status: this.event?.status ?? "none",
      eventId: this.event?.id ?? null,
      participants,
      pairs: this.pairs.size,
      pairedParticipants: paired,
      unpaired: participants - paired,
      messages: this.messages.length,
      openReports: this.reports.filter((r) => r.status === "open").length,
    };
  }

  async recentMessageCount(playerId: string, since: Date): Promise<number> {
    return this.messages.filter(
      (m) => m.senderId === playerId && new Date(m.createdAt) >= since,
    ).length;
  }

  async addMessage(playerId: string, id: string, body: string, now: Date) {
    const pairId = this.participants.get(playerId)?.pairId;
    if (!pairId) throw notPaired();
    const message: StoredMessage = {
      seq: (this.seq += 1),
      id,
      pairId,
      senderId: playerId,
      body,
      createdAt: now.toISOString(),
      removed: false,
    };
    const first = !this.messages.some(
      (m) => m.pairId === pairId && m.senderId === playerId,
    );
    this.messages.push(message);
    return { message: { ...message }, first };
  }

  async listMessages(playerId: string, afterSeq: number, limit: number) {
    const pairId = this.participants.get(playerId)?.pairId;
    if (!pairId) throw notPaired();
    return (
      this.messages
        .filter((m) => m.pairId === pairId && m.seq > afterSeq)
        .slice(0, limit)
        // A removed message keeps its place but not its words.
        .map((m) => ({ ...m, body: m.removed ? "" : m.body }))
    );
  }

  async report(
    id: string,
    reporterId: string,
    messageId: string,
    reason: SantaReportReason,
    details: string,
    now: Date,
  ) {
    const pairId = this.participants.get(reporterId)?.pairId;
    const message = this.messages.find((m) => m.id === messageId);
    if (
      !pairId ||
      !message ||
      message.pairId !== pairId ||
      message.senderId === reporterId
    )
      throw noMessage();
    if (
      this.reports.some(
        (r) => r.messageId === messageId && r.reporterId === reporterId,
      )
    )
      return;
    this.reports.push({
      id,
      messageId,
      reporterId,
      reason,
      details,
      status: "open",
      createdAt: now.toISOString(),
      content: "",
      removed: false,
    });
  }

  private view(report: StoredReport): StoredReport {
    const message = this.messages.find((m) => m.id === report.messageId)!;
    return {
      ...report,
      content: message.removed ? "" : message.body,
      removed: message.removed,
    };
  }

  async listReports(status: "open" | "all") {
    return this.reports
      .filter((r) => status === "all" || r.status === "open")
      .map((r) => this.view(r));
  }

  async moderate(
    reportId: string,
    action: SantaModerationAction,
    _actorId: string,
    now: Date,
  ) {
    const report = this.reports.find((r) => r.id === reportId);
    if (!report) throw noReport();
    if (report.status === "open") {
      if (action === "remove_message") {
        const message = this.messages.find((m) => m.id === report.messageId)!;
        message.removed = true;
        for (const other of this.reports)
          if (other.messageId === report.messageId && other.status === "open")
            other.status = "resolved";
      } else {
        report.status = action === "dismiss" ? "dismissed" : "resolved";
      }
      void now;
    }
    return this.view(report);
  }
}
