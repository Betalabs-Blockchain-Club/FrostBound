import { randomInt, randomUUID } from "node:crypto";
import type {
  AdminAuditEvent,
  PlayerId,
  PostOfficeMessage,
  PostOfficeMessageReport,
  SecretSantaAssignment,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import { AdminAuditService } from "../admin/audit.js";
import type { ResourceLedgerService } from "../activities/ledger.js";

const SEND_WINDOW_MS = 24 * 60 * 60 * 1000;
const MAX_MESSAGES_PER_WINDOW = 15;
const REPORT_WINDOW_MS = 60 * 60 * 1000;
const MAX_REPORTS_PER_WINDOW = 5;

interface StoredMessage extends PostOfficeMessage {
  removed: boolean;
}

interface IdempotentMessage {
  fingerprint: string;
  message: StoredMessage;
}

export interface SendPostOfficeMessageInput {
  recipientPlayerId: PlayerId;
  content: string;
  giftTokens: 0 | 1;
  idempotencyKey: string;
}

function recordBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiRouteError(
      400,
      "VALIDATION_ERROR",
      "Request body must be an object",
    );
  }
  return value as Record<string, unknown>;
}

export class PostOfficeService {
  private readonly messages: StoredMessage[] = [];
  private readonly messageByIdempotencyKey = new Map<
    string,
    IdempotentMessage
  >();
  private readonly blocksByPlayer = new Map<PlayerId, Set<PlayerId>>();
  private readonly messageReports: PostOfficeMessageReport[] = [];
  private readonly optedInSantaPlayers = new Set<PlayerId>();
  private readonly santaAssignments = new Map<PlayerId, PlayerId>();
  private readonly messageTimestampsBySender = new Map<PlayerId, number[]>();
  private santaDrawAt: string | null = null;

  constructor(
    private readonly ledger: ResourceLedgerService,
    private readonly isActivePlayer: (playerId: PlayerId) => Promise<boolean>,
    readonly audit = new AdminAuditService(),
    private readonly randomIndex: (maxExclusive: number) => number = (max) =>
      randomInt(max),
  ) {}

