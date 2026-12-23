import {
  DEFAULT_APPEARANCE,
  validateAppearance,
  validateOutfits,
  type SavedOutfit,
  type AvatarAppearance,
  type PlayerId,
} from "@frostbound/contracts";
import type { Pool } from "pg";
import { ApiRouteError } from "../../http/router.js";
import type { InventoryGrantSink } from "../inventory/grants.js";

export class AvatarService {
  private readonly memory = new Map<PlayerId, AvatarAppearance>();

  private readonly outfits = new Map<PlayerId, SavedOutfit[]>();

  constructor(
    private readonly grants: InventoryGrantSink,
    private readonly pool?: Pool | undefined,
  ) {}

  async get(playerId: PlayerId): Promise<AvatarAppearance> {
    const stored = this.pool
      ? (
          await this.pool.query<{ appearance: unknown }>(
            "SELECT appearance FROM player_appearance WHERE player_id = $1",
            [playerId],
          )
        ).rows[0]?.appearance
      : this.memory.get(playerId);
    const check = validateAppearance(stored);
    return structuredClone(check.valid ? check.data : DEFAULT_APPEARANCE);
  }

  async save(playerId: PlayerId, input: unknown): Promise<AvatarAppearance> {
    const owned = new Set(
      this.grants.getOwnedItems(playerId).map((grant) => grant.itemId),
    );
    const check = validateAppearance(input, (id) => owned.has(id));
    if (!check.valid)
      throw new ApiRouteError(400, "VALIDATION_ERROR", check.error);
    if (this.pool)
      await this.pool.query(
        `INSERT INTO player_appearance (player_id, appearance, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (player_id) DO UPDATE
         SET appearance = EXCLUDED.appearance, updated_at = now()`,
        [playerId, JSON.stringify(check.data)],
      );
    else this.memory.set(playerId, structuredClone(check.data));
    return check.data;
  }

  async getOutfits(playerId: PlayerId): Promise<SavedOutfit[]> {
    const stored = this.pool
      ? (
          await this.pool.query<{ outfits: unknown }>(
            "SELECT outfits FROM player_outfits WHERE player_id = $1",
            [playerId],
          )
        ).rows[0]?.outfits
      : this.outfits.get(playerId);
    const check = validateOutfits(stored);
    return structuredClone(check.valid ? check.data : []);
  }

  async saveOutfits(
    playerId: PlayerId,
    input: unknown,
  ): Promise<SavedOutfit[]> {
    const owned = new Set(
      this.grants.getOwnedItems(playerId).map((grant) => grant.itemId),
    );
    const check = validateOutfits(
      (input as { outfits?: unknown } | null)?.outfits,
      (id) => owned.has(id),
    );
    if (!check.valid)
      throw new ApiRouteError(400, "VALIDATION_ERROR", check.error);
    if (this.pool)
      await this.pool.query(
        `INSERT INTO player_outfits (player_id, outfits, updated_at)
         VALUES ($1, $2::jsonb, now())
         ON CONFLICT (player_id) DO UPDATE
         SET outfits = EXCLUDED.outfits, updated_at = now()`,
        [playerId, JSON.stringify(check.data)],
      );
    else this.outfits.set(playerId, structuredClone(check.data));
    return check.data;
  }
}
