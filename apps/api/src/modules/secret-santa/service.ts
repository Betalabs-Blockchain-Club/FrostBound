import { randomUUID } from "node:crypto";
import {
  DEFAULT_AVATAR_ID,
  SANTA_REPORT_REASONS,
  type AvatarId,
  type SantaMessage,
  type SantaMessageList,
  type SantaModerationAction,
  type SantaOverview,
  type SantaPairingResult,
  type SantaPartner,
  type SantaReport,
  type SantaReportReason,
  type SantaSendResult,
  type SantaState,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { AdminAuditService } from "../admin/audit.js";
import type {
  CanPair,
  SantaRepository,
  StoredMessage,
  StoredReport,
} from "./repository.js";
import { cleanDetails, cleanMessage } from "./text.js";

export interface SantaProfile {
  displayName: string;
  avatarId: AvatarId;
}

export interface SantaDeps {
  repository: SantaRepository;
  /**
   * The player's public profile, or undefined when they cannot take part
   * (unknown, suspended, or not finished setting up).
   */
  profileOf: (playerId: string) => Promise<SantaProfile | undefined>;
  /** Players who must not be paired (for example, who blocked each other). */
  canPair?: CanPair;
  audit: AdminAuditService;
}

const MODERATIONS: readonly SantaModerationAction[] = [
  "dismiss",
  "resolve",
  "remove_message",
];
const PAGE = 200;

/** Limits on how fast one player can write. */
export const SANTA_LIMITS = {
  minIntervalMs: 2_000,
  perMinute: 8,
  perHour: 60,
} as const;

const fallbackPartner: SantaPartner = {
  displayName: "A fellow villager",
  avatarId: DEFAULT_AVATAR_ID,
};

export class SecretSantaService {
  constructor(private readonly deps: SantaDeps) {}

  private get repo() {
    return this.deps.repository;
  }

  private async partnerOf(playerId: string): Promise<SantaPartner> {
    const profile = await this.deps.profileOf(playerId);
    return profile
      ? { displayName: profile.displayName, avatarId: profile.avatarId }
      : fallbackPartner;
  }

  async state(playerId: string): Promise<SantaState> {
    const { event, joined, pair } = await this.repo.membership(playerId);
    const registrationOpen = event?.status === "open";
    if (pair)
      return {
        status: "paired",
        registrationOpen,
        partner: await this.partnerOf(pair.partnerId),
        pairedAt: pair.pairedAt,
      };
    const base = { registrationOpen, partner: null, pairedAt: null };
    if (!joined)
      return { ...base, status: registrationOpen ? "open" : "closed" };
    // Joined, not paired: pairing has either not run or left this player over.
    const overview = await this.repo.overview();
    return {
      ...base,
      status: overview.pairs > 0 ? "waiting" : "registered",
    };
  }

  async join(playerId: string, now: Date): Promise<SantaState> {
    if (!(await this.deps.profileOf(playerId)))
      throw new ApiRouteError(
        409,
        "PROFILE_REQUIRED",
        "Finish setting up your profile to join Secret Santa",
      );
    await this.repo.join(playerId, now);
    return this.state(playerId);
  }

  async leave(playerId: string): Promise<SantaState> {
    await this.repo.leave(playerId);
    return this.state(playerId);
  }

  private async view(
    viewerId: string,
    partnerId: string,
    rows: StoredMessage[],
  ): Promise<SantaMessage[]> {
    const [me, partner] = await Promise.all([
      this.partnerOf(viewerId),
      this.partnerOf(partnerId),
    ]);
    return rows.map((row) => ({
      id: row.id,
      mine: row.senderId === viewerId,
      sender: row.senderId === viewerId ? me : partner,
      content: row.body,
      createdAt: row.createdAt,
      removed: row.removed,
    }));
  }

  async messages(playerId: string, after: unknown): Promise<SantaMessageList> {
    const { pair } = await this.repo.membership(playerId);
    if (!pair)
      throw new ApiRouteError(403, "NOT_PAIRED", "You are not paired yet");
    const afterSeq =
      typeof after === "string" && /^\d{1,15}$/.test(after) ? Number(after) : 0;
    const rows = await this.repo.listMessages(playerId, afterSeq, PAGE);
    return {
      messages: await this.view(playerId, pair.partnerId, rows),
      cursor: rows.length > 0 ? String(rows[rows.length - 1]!.seq) : null,
    };
  }

  async send(
    playerId: string,
    body: unknown,
    now: Date,
  ): Promise<SantaSendResult> {
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "content")
    )
      throw new ApiRouteError(400, "VALIDATION_ERROR", "content is required");
    const cleaned = cleanMessage((body as { content?: unknown }).content);
    if (!cleaned.ok)
      throw new ApiRouteError(400, "VALIDATION_ERROR", cleaned.message);

    const { pair } = await this.repo.membership(playerId);
    if (!pair)
      throw new ApiRouteError(403, "NOT_PAIRED", "You are not paired yet");

    const [recent, minute, hour] = await Promise.all([
      this.repo.recentMessageCount(
        playerId,
        new Date(now.getTime() - SANTA_LIMITS.minIntervalMs),
      ),
      this.repo.recentMessageCount(playerId, new Date(now.getTime() - 60_000)),
      this.repo.recentMessageCount(
        playerId,
        new Date(now.getTime() - 3_600_000),
      ),
    ]);
    if (recent > 0 || minute >= SANTA_LIMITS.perMinute)
      throw new ApiRouteError(
        429,
        "RATE_LIMITED",
        "Easy there, Santa's helper. Wait a moment before sending another",
      );
    if (hour >= SANTA_LIMITS.perHour)
      throw new ApiRouteError(
        429,
        "RATE_LIMITED",
        "That is a lot of cheer for one hour. Try again a little later",
      );

    const { message, first } = await this.repo.addMessage(
      playerId,
      `santa_msg_${randomUUID()}`,
      cleaned.value,
      now,
    );
    const [view] = await this.view(playerId, pair.partnerId, [message]);
    return { message: view!, first };
  }

  async report(
    playerId: string,
    messageId: string,
    body: unknown,
    now: Date,
  ): Promise<{ reported: true }> {
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new ApiRouteError(400, "VALIDATION_ERROR", "reason is required");
    const { reason, details, ...rest } = body as Record<string, unknown>;
    const cleanedDetails = cleanDetails(details);
    if (
      Object.keys(rest).length > 0 ||
      !(SANTA_REPORT_REASONS as readonly unknown[]).includes(reason) ||
      cleanedDetails === undefined
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "A valid reason is required",
      );
    await this.repo.report(
      `santa_report_${randomUUID()}`,
      playerId,
      messageId,
      reason as SantaReportReason,
      cleanedDetails,
      now,
    );
    return { reported: true };
  }

  // ---- administration ----------------------------------------------------

  overview(): Promise<SantaOverview> {
    return this.repo.overview();
  }

  private requireReason(reason: unknown): string {
    if (
      typeof reason !== "string" ||
      reason.trim().length < 3 ||
      reason.trim().length > 500
    )
      throw new ApiRouteError(400, "VALIDATION_ERROR", "reason is required");
    return reason.trim();
  }

  async setRegistration(
    actorId: string,
    open: unknown,
    reason: unknown,
    now: Date,
  ): Promise<SantaOverview> {
    if (typeof open !== "boolean")
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "open must be true or false",
      );
    const why = this.requireReason(reason);
    await this.repo.setRegistration(open, now);
    this.deps.audit.recordAction(
      actorId,
      open ? "secret_santa_open" : "secret_santa_close",
      "secret-santa",
      why,
      now.toISOString(),
    );
    return this.repo.overview();
  }

  async pair(
    actorId: string,
    reason: unknown,
    now: Date,
  ): Promise<SantaPairingResult> {
    const why = this.requireReason(reason);
    const { created } = await this.repo.pair(
      now,
      this.deps.canPair ?? (() => true),
    );
    // Recorded only when something happened; a repeat leaves no extra entry.
    if (created > 0)
      this.deps.audit.recordAction(
        actorId,
        "secret_santa_pair",
        `pairs:${created}`,
        why,
        now.toISOString(),
      );
    return { created, overview: await this.repo.overview() };
  }

  private reportView(row: StoredReport): SantaReport {
    return {
      id: row.id,
      messageId: row.messageId,
      reason: row.reason,
      details: row.details,
      status: row.status,
      createdAt: row.createdAt,
      content: row.content,
      removed: row.removed,
    };
  }

  async reports(status: unknown): Promise<SantaReport[]> {
    const rows = await this.repo.listReports(status === "all" ? "all" : "open");
    return rows.map((row) => this.reportView(row));
  }

  async moderate(
    actorId: string,
    reportId: string,
    body: unknown,
    now: Date,
  ): Promise<SantaReport> {
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new ApiRouteError(400, "VALIDATION_ERROR", "action is required");
    const { action, reason, ...rest } = body as Record<string, unknown>;
    if (
      Object.keys(rest).length > 0 ||
      !(MODERATIONS as readonly unknown[]).includes(action)
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "A valid action is required",
      );
    const why = this.requireReason(reason);
    const report = await this.repo.moderate(
      reportId,
      action as SantaModerationAction,
      actorId,
      now,
    );
    this.deps.audit.recordAction(
      actorId,
      `secret_santa_${action as string}`,
      reportId,
      why,
      now.toISOString(),
    );
    return this.reportView(report);
  }
}
