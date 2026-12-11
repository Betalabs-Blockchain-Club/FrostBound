import { randomUUID } from "node:crypto";
import type {
  DiaryEntry,
  DiaryEntryInput,
  DiaryEntryStatus,
  PlayerId,
} from "@frostbound/contracts";
import { ApiRouteError } from "../../http/router.js";
import type { Pool } from "pg";

const TITLE_LIMIT = 80;
const CONTENT_LIMIT = 5000;
const ENTRY_STATUSES: readonly DiaryEntryStatus[] = ["draft", "saved"];

function invalid(message: string): ApiRouteError {
  return new ApiRouteError(400, "VALIDATION_ERROR", message);
}

function parseEntryInput(value: unknown): DiaryEntryInput {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw invalid("Request body must be an object");
  const body = value as Record<string, unknown>;
  const unknown = Object.keys(body).find(
    (key) => !["title", "content", "status"].includes(key),
  );
  if (unknown) throw invalid("Unknown field in request");
  if (
    typeof body.title !== "string" ||
    !body.title.trim() ||
    body.title.trim().length > TITLE_LIMIT
  )
    throw invalid(`title must be 1-${TITLE_LIMIT} characters`);
  if (
    typeof body.content !== "string" ||
    !body.content.trim() ||
    body.content.length > CONTENT_LIMIT
  )
    throw invalid(`content must be 1-${CONTENT_LIMIT} characters`);
  if (
    typeof body.status !== "string" ||
    !ENTRY_STATUSES.includes(body.status as DiaryEntryStatus)
  )
    throw invalid("status must be draft or saved");
  return {
    title: body.title.trim(),
    content: body.content.trim(),
    status: body.status as DiaryEntryStatus,
  };
}

export class DiaryService {
  private readonly entriesByPlayer = new Map<PlayerId, DiaryEntry[]>();

  constructor(private readonly pool?: Pool) {}

  async initialize(): Promise<void> {
    if (!this.pool) return;
    const result = await this.pool.query<{
      id: string;
      player_id: string;
      title: string;
      content: string;
      status: DiaryEntryStatus;
      created_at: Date;
      updated_at: Date;
    }>(
      `SELECT id, player_id, title, content, status, created_at, updated_at
       FROM diary_entries`,
    );
    this.entriesByPlayer.clear();
    for (const row of result.rows) {
      const entries = this.entriesByPlayer.get(row.player_id) ?? [];
      entries.push({
        id: row.id,
        title: row.title,
        content: row.content,
        status: row.status,
        createdAt: row.created_at.toISOString(),
        updatedAt: row.updated_at.toISOString(),
      });
      this.entriesByPlayer.set(row.player_id, entries);
    }
  }

  listEntries(playerId: PlayerId): DiaryEntry[] {
    return this.getEntries(playerId)
      .slice()
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .map((entry) => ({ ...entry }));
  }

  async createEntry(
    playerId: PlayerId,
    body: unknown,
    now: Date = new Date(),
  ): Promise<DiaryEntry> {
    const input = parseEntryInput(body);
    const timestamp = now.toISOString();
    const entry: DiaryEntry = {
      id: `diary_${randomUUID()}`,
      ...input,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    if (this.pool) {
      await this.pool.query(
        `INSERT INTO diary_entries
           (id, player_id, title, content, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          entry.id,
          playerId,
          entry.title,
          entry.content,
          entry.status,
          entry.createdAt,
          entry.updatedAt,
        ],
      );
    }
    this.getEntries(playerId).push(entry);
    return { ...entry };
  }

  async updateEntry(
    playerId: PlayerId,
    entryId: string,
    body: unknown,
    now: Date = new Date(),
  ): Promise<DiaryEntry> {
    const entry = this.getEntries(playerId).find(
      (candidate) => candidate.id === entryId,
    );
    if (!entry)
      throw new ApiRouteError(404, "NOT_FOUND", "Diary entry not found");
    const input = parseEntryInput(body);
    const updatedAt = now.toISOString();
    if (this.pool) {
      const result = await this.pool.query(
        `UPDATE diary_entries SET title = $3, content = $4, status = $5,
           updated_at = $6
         WHERE player_id = $1 AND id = $2`,
        [
          playerId,
          entryId,
          input.title,
          input.content,
          input.status,
          updatedAt,
        ],
      );
      if (result.rowCount === 0)
        throw new ApiRouteError(404, "NOT_FOUND", "Diary entry not found");
    }
    Object.assign(entry, input, { updatedAt });
    return { ...entry };
  }

  async deleteEntry(playerId: PlayerId, entryId: string): Promise<void> {
    const entries = this.getEntries(playerId);
    const index = entries.findIndex((entry) => entry.id === entryId);
    if (index < 0)
      throw new ApiRouteError(404, "NOT_FOUND", "Diary entry not found");
    if (this.pool) {
      const result = await this.pool.query(
        "DELETE FROM diary_entries WHERE player_id = $1 AND id = $2",
        [playerId, entryId],
      );
      if (result.rowCount === 0)
        throw new ApiRouteError(404, "NOT_FOUND", "Diary entry not found");
    }
    entries.splice(index, 1);
  }

  private getEntries(playerId: PlayerId): DiaryEntry[] {
    let entries = this.entriesByPlayer.get(playerId);
    if (!entries) {
      entries = [];
      this.entriesByPlayer.set(playerId, entries);
    }
    return entries;
  }
}
