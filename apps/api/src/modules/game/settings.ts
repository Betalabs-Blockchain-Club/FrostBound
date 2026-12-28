/**
 * The one place administrator changes live. Services read it on every request;
 * each change is stored with its audit record before anyone sees it.
 */
import { randomUUID } from "node:crypto";
import type { Pool } from "pg";
import {
  DAILY_QUEST_COUNT,
  emptyGameSettings,
  QUEST_BANK,
  type GameAuditRecord,
  type GameSection,
  type GameSettings,
  type MarketCatalogueItem,
  type Quest,
} from "@frostbound/contracts";

export class GameSettingsService {
  private settings: GameSettings = emptyGameSettings();
  private readonly audit: GameAuditRecord[] = [];
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly pool?: Pool,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const [sections, audit] = await Promise.all([
      this.pool.query<{ section: GameSection; value: unknown }>(
        "SELECT section, value FROM game_settings",
      ),
      this.pool.query<{ record: GameAuditRecord }>(
        "SELECT record FROM game_audit ORDER BY created_at DESC LIMIT 200",
      ),
    ]);
    const next = emptyGameSettings() as unknown as Record<string, unknown>;
    for (const row of sections.rows) next[row.section] = row.value;
    this.settings = next as unknown as GameSettings;
    this.audit.splice(
      0,
      this.audit.length,
      ...audit.rows.map((row) => row.record).reverse(),
    );
  }

  get(): GameSettings {
    return this.settings;
  }

  history(): GameAuditRecord[] {
    return [...this.audit].reverse();
  }

  /** Sets one entry, or removes it when `value` is null. */
  change(
    actorId: string,
    section: GameSection,
    target: string,
    value: unknown,
    reason: string,
  ): Promise<GameAuditRecord> {
    const run = async () => {
      let previous: unknown;
      let next: unknown;
      if (section === "stage") {
        previous = this.settings.stage;
        next = value && {
          ...(value as object),
          by: actorId,
          at: this.now().toISOString(),
        };
      } else {
        const entries = {
          ...(this.settings[section] as Record<string, object>),
        };
        previous = entries[target] ?? null;
        if (value === null) delete entries[target];
        else entries[target] = { ...entries[target], ...(value as object) };
        next = entries;
      }
      const record: GameAuditRecord = {
        id: `game_${randomUUID()}`,
        actorId,
        section,
        target,
        previous,
        next:
          section === "stage"
            ? next
            : ((next as Record<string, unknown>)[target] ?? null),
        reason,
        at: this.now().toISOString(),
      };
      await this.persist(section, next ?? null, record);
      this.settings = { ...this.settings, [section]: next ?? null };
      this.audit.push(record);
      return record;
    };
    const result = this.tail.then(run, run);
    this.tail = result.catch(() => undefined);
    return result;
  }

  private async persist(
    section: GameSection,
    value: unknown,
    record: GameAuditRecord,
  ): Promise<void> {
    if (!this.pool) return;
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `INSERT INTO game_settings (section, value) VALUES ($1, $2)
         ON CONFLICT (section) DO UPDATE SET value = $2, updated_at = now()`,
        [section, JSON.stringify(value)],
      );
      await client.query(
        "INSERT INTO game_audit (id, record) VALUES ($1, $2)",
        [record.id, JSON.stringify(record)],
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  /** The quest catalogue with edits applied and disabled quests left out. */
  questBank(): Quest[] {
    const edits = this.settings.quests;
    const apply = (quest: Quest, id: string): Quest => {
      const edit = edits[id];
      if (!edit) return quest;
      return {
        ...quest,
        id,
        locality: edit.locality ?? quest.locality,
        title: edit.title ?? quest.title,
        objective: edit.objective ?? quest.objective,
        difficulty: edit.difficulty ?? quest.difficulty,
        reward: edit.reward
          ? {
              ...quest.reward,
              resources: quest.reward.resources.map((r) => ({
                ...r,
                quantity: edit.reward!,
              })),
            }
          : quest.reward,
      };
    };
    const added = Object.entries(edits).flatMap(([id, edit]) => {
      if (!edit.templateId) return [];
      const template = QUEST_BANK.find((q) => q.id === edit.templateId);
      return template ? [apply(template, id)] : [];
    });
    return [...QUEST_BANK.map((q) => apply(q, q.id)), ...added].filter(
      (quest) => edits[quest.id]?.enabled !== false,
    );
  }

  /** How many quests a place offers each day. */
  dailyCount(locality: string): number {
    const rule = this.settings.rotation[locality];
    if (!rule) return DAILY_QUEST_COUNT;
    return rule.enabled ? rule.count : 0;
  }

  item(item: MarketCatalogueItem): MarketCatalogueItem {
    const edit = this.settings.items[item.id];
    if (!edit) return item;
    return {
      ...item,
      ...(edit.price ? { snowflakePrice: edit.price } : {}),
      ...(edit.enabled !== undefined ? { enabled: edit.enabled } : {}),
    };
  }
}
