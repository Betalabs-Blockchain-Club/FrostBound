import { randomUUID } from "node:crypto";
import type {
  AdminAuditEvent,
  CommunityFeedItem,
  CommunityReport,
  CommunityReportReason,
  ModerationAction,
  ModerationQueueItem,
  PlayerId,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import { AdminAuditService } from "../admin/audit.js";
import type { WishesService } from "../wishes/service.js";

const REPORT_REASONS: readonly CommunityReportReason[] = [
  "spam",
  "harassment",
  "unsafe",
  "other",
];
const MODERATION_ACTIONS: readonly ModerationAction[] = ["hide", "dismiss"];
const REPORT_WINDOW_MS = 60 * 60 * 1000;
const MAX_REPORTS_PER_WINDOW = 5;
const MAX_REACTIONS_PER_WINDOW = 30;
const REACTION_WINDOW_MS = 60 * 60 * 1000;

function objectBody(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiRouteError(
      400,
      "VALIDATION_ERROR",
      "Request body must be an object",
    );
  }
  return value as Record<string, unknown>;
}

export class CommunityService {
  private readonly reactionsByWish = new Map<string, Set<PlayerId>>();
  private readonly reactionTimesByPlayer = new Map<PlayerId, number[]>();
  private readonly reports: CommunityReport[] = [];

  constructor(
    private readonly wishes: WishesService,
    readonly audit = new AdminAuditService(),
  ) {}

  getFeed(playerId: PlayerId): CommunityFeedItem[] {
    return this.wishes.listPublicWishes().map((wish) => {
      const reactions = this.reactionsByWish.get(wish.id);
      return {
        ...wish,
        supportCount: reactions?.size ?? 0,
        supportedByMe: reactions?.has(playerId) ?? false,
      };
    });
  }

  supportWish(
    playerId: PlayerId,
    wishId: string,
    supported: boolean,
    now: Date = new Date(),
  ): CommunityFeedItem {
    const wish = this.findPublicWish(wishId);
    const reactions = this.reactionsByWish.get(wishId) ?? new Set<PlayerId>();
    if (supported && !reactions.has(playerId)) {
      const recent = (this.reactionTimesByPlayer.get(playerId) ?? []).filter(
        (timestamp) => now.getTime() - timestamp < REACTION_WINDOW_MS,
      );
      if (recent.length >= MAX_REACTIONS_PER_WINDOW) {
        throw new ApiRouteError(
          429,
          "REACTION_RATE_LIMITED",
          "Support reaction limit reached; try again later",
        );
      }
      recent.push(now.getTime());
      this.reactionTimesByPlayer.set(playerId, recent);
      reactions.add(playerId);
    } else if (!supported) reactions.delete(playerId);
    if (reactions.size > 0) this.reactionsByWish.set(wishId, reactions);
    else this.reactionsByWish.delete(wishId);
    const current = this.getFeed(playerId).find((item) => item.id === wishId);
    if (current) return current;
    return { ...wish, supportCount: reactions.size, supportedByMe: supported };
  }

  reportWish(
    playerId: PlayerId,
    body: unknown,
    now: Date = new Date(),
  ): CommunityReport {
    const input = objectBody(body);
    if (
      Object.keys(input).some(
        (key) => !["wishId", "reason", "details"].includes(key),
      )
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (typeof input.wishId !== "string" || input.wishId.length > 100) {
      throw new ApiRouteError(400, "VALIDATION_ERROR", "wishId is required");
    }
    if (
      typeof input.reason !== "string" ||
      !REPORT_REASONS.includes(input.reason as CommunityReportReason)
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

    const wish = this.findPublicWish(input.wishId);
    if ("author" in wish && wish.author === playerId) {
      throw new ApiRouteError(
        400,
        "INVALID_REPORT",
        "You cannot report your own wish",
      );
    }

    const recent = this.reports.filter(
      (report) =>
        report.reporterPlayerId === playerId &&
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
        (report) =>
          report.targetId === input.wishId && report.status === "open",
      )
    ) {
      throw new ApiRouteError(
        409,
        "DUPLICATE_REPORT",
        "You already reported this wish",
      );
    }

    const report: CommunityReport = {
      id: `report_${randomUUID()}`,
      targetType: "wish",
      targetId: wish.id,
      reporterPlayerId: playerId,
      reason: input.reason as CommunityReportReason,
      details: input.details.trim(),
      status: "open",
      createdAt: now.toISOString(),
    };
    this.reports.push(report);
    return { ...report };
  }

  listModerationQueue(): ModerationQueueItem[] {
    return this.reports
      .filter((report) => report.status === "open")
      .flatMap((report) => {
        const content = this.wishes.getPublicWish(report.targetId, true);
        return content
          ? [
              {
                report: { ...report },
                content,
                hidden: !this.wishes.getPublicWish(content.id),
              },
            ]
          : [];
      });
  }

  async moderate(
    actorId: PlayerId,
    reportId: string,
    body: unknown,
    now: Date = new Date(),
  ): Promise<{ item: ModerationQueueItem; audit: AdminAuditEvent }> {
    const input = objectBody(body);
    if (Object.keys(input).some((key) => !["action", "reason"].includes(key))) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (
      typeof input.action !== "string" ||
      !MODERATION_ACTIONS.includes(input.action as ModerationAction)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Choose a moderation action",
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
    const report = this.reports.find(
      (candidate) => candidate.id === reportId && candidate.status === "open",
    );
    if (!report)
      throw new ApiRouteError(404, "REPORT_NOT_FOUND", "Open report not found");
    const content = this.wishes.getPublicWish(report.targetId, true);
    if (!content)
      throw new ApiRouteError(
        404,
        "CONTENT_NOT_FOUND",
        "Public content not found",
      );

    const action = input.action as ModerationAction;
    // The audit row is stored first; if that fails nothing below runs.
    const { audit } = await this.audit.audited(
      {
        actorId,
        action: `moderation_${action}`,
        target: `${report.targetType}:${report.targetId}`,
        reason: input.reason.trim(),
        timestamp: now.toISOString(),
      },
      async () => {
        if (action === "hide")
          await this.wishes.setPublicWishHidden(report.targetId, true);
        report.status = action === "dismiss" ? "dismissed" : "resolved";
        report.resolvedAt = now.toISOString();
      },
    );
    return {
      item: {
        report: { ...report },
        content,
        hidden: !this.wishes.getPublicWish(content.id),
      },
      audit,
    };
  }

  private findPublicWish(wishId: string) {
    const wish = this.wishes.getPublicWish(wishId);
    if (!wish) {
      throw new ApiRouteError(
        404,
        "PUBLIC_CONTENT_NOT_FOUND",
        "Public wish not found",
      );
    }
    return wish;
  }
}
