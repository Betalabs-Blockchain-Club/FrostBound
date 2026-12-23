/** Game operations an administrator may change. No balances or levels here. */
import { QUEST_LOCALITIES, type QuestLocality } from "./quests.js";

export const STAGE_NAMES = [
  "Dormant",
  "Awakening",
  "Festive",
  "Grand Celebration",
] as const;

export const EVENT_FEATURES = [
  "postOffice",
  "secretSanta",
  "kitchen",
  "cottageVisiting",
] as const;
export type EventFeature = (typeof EVENT_FEATURES)[number];

export const MAX_QUEST_REWARD = 100;
export const MAX_ITEM_PRICE = 1000;

export interface QuestEdit {
  enabled?: boolean;
  title?: string;
  objective?: string;
  difficulty?: "easy" | "medium" | "hard";
  reward?: number;
  /** For a new quest: the place, and the quest whose puzzle it reuses. */
  locality?: QuestLocality;
  templateId?: string;
}

export interface StoryEdit {
  enabled?: boolean;
  chapter?: string;
  title?: string;
  description?: string;
  /** Activities that make up the objectives; needed for a new mission. */
  requiredActivityIds?: string[];
  availableFrom?: string | null;
  availableUntil?: string | null;
}

export interface Schedule {
  enabled: boolean;
  from?: string | null;
  until?: string | null;
}

export interface Announcement extends Schedule {
  title: string;
  body: string;
}

export interface GameSettings {
  stage: { stage: 1 | 2 | 3 | 4; by: string; at: string } | null;
  quests: Record<string, QuestEdit>;
  rotation: Record<string, { enabled: boolean; count: number }>;
  story: Record<string, StoryEdit>;
  activities: Record<string, { enabled: boolean }>;
  events: Record<string, Schedule>;
  announcements: Record<string, Announcement>;
  items: Record<string, { price?: number; enabled?: boolean }>;
}

export type GameSection = keyof GameSettings;

export const emptyGameSettings = (): GameSettings => ({
  stage: null,
  quests: {},
  rotation: {},
  story: {},
  activities: {},
  events: {},
  announcements: {},
  items: {},
});

export interface GameAuditRecord {
  id: string;
  actorId: string;
  section: GameSection;
  target: string;
  previous: unknown;
  next: unknown;
  reason: string;
  at: string;
}

export const isLive = (s: Schedule, now: Date): boolean =>
  s.enabled &&
  (!s.from || now >= new Date(s.from)) &&
  (!s.until || now < new Date(s.until));

const text = (v: unknown, max: number) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max;
const date = (v: unknown) =>
  v === undefined ||
  v === null ||
  (typeof v === "string" && !Number.isNaN(Date.parse(v)));
const flag = (v: unknown) => v === undefined || typeof v === "boolean";
const whole = (v: unknown, min: number, max: number) =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
const only = (v: object, keys: string[]) =>
  Object.keys(v).every((k) => keys.includes(k));

/** The reason a change is not acceptable, or null. */
export function checkGameChange(
  section: GameSection,
  value: unknown,
): string | null {
  if (value === null) return null; // removes the override
  if (typeof value !== "object") return "value must be an object";
  const v = value as Record<string, unknown>;
  const fields: Record<GameSection, string[]> = {
    stage: ["stage"],
    quests: [
      "enabled",
      "title",
      "objective",
      "difficulty",
      "reward",
      "locality",
      "templateId",
    ],
    rotation: ["enabled", "count"],
    story: [
      "enabled",
      "chapter",
      "title",
      "description",
      "requiredActivityIds",
      "availableFrom",
      "availableUntil",
    ],
    activities: ["enabled"],
    events: ["enabled", "from", "until"],
    announcements: ["enabled", "from", "until", "title", "body"],
    items: ["price", "enabled"],
  };
  if (!fields[section]) return "unknown section";
  if (!only(v, fields[section])) return "unexpected field";
  if (!flag(v.enabled)) return "enabled must be true or false";
  if (![v.from, v.until, v.availableFrom, v.availableUntil].every(date))
    return "dates must be valid";
  const optionalText = (k: string, max: number) =>
    v[k] === undefined || text(v[k], max);
  if (section === "stage" && !whole(v.stage, 1, 4)) return "stage must be 1-4";
  if (section === "quests") {
    if (!optionalText("title", 80) || !optionalText("objective", 200))
      return "title or objective is empty or too long";
    if (
      v.difficulty !== undefined &&
      !["easy", "medium", "hard"].includes(v.difficulty as string)
    )
      return "difficulty must be easy, medium or hard";
    if (v.reward !== undefined && !whole(v.reward, 1, MAX_QUEST_REWARD))
      return `reward must be 1-${MAX_QUEST_REWARD} Snowflakes`;
    if (
      v.locality !== undefined &&
      !(QUEST_LOCALITIES as readonly string[]).includes(v.locality as string)
    )
      return "unknown locality";
  }
  if (section === "rotation" && !whole(v.count, 0, 3))
    return "count must be 0-3";
  if (section === "story") {
    if (
      !optionalText("chapter", 60) ||
      !optionalText("title", 80) ||
      !optionalText("description", 300)
    )
      return "text is empty or too long";
    if (
      v.requiredActivityIds !== undefined &&
      !(
        Array.isArray(v.requiredActivityIds) &&
        v.requiredActivityIds.length > 0 &&
        v.requiredActivityIds.every((id) => text(id, 80))
      )
    )
      return "objectives must list activities";
  }
  if (section === "announcements" && !(text(v.title, 80) && text(v.body, 500)))
    return "an announcement needs a title and a body";
  if (section === "items") {
    if (v.price !== undefined && !whole(v.price, 1, MAX_ITEM_PRICE))
      return `price must be 1-${MAX_ITEM_PRICE} Snowflakes`;
  }
  return null;
}
