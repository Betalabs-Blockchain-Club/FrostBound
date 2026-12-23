/**
 * One-off, operator-run Snowflake grants. Every grant goes through
 * ResourceLedgerService.credit(), so the balance row, the ledger entry and the
 * idempotency record change together in one transaction. A grant is not a
 * purchase: it creates no receipt and does not count towards player levels,
 * which come from Snowflakes spent on purchases.
 */
import type { Pool } from "pg";
import { ResourceLedgerService } from "./ledger.js";

export const GRANT_AMOUNT = 1000;
export const GRANT_REASON = "Manual test grant";

export interface GrantTarget {
  /** Only for display. */
  label: string;
  /** Matched against the verified college_email of an existing player. */
  email: string;
  /** Distinct per account: one grant per key, however often this runs. */
  idempotencyKey: string;
}

export interface GrantPlan {
  label: string;
  email: string;
  playerId: string | null;
  /** Why this account cannot be granted to, or null. */
  problem: string | null;
  currentBalance: number | null;
  /** What the balance will be once applied (unchanged if already granted). */
  proposedBalance: number | null;
  alreadyGranted: boolean;
}

export class GrantRefused extends Error {
  constructor(readonly plans: readonly GrantPlan[]) {
    super(
      `Nothing was granted: ${plans
        .filter((p) => p.problem)
        .map((p) => `${p.label}: ${p.problem}`)
        .join("; ")}`,
    );
    this.name = "GrantRefused";
  }
}

async function plan(pool: Pool, target: GrantTarget): Promise<GrantPlan> {
  const base = {
    label: target.label,
    email: target.email,
    playerId: null,
    currentBalance: null,
    proposedBalance: null,
    alreadyGranted: false,
  } as const;
  const found = await pool.query<{
    id: string;
    eligibility_status: string;
    account_status: string;
  }>(
    `SELECT id, eligibility_status, account_status FROM players
     WHERE lower(trim(college_email)) = lower(trim($1))`,
    [target.email],
  );
  if (found.rowCount === 0)
    return {
      ...base,
      problem: "no player has that verified email yet (sign in once first)",
    };
  if (found.rowCount! > 1)
    return { ...base, problem: "more than one player has that email" };
  const player = found.rows[0]!;
  if (
    player.eligibility_status !== "eligible" ||
    player.account_status !== "active"
  )
    return {
      ...base,
      playerId: player.id,
      problem: "the player is not eligible and active",
    };
  const [balance, done] = await Promise.all([
    pool.query<{ quantity: string }>(
      `SELECT quantity FROM player_balances
       WHERE player_id = $1 AND resource = 'snowflakes'`,
      [player.id],
    ),
    pool.query(
      `SELECT 1 FROM resource_operations
       WHERE player_id = $1 AND operation = 'credit' AND idempotency_key = $2`,
      [player.id, target.idempotencyKey],
    ),
  ]);
  const current = Number(balance.rows[0]?.quantity ?? 0);
  const alreadyGranted = (done.rowCount ?? 0) > 0;
  return {
    ...base,
    playerId: player.id,
    problem: null,
    currentBalance: current,
    proposedBalance: alreadyGranted ? current : current + GRANT_AMOUNT,
    alreadyGranted,
  };
}

/** Read-only: what applying would do. */
export function planGrants(
  pool: Pool,
  targets: readonly GrantTarget[],
): Promise<GrantPlan[]> {
  return Promise.all(targets.map((target) => plan(pool, target)));
}

/**
 * Grants GRANT_AMOUNT to each target that has not had it. If any account has a
 * problem, nothing at all is granted.
 */
export async function applyGrants(
  pool: Pool,
  targets: readonly GrantTarget[],
  now: () => Date = () => new Date(),
): Promise<{ before: GrantPlan[]; after: GrantPlan[] }> {
  const before = await planGrants(pool, targets);
  if (before.some((p) => p.problem)) throw new GrantRefused(before);
  const ledger = new ResourceLedgerService(pool);
  await ledger.initialize();
  for (const [index, target] of targets.entries()) {
    const planned = before[index]!;
    if (planned.alreadyGranted) continue;
    await ledger.credit({
      playerId: planned.playerId!,
      grants: [{ resource: "snowflakes", quantity: GRANT_AMOUNT }],
      sourceType: "admin_adjustment",
      sourceId: target.idempotencyKey,
      reason: GRANT_REASON,
      idempotencyKey: target.idempotencyKey,
      timestamp: now().toISOString(),
    });
  }
  return { before, after: await planGrants(pool, targets) };
}
