import type { QuestHistory, QuestLocality } from "@frostbound/contracts";
import type { Pool } from "pg";

export interface QuestRepository {
  /** The recent past in one locality. */
  history(playerId: string, locality: QuestLocality): Promise<QuestHistory>;
  assigned(
    playerId: string,
    locality: QuestLocality,
    date: string,
  ): Promise<string[] | null>;
  /** Keeps the first assignment made for the day, and returns it. */
  assign(
    playerId: string,
    locality: QuestLocality,
    date: string,
    questIds: string[],
  ): Promise<string[]>;
  /** False when this quest was already completed on this day. */
  complete(row: {
    playerId: string;
    questId: string;
    locality: QuestLocality;
    date: string;
  }): Promise<boolean>;
}

export class MemoryQuestRepository implements QuestRepository {
  private readonly assignments = new Map<string, string[]>();
  private readonly completions = new Map<
    string,
    { date: string; questId: string }[]
  >();

  async history(playerId: string, locality: QuestLocality) {
    const prefix = `${playerId}|${locality}|`;
    return {
      assigned: [...this.assignments]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, questIds]) => ({
          date: key.slice(prefix.length),
          questIds,
        })),
      completed: this.completions.get(`${playerId}|${locality}`) ?? [],
    };
  }

  async assigned(playerId: string, locality: QuestLocality, date: string) {
    return this.assignments.get(`${playerId}|${locality}|${date}`) ?? null;
  }

  async assign(
    playerId: string,
    locality: QuestLocality,
    date: string,
    questIds: string[],
  ) {
    const key = `${playerId}|${locality}|${date}`;
    if (!this.assignments.has(key)) this.assignments.set(key, questIds);
    return this.assignments.get(key)!;
  }

  async complete(row: Parameters<QuestRepository["complete"]>[0]) {
    const key = `${row.playerId}|${row.locality}`;
    const list = this.completions.get(key) ?? [];
    if (list.some((c) => c.date === row.date && c.questId === row.questId))
      return false;
    this.completions.set(key, [
      ...list,
      { date: row.date, questId: row.questId },
    ]);
    return true;
  }
}

export class PostgresQuestRepository implements QuestRepository {
  constructor(private readonly pool: Pool) {}

  async history(playerId: string, locality: QuestLocality) {
    const [assigned, completed] = await Promise.all([
      this.pool.query<{ date: string; quest_ids: string[] }>(
        `SELECT bucket_date::text AS date, quest_ids
         FROM daily_quest_assignments
         WHERE player_id = $1 AND locality = $2
         ORDER BY bucket_date DESC LIMIT 30`,
        [playerId, locality],
      ),
      this.pool.query<{ date: string; quest_id: string }>(
        `SELECT bucket_date::text AS date, quest_id
         FROM daily_quest_completions
         WHERE player_id = $1 AND locality = $2`,
        [playerId, locality],
      ),
    ]);
    return {
      assigned: assigned.rows.map((r) => ({
        date: r.date,
        questIds: r.quest_ids,
      })),
      completed: completed.rows.map((r) => ({
        date: r.date,
        questId: r.quest_id,
      })),
    };
  }

  async assigned(playerId: string, locality: QuestLocality, date: string) {
    const { rows } = await this.pool.query<{ quest_ids: string[] }>(
      `SELECT quest_ids FROM daily_quest_assignments
       WHERE player_id = $1 AND locality = $2 AND bucket_date = $3`,
      [playerId, locality, date],
    );
    return rows[0]?.quest_ids ?? null;
  }

  async assign(
    playerId: string,
    locality: QuestLocality,
    date: string,
    questIds: string[],
  ) {
    await this.pool.query(
      `INSERT INTO daily_quest_assignments
         (player_id, locality, bucket_date, quest_ids)
       VALUES ($1, $2, $3, $4::jsonb) ON CONFLICT DO NOTHING`,
      [playerId, locality, date, JSON.stringify(questIds)],
    );
    return (await this.assigned(playerId, locality, date)) ?? questIds;
  }

  async complete(row: Parameters<QuestRepository["complete"]>[0]) {
    const { rows } = await this.pool.query(
      `INSERT INTO daily_quest_completions
         (player_id, quest_id, locality, bucket_date)
       VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING RETURNING quest_id`,
      [row.playerId, row.questId, row.locality, row.date],
    );
    return rows.length > 0;
  }
}
