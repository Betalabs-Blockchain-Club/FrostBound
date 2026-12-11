import type { KitchenSnapshot, PlayerId } from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { ResourceLedgerService } from "../activities/ledger.js";

const RECIPE_ID = "winter_supper";
const CONTRIBUTION_GOAL = 25;

interface KitchenContribution {
  playerId: PlayerId;
  idempotencyKey: string;
  createdAt: string;
}

export class KitchenService {
  private readonly contributions: KitchenContribution[] = [];
  private readonly contributionByKey = new Map<string, KitchenContribution>();
  private updatedAt: string | null = null;

  constructor(private readonly ledger: ResourceLedgerService) {}

  getSnapshot(playerId: PlayerId): KitchenSnapshot {
    return {
      recipes: [
        {
          recipeId: RECIPE_ID,
          title: "Winter supper",
          resource: "ingredients",
          contributionCost: 1,
          contributed: this.contributions.length,
          goal: CONTRIBUTION_GOAL,
          personalContributions: this.contributions.filter(
            (entry) => entry.playerId === playerId,
          ).length,
        },
      ],
      ingredientBalance: this.ledger.getBalanceOf(playerId, "ingredients"),
      updatedAt: this.updatedAt,
    };
  }

  async contribute(
    playerId: PlayerId,
    body: unknown,
    now: Date = new Date(),
  ): Promise<KitchenSnapshot> {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Request body must be an object",
      );
    }
    const input = body as Record<string, unknown>;
    if (
      Object.keys(input).some(
        (key) => !["recipeId", "idempotencyKey"].includes(key),
      )
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "Unknown field in request",
      );
    }
    if (input.recipeId !== RECIPE_ID) {
      throw new ApiRouteError(400, "INVALID_RECIPE", "Unknown kitchen recipe");
    }
    if (
      typeof input.idempotencyKey !== "string" ||
      !/^[A-Za-z0-9_-]{8,100}$/.test(input.idempotencyKey)
    ) {
      throw new ApiRouteError(
        400,
        "VALIDATION_ERROR",
        "idempotencyKey must be 8-100 safe characters",
      );
    }
    const idempotencyKey = input.idempotencyKey;

    return this.ledger.withPlayerLock(playerId, async () => {
      const key = `${playerId}:${idempotencyKey}`;
      if (this.contributionByKey.has(key)) {
        return this.getSnapshot(playerId);
      }
      if (this.contributions.length >= CONTRIBUTION_GOAL) {
        throw new ApiRouteError(
          409,
          "KITCHEN_RECIPE_COMPLETE",
          "The community has completed this recipe",
        );
      }
      const contribution: KitchenContribution = {
        playerId,
        idempotencyKey,
        createdAt: now.toISOString(),
      };
      await this.ledger.debit({
        playerId,
        grants: [{ resource: "ingredients", quantity: 1 }],
        sourceType: "community_kitchen",
        sourceId: RECIPE_ID,
        reason: "Contributed one free ingredient to the shared Kitchen",
        idempotencyKey: `kitchen:${idempotencyKey}`,
        timestamp: contribution.createdAt,
      });
      this.contributions.push(contribution);
      this.contributionByKey.set(key, contribution);
      this.updatedAt = contribution.createdAt;
      return this.getSnapshot(playerId);
    });
  }
}
