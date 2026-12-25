import { randomUUID } from "node:crypto";
import type {
  PlayerId,
  PublicWish,
  Wish,
  WishVisibility,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { Pool } from "pg";

const WISH_LIMIT = 280;
const MAX_WISHES_PER_HOUR = 5;
const MIN_SUBMISSION_INTERVAL_MS = 3000;
const VISIBILITIES: readonly WishVisibility[] = [
  "private",
  "public",
  "anonymous_public",
];

interface StoredWish extends Wish {
  ownerPlayerId: PlayerId;
}

export class WishesService {
  private readonly wishes: StoredWish[] = [];
  private readonly hiddenPublicWishIds = new Set<string>();

  constructor(
    private readonly pool?: Pool,
    private readonly rateLimitWindowMs = 60 * 60 * 1000,
    private readonly maxWishesPerWindow = MAX_WISHES_PER_HOUR,
    private readonly minimumIntervalMs = MIN_SUBMISSION_INTERVAL_MS,
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const result = await this.pool.query<{
      id: string;
      player_id: string;
      content: string;
      visibility: WishVisibility;
      hidden_from_public: boolean;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT id, player_id, content, visibility, hidden_from_public,
              created_at, updated_at
       FROM wishes`,
    );
    this.wishes.splice(
      0,
      this.wishes.length,
      ...result.rows.map((row) => ({
        id: row.id,
        ownerPlayerId: row.player_id,
        content: row.content,
        visibility: row.visibility,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      })),
    );
    this.hiddenPublicWishIds.clear();
    for (const row of result.rows) {
      if (row.hidden_from_public) this.hiddenPublicWishIds.add(row.id);
    }
  }

  /** Every public wish, hidden ones too, for moderators. */
  listAllPublicForStaff(): (PublicWish & {
    playerId: PlayerId;
    hidden: boolean;
  })[] {
    return this.wishes
      .filter(
        (wish) =>
          wish.visibility === "public" ||
          wish.visibility === "anonymous_public",
      )
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((wish) => ({
        id: wish.id,
        content: wish.content,
        createdAt: wish.createdAt,
        visibility: wish.visibility,
        playerId: wish.ownerPlayerId,
        hidden: this.hiddenPublicWishIds.has(wish.id),
      })) as never;
  }

  listPublicWishes(): PublicWish[] {
    return this.wishes
      .filter(
        (wish) =>
          wish.visibility === "public" ||
          wish.visibility === "anonymous_public",
      )
      .filter((wish) => !this.hiddenPublicWishIds.has(wish.id))
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((wish) =>
        wish.visibility === "public"
          ? {
              id: wish.id,
              content: wish.content,
              visibility: "public",
              author: wish.ownerPlayerId,
              createdAt: wish.createdAt,
            }
          : {
              id: wish.id,
              content: wish.content,
              visibility: "anonymous_public",
              createdAt: wish.createdAt,
            },
      );
  }

  getPublicWish(wishId: string, includeHidden = false): PublicWish | undefined {
    const wish = this.wishes.find(
      (candidate) =>
        candidate.id === wishId &&
        (candidate.visibility === "public" ||
          candidate.visibility === "anonymous_public") &&
        (includeHidden || !this.hiddenPublicWishIds.has(candidate.id)),
    );
    if (!wish) return undefined;
    return wish.visibility === "public"
      ? {
          id: wish.id,
          content: wish.content,
          visibility: "public",
          author: wish.ownerPlayerId,
          createdAt: wish.createdAt,
        }
      : {
          id: wish.id,
          content: wish.content,
          visibility: "anonymous_public",
          createdAt: wish.createdAt,
        };
  }

  async setPublicWishHidden(wishId: string, hidden: boolean): Promise<void> {
    const wish = this.getPublicWish(wishId, true);
    if (!wish) {
      throw new ApiRouteError(
        404,
        "PUBLIC_CONTENT_NOT_FOUND",
        "Public wish not found",
      );
    }
    if (this.pool) {
      const result = await this.pool.query(
        `UPDATE wishes SET hidden_from_public = $2
         WHERE id = $1 AND visibility IN ('public', 'anonymous_public')`,
        [wishId, hidden],
      );
      if (result.rowCount === 0) {
        throw new ApiRouteError(
          404,
          "PUBLIC_CONTENT_NOT_FOUND",
          "Public wish not found",
        );
      }
    }
    if (hidden) this.hiddenPublicWishIds.add(wishId);
    else this.hiddenPublicWishIds.delete(wishId);
  }

  listMine(playerId: PlayerId): Wish[] {
    return this.wishes
      .filter((wish) => wish.ownerPlayerId === playerId)
      .slice()
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .map((wish) => ({
        id: wish.id,
        content: wish.content,
        visibility: wish.visibility,
        createdAt: wish.createdAt,
        updatedAt: wish.updatedAt,
      }));
  }

  async submit(
    playerId: PlayerId,
    body: unknown,
    now: Date = new Date(),
  ): Promise<Wish> {
    if (!body || typeof body !== "object" || Array.isArray(body))
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Request body must be an object",
      );
    const request = body as Record<string, unknown>;
    if (
      Object.keys(request).some(
        (key) => !["content", "visibility"].includes(key),
      )
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    if (
      typeof request.content !== "string" ||
      request.content.trim().length < 3 ||
      request.content.trim().length > WISH_LIMIT
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        `content must be 3-${WISH_LIMIT} characters`,
      );
    if (
      typeof request.visibility !== "string" ||
      !VISIBILITIES.includes(request.visibility as WishVisibility)
    )
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Choose private, public, or anonymous_public visibility",
      );

    const recent = this.wishes
      .filter(
        (wish) =>
          wish.ownerPlayerId === playerId &&
          now.getTime() - Date.parse(wish.createdAt) < this.rateLimitWindowMs,
      )
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
    if (recent.length >= this.maxWishesPerWindow)
      throw new ApiRouteError(
        429,
        "WISH_RATE_LIMITED",
        "You have reached the wish limit. Please try again later",
      );
    if (
      recent[0] &&
      now.getTime() - Date.parse(recent[0].createdAt) < this.minimumIntervalMs
    )
      throw new ApiRouteError(
        429,
        "WISH_RATE_LIMITED",
        "Please wait before submitting another wish",
      );
    const content = request.content.trim();
    if (
      recent.some(
        (wish) => wish.content.toLowerCase() === content.toLowerCase(),
      )
    )
      throw new ApiRouteError(
        409,
        "DUPLICATE_WISH",
        "You have already submitted this wish",
      );

    const timestamp = now.toISOString();
    const wish: StoredWish = {
      id: `wish_${randomUUID()}`,
      ownerPlayerId: playerId,
      content,
      visibility: request.visibility as WishVisibility,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO wishes
           (id, player_id, content, visibility, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          wish.id,
          wish.ownerPlayerId,
          wish.content,
          wish.visibility,
          wish.createdAt,
          wish.updatedAt,
        ],
      );
    }
    this.wishes.push(wish);
    return {
      id: wish.id,
      content: wish.content,
      visibility: wish.visibility,
      createdAt: wish.createdAt,
      updatedAt: wish.updatedAt,
    };
  }
}