  async sendMessage(
    senderPlayerId: PlayerId,
    body: unknown,
    now: Date = new Date(),
  ): Promise<PostOfficeMessage> {
    const input = this.parseMessage(body);
    if (input.recipientPlayerId === senderPlayerId) {
      throw new ApiRouteError(
        400,
        "INVALID_RECIPIENT",
        "You cannot send a note to yourself",
      );
    }
    if (!(await this.isActivePlayer(input.recipientPlayerId))) {
      throw new ApiRouteError(
        404,
        "RECIPIENT_UNAVAILABLE",
        "Recipient is unavailable",
      );
    }
    const idempotencyKey = `${senderPlayerId}:${input.idempotencyKey}`;
    const fingerprint = JSON.stringify({
      recipientPlayerId: input.recipientPlayerId,
      content: input.content,
      giftTokens: input.giftTokens,
    });
    const existing = this.messageByIdempotencyKey.get(idempotencyKey);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        throw new ApiRouteError(
          409,
          "IDEMPOTENCY_CONFLICT",
          "This idempotency key was already used for a different note",
        );
      }
      return this.toPublicMessage(existing.message);
    }

    return this.ledger.withPlayerLock(senderPlayerId, async () => {
      const replay = this.messageByIdempotencyKey.get(idempotencyKey);
      if (replay) {
        if (replay.fingerprint !== fingerprint) {
          throw new ApiRouteError(
            409,
            "IDEMPOTENCY_CONFLICT",
            "This idempotency key was already used for a different note",
          );
        }
        return this.toPublicMessage(replay.message);
      }
      if (
        this.isBlocked(senderPlayerId, input.recipientPlayerId) ||
        this.isBlocked(input.recipientPlayerId, senderPlayerId)
      ) {
        throw new ApiRouteError(
          404,
          "RECIPIENT_UNAVAILABLE",
          "Recipient is unavailable",
        );
      }

      const recent = (
        this.messageTimestampsBySender.get(senderPlayerId) ?? []
      ).filter((timestamp) => now.getTime() - timestamp < SEND_WINDOW_MS);
      if (recent.length >= MAX_MESSAGES_PER_WINDOW) {
        throw new ApiRouteError(
          429,
          "POST_OFFICE_RATE_LIMITED",
          "Daily note limit reached; try again later",
        );
      }

      const id = `note_${randomUUID()}`;
      if (input.giftTokens === 1) {
        const timestamp = now.toISOString();
        await this.ledger.debit({
          playerId: senderPlayerId,
          grants: [{ resource: "gift_tokens", quantity: 1 }],
          sourceType: "community_gift",
          sourceId: id,
          reason: "Sent one free gift token through the Post Office",
          idempotencyKey: `post-office-send:${input.idempotencyKey}`,
          timestamp,
        });
        await this.ledger.credit({
          playerId: input.recipientPlayerId,
          grants: [{ resource: "gift_tokens", quantity: 1 }],
          sourceType: "community_gift",
          sourceId: id,
          reason: "Received one free gift token through the Post Office",
          idempotencyKey: `post-office-receive:${input.idempotencyKey}`,
          timestamp,
        });
      }
      const message: StoredMessage = {
        id,
        senderPlayerId,
        recipientPlayerId: input.recipientPlayerId,
        content: input.content,
        giftTokens: input.giftTokens,
        createdAt: now.toISOString(),
        removed: false,
      };
      this.messages.push(message);
      this.messageByIdempotencyKey.set(idempotencyKey, {
        fingerprint,
        message,
      });
      recent.push(now.getTime());
      this.messageTimestampsBySender.set(senderPlayerId, recent);
      return this.toPublicMessage(message);
    });
  }

  listMessages(playerId: PlayerId): PostOfficeMessage[] {
    return this.messages
      .filter(
        (message) =>
          !message.removed &&
          (message.senderPlayerId === playerId ||
            message.recipientPlayerId === playerId),
      )
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((message) => this.toPublicMessage(message));
  }

  async addBlock(
    playerId: PlayerId,
    targetPlayerId: string,
  ): Promise<PlayerId[]> {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(targetPlayerId)) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", "Invalid player ID");
    }
    if (targetPlayerId === playerId) {
      throw new ApiRouteError(
        400,
        "INVALID_BLOCK",
        "You cannot block yourself",
      );
    }
    if (!(await this.isActivePlayer(targetPlayerId))) {
      throw new ApiRouteError(404, "PLAYER_NOT_FOUND", "Player not found");
    }
    const blocks = this.blocksByPlayer.get(playerId) ?? new Set<PlayerId>();
    blocks.add(targetPlayerId);
    this.blocksByPlayer.set(playerId, blocks);
    this.santaAssignments.clear();
    this.santaDrawAt = null;
    return [...blocks];
  }

  removeBlock(playerId: PlayerId, targetPlayerId: PlayerId): PlayerId[] {
    const blocks = this.blocksByPlayer.get(playerId);
    blocks?.delete(targetPlayerId);
    if (blocks?.size === 0) this.blocksByPlayer.delete(playerId);
    this.santaAssignments.clear();
    this.santaDrawAt = null;
    return this.listBlocks(playerId);
  }

  listBlocks(playerId: PlayerId): PlayerId[] {
    return [...(this.blocksByPlayer.get(playerId) ?? new Set<PlayerId>())];
  }

  async setSecretSantaOptIn(
    playerId: PlayerId,
    optedIn: boolean,
  ): Promise<SecretSantaAssignment> {
    if (optedIn && !(await this.isActivePlayer(playerId))) {
      throw new ApiRouteError(404, "PLAYER_NOT_FOUND", "Player not found");
    }
    if (optedIn) this.optedInSantaPlayers.add(playerId);
    else this.optedInSantaPlayers.delete(playerId);
    this.santaAssignments.clear();
    this.santaDrawAt = null;
    return this.getSecretSantaAssignment(playerId);
  }

  getSecretSantaAssignment(playerId: PlayerId): SecretSantaAssignment {
    const optedIn = this.optedInSantaPlayers.has(playerId);
    return {
      optedIn,
      recipientPlayerId: optedIn
        ? (this.santaAssignments.get(playerId) ?? null)
        : null,
      drawAt: optedIn ? this.santaDrawAt : null,
    };
  }

  async drawSecretSanta(
    actorId: PlayerId,
    reason: string,
    now: Date = new Date(),
  ): Promise<{ participantCount: number; audit: AdminAuditEvent }> {
    const participants = (
      await Promise.all(
        [...this.optedInSantaPlayers].map(async (playerId) => ({
          playerId,
          active: await this.isActivePlayer(playerId),
        })),
      )
    )
      .filter((entry) => entry.active)
      .map((entry) => entry.playerId);
    if (participants.length < 2) {
      throw new ApiRouteError(
        409,
        "NOT_ENOUGH_PARTICIPANTS",
        "At least two participants must opt in before a draw",
      );
    }
    if (participants.length > 200) {
      throw new ApiRouteError(
        409,
        "TOO_MANY_PARTICIPANTS",
        "The current draw limit is 200 participants",
      );
    }
    this.santaAssignments.clear();
    this.santaDrawAt = null;
    const shuffled = this.shuffle(participants);
    const candidateMap = new Map(
      shuffled.map((giver) => [
        giver,
        this.shuffle(
          shuffled.filter(
            (recipient) =>
              recipient !== giver &&
              !this.isBlocked(giver, recipient) &&
              !this.isBlocked(recipient, giver),
          ),
        ),
      ]),
    );
    const giverByRecipient = new Map<PlayerId, PlayerId>();
    const assign = (giver: PlayerId, visited: Set<PlayerId>): boolean => {
      for (const recipient of candidateMap.get(giver) ?? []) {
        if (visited.has(recipient)) continue;
        visited.add(recipient);
        const currentGiver = giverByRecipient.get(recipient);
        if (!currentGiver || assign(currentGiver, visited)) {
          giverByRecipient.set(recipient, giver);
          return true;
        }
      }
      return false;
    };
    for (const giver of shuffled) {
      if (!assign(giver, new Set<PlayerId>())) {
        throw new ApiRouteError(
          409,
          "NO_VALID_MATCHING",
          "No assignment satisfies all participant blocks; update participation or blocks",
        );
      }
    }

    this.santaAssignments.clear();
    for (const [recipient, giver] of giverByRecipient) {
      this.santaAssignments.set(giver, recipient);
    }
    this.santaDrawAt = now.toISOString();
    const audit = this.audit.recordAction(
      actorId,
      "secret_santa_draw",
      `participants:${participants.length}`,
      reason,
      this.santaDrawAt,
    );
    return { participantCount: participants.length, audit };
  }

  reportMessage(
    reporterPlayerId: PlayerId,
    messageId: string,
    body: unknown,
    now: Date = new Date(),
  ): PostOfficeMessageReport {
    const input = recordBody(body);
    if (
      Object.keys(input).some((key) => !["reason", "details"].includes(key))
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (
      typeof input.reason !== "string" ||
      !["spam", "harassment", "unsafe", "other"].includes(input.reason)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Choose a report reason",
      );
    }
    if (
      typeof input.details !== "string" ||
      input.details.trim().length < 3 ||
      input.details.trim().length > 500
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "details must be 3-500 characters",
      );
    }
    const message = this.messages.find(
      (candidate) =>
        candidate.id === messageId &&
        candidate.recipientPlayerId === reporterPlayerId &&
        !candidate.removed,
    );
    if (!message) {
      throw new ApiRouteError(404, "MESSAGE_NOT_FOUND", "Message not found");
    }
    const recent = this.messageReports.filter(
      (report) =>
        report.reporterPlayerId === reporterPlayerId &&
        now.getTime() - Date.parse(report.createdAt) < REPORT_WINDOW_MS,
    );
    if (recent.length >= MAX_REPORTS_PER_WINDOW) {
      throw new ApiRouteError(
        429,
        "REPORT_RATE_LIMITED",
        "Report limit reached; try again later",
      );
    }
    if (
      recent.some(
        (report) => report.messageId === messageId && report.status === "open",
      )
    ) {
      throw new ApiRouteError(
        409,
        "DUPLICATE_REPORT",
        "You already reported this message",
      );
    }
    const report: PostOfficeMessageReport = {
      id: `message_report_${randomUUID()}`,
      messageId,
      reporterPlayerId,
      reason: input.reason as PostOfficeMessageReport["reason"],
      details: input.details.trim(),
      status: "open",
      createdAt: now.toISOString(),
      content: message.content,
      senderPlayerId: message.senderPlayerId,
      recipientPlayerId: message.recipientPlayerId,
    };
    this.messageReports.push(report);
    return { ...report };
  }

  listReportedMessages(): PostOfficeMessageReport[] {
    return this.messageReports
      .filter((report) => report.status === "open")
      .map((report) => ({ ...report }));
  }

  moderateMessage(
    actorId: PlayerId,
    reportId: string,
    body: unknown,
    now: Date = new Date(),
  ): { report: PostOfficeMessageReport; audit: AdminAuditEvent } {
    const input = recordBody(body);
    if (Object.keys(input).some((key) => !["action", "reason"].includes(key))) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (input.action !== "remove" && input.action !== "dismiss") {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "action must be remove or dismiss",
      );
    }
    if (
      typeof input.reason !== "string" ||
      input.reason.trim().length < 3 ||
      input.reason.trim().length > 500
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "reason must be 3-500 characters",
      );
    }
    const report = this.messageReports.find(
      (candidate) => candidate.id === reportId && candidate.status === "open",
    );
    if (!report)
      throw new ApiRouteError(404, "REPORT_NOT_FOUND", "Open report not found");
    if (input.action === "remove") {
      const message = this.messages.find(
        (candidate) => candidate.id === report.messageId,
      );
      if (message) message.removed = true;
    }
    report.status = input.action === "dismiss" ? "dismissed" : "resolved";
    report.resolvedAt = now.toISOString();
    const audit = this.audit.recordAction(
      actorId,
      `post_office_${input.action}`,
      `message:${report.messageId}`,
      input.reason.trim(),
      now.toISOString(),
    );
    return { report: { ...report }, audit };
  }

  private parseMessage(value: unknown): SendPostOfficeMessageInput {
    const body = recordBody(value);
    if (
      Object.keys(body).some(
        (key) =>
          ![
            "recipientPlayerId",
            "content",
            "giftTokens",
            "idempotencyKey",
          ].includes(key),
      )
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (
      typeof body.recipientPlayerId !== "string" ||
      !/^[A-Za-z0-9_-]{1,64}$/.test(body.recipientPlayerId)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "recipientPlayerId is required",
      );
    }
    if (
      typeof body.content !== "string" ||
      body.content.trim().length < 1 ||
      body.content.trim().length > 500
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "content must be 1-500 characters",
      );
    }
    const giftTokens = body.giftTokens ?? 0;
    if (giftTokens !== 0 && giftTokens !== 1) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "giftTokens must be 0 or 1",
      );
    }
    if (
      typeof body.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(body.idempotencyKey)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "idempotencyKey must be 8-100 safe characters",
      );
    }
    return {
      recipientPlayerId: body.recipientPlayerId,
      content: body.content.trim(),
      giftTokens,
      idempotencyKey: body.idempotencyKey,
    };
  }

  private isBlocked(from: PlayerId, to: PlayerId): boolean {
    return this.blocksByPlayer.get(from)?.has(to) ?? false;
  }

  private shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let index = result.length - 1; index > 0; index -= 1) {
      const target = this.randomIndex(index + 1);
      [result[index], result[target]] = [result[target]!, result[index]!];
    }
    return result;
  }

  private toPublicMessage(message: StoredMessage): PostOfficeMessage {
    return {
      id: message.id,
      senderPlayerId: message.senderPlayerId,
      recipientPlayerId: message.recipientPlayerId,
      content: message.content,
      giftTokens: message.giftTokens,
      createdAt: message.createdAt,
    };
  }
}
