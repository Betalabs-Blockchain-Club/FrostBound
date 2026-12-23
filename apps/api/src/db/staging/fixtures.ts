/**
 * Staging data. Two separate parts, never mixed:
 *
 *  1. BASELINE: rows the application needs before any player exists. The
 *     catalogue, quests, items, decorations and achievements are defined in
 *     code, not in tables, so the only baseline row is the one-row community
 *     tree. Migration 0001 already inserts it; this repeats it harmlessly so
 *     a database restored without it is repaired.
 *  2. SYNTHETIC: clearly fictional players and a Secret Santa registration.
 *
 * Everything is deterministic (fixed ids and timestamps) and idempotent
 * (ON CONFLICT DO NOTHING), so running a seed twice changes nothing.
 */
import {
  SYNTHETIC_EMAIL_DOMAIN,
  SYNTHETIC_PLAYER_PREFIX,
  type Queryable,
} from "./guard.js";

export const SEED_EPOCH = "2026-12-01T00:00:00Z";
export const SANTA_EVENT_ID = "santa_stg_event";
export const MAX_SYNTHETIC_PLAYERS = 2000;

export function syntheticPlayerId(index: number): string {
  return `${SYNTHETIC_PLAYER_PREFIX}${String(index).padStart(4, "0")}`;
}

export async function seedBaseline(db: Queryable): Promise<void> {
  await db.query(
    "INSERT INTO tree_state (singleton) VALUES (true) ON CONFLICT (singleton) DO NOTHING",
  );
}

export interface SyntheticOptions {
  players: number;
  /** How many of them register for Secret Santa (pairing is left to the app). */
  santaRegistrations: number;
}

export async function seedSynthetic(
  db: Queryable,
  options: SyntheticOptions,
): Promise<{ players: number; registrations: number }> {
  const { players, santaRegistrations } = options;
  if (
    !Number.isInteger(players) ||
    players < 0 ||
    players > MAX_SYNTHETIC_PLAYERS
  )
    throw new Error(`players must be 0..${MAX_SYNTHETIC_PLAYERS}`);
  if (
    !Number.isInteger(santaRegistrations) ||
    santaRegistrations < 0 ||
    santaRegistrations > players
  )
    throw new Error("santaRegistrations must be 0..players");

  // One statement per table, so a seed of 2000 players is three round trips.
  await db.query(
    `INSERT INTO players (id, auth_uid, college_email, display_name, avatar_id,
                          eligibility_status, account_status,
                          onboarding_completed_at, created_at, updated_at)
     SELECT $1 || lpad(n::text, 4, '0'), $1 || lpad(n::text, 4, '0'),
            $1 || lpad(n::text, 4, '0') || '@' || $2,
            'Staging Synthetic ' || lpad(n::text, 4, '0'), 'avatar_01',
            'eligible', 'active', $3::timestamptz, $3::timestamptz, $3::timestamptz
       FROM generate_series(1, $4::int) AS n
     ON CONFLICT DO NOTHING`,
    [SYNTHETIC_PLAYER_PREFIX, SYNTHETIC_EMAIL_DOMAIN, SEED_EPOCH, players],
  );
  let registrations = 0;
  if (santaRegistrations > 0) {
    await db.query(
      `INSERT INTO secret_santa_events
         (id, status, created_at, registration_changed_at)
       VALUES ($1, 'open', $2::timestamptz, $2::timestamptz)
       ON CONFLICT (id) DO NOTHING`,
      [SANTA_EVENT_ID, SEED_EPOCH],
    );
    await db.query(
      `INSERT INTO secret_santa_participants (event_id, player_id, joined_at)
       SELECT $1, $2 || lpad(n::text, 4, '0'), $3::timestamptz
         FROM generate_series(1, $4::int) AS n
       ON CONFLICT DO NOTHING`,
      [SANTA_EVENT_ID, SYNTHETIC_PLAYER_PREFIX, SEED_EPOCH, santaRegistrations],
    );
    registrations = santaRegistrations;
  }
  return { players, registrations };
}
