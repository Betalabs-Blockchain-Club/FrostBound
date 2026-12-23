import { isLive, type GameSettings } from "@frostbound/contracts";
import {
  ACTIVITY_CATALOGUE_SNAPSHOT,
  validateActivityCatalogue,
  type ActivityCatalogueEntry,
  type ActivityCatalogueSnapshot,
  type DailyResetWindow,
  type QuestDefinition,
} from "@frostbound/contracts";

export const DEFAULT_RESET_TIMEZONE = "Asia/Kolkata";

function getZonedDateParts(
  date: Date,
  timeZone: string,
): { year: number; month: number; day: number } {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = Number(parts.find((p) => p.type === "year")?.value);
  const month = Number(parts.find((p) => p.type === "month")?.value);
  const day = Number(parts.find((p) => p.type === "day")?.value);
  if (!year || !month || !day) {
    throw new Error(`Failed to compute zoned date parts for ${timeZone}`);
  }
  return { year, month, day };
}

function getTimeZoneOffsetMs(date: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    timeZoneName: "shortOffset",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const tzPart = formatter
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  if (!tzPart || tzPart === "GMT" || tzPart === "UTC") return 0;
  const match = /^GMT([+-])(\d{1,2})(?::(\d{2}))?$/.exec(tzPart);
  if (!match) {
    throw new Error(`Unsupported timezone offset format: ${tzPart}`);
  }
  const sign = match[1] === "+" ? 1 : -1;
  const hours = Number(match[2]);
  const minutes = Number(match[3] ?? "0");
  return sign * (hours * 60 + minutes) * 60 * 1000;
}

/**
 * Computes the calendar day bucket (`YYYY-MM-DD`) and next UTC reset instant
 * for the configured event timezone (defaults to `Asia/Kolkata`).
 */
export function computeDailyResetWindow(
  now: Date = new Date(),
  timezone: string = DEFAULT_RESET_TIMEZONE,
): DailyResetWindow {
  const { year, month, day } = getZonedDateParts(now, timezone);
  const bucketDate = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

  // Midnight of the next calendar day in the target timezone, converted to UTC.
  const nextDayUtcGuess = new Date(Date.UTC(year, month - 1, day + 1, 0, 0, 0));
  const offsetMs = getTimeZoneOffsetMs(nextDayUtcGuess, timezone);
  const resetsAt = new Date(nextDayUtcGuess.getTime() - offsetMs).toISOString();

  return { timezone, bucketDate, resetsAt };
}

export class ActivityCatalogueRegistry {
  private readonly snapshot: ActivityCatalogueSnapshot;
  private readonly activitiesById: Map<string, ActivityCatalogueEntry>;
  private readonly questsById: Map<string, QuestDefinition>;

  constructor(
    snapshot: ActivityCatalogueSnapshot = ACTIVITY_CATALOGUE_SNAPSHOT,
  ) {
    const validation = validateActivityCatalogue(snapshot);
    if (!validation.valid) {
      throw new Error(
        `Invalid activity catalogue: ${validation.errors.join("; ")}`,
      );
    }
    this.snapshot = snapshot;
    this.activitiesById = new Map(
      snapshot.activities.map((activity) => [activity.id, activity]),
    );
    this.questsById = new Map(
      snapshot.quests.map((quest) => [quest.id, quest]),
    );
  }

  getCatalogue(): ActivityCatalogueSnapshot {
    return this.snapshot;
  }

  getActivity(activityId: string): ActivityCatalogueEntry | undefined {
    const found = this.activitiesById.get(activityId);
    return found && { ...found, enabled: this.activityEnabled(found) };
  }

  /** Administrator storyline and activity changes. */
  overrides: () => Pick<GameSettings, "story" | "activities"> = () => ({
    story: {},
    activities: {},
  });

  /** Every mission as it now reads, new ones included. */
  quests(now = new Date()): QuestDefinition[] {
    const { story } = this.overrides();
    const added = Object.entries(story)
      .filter(([id]) => !this.questsById.has(id))
      .map(([id, edit]): QuestDefinition => ({
        id,
        title: edit.title ?? id,
        description: edit.description ?? "",
        frequency: "milestone",
        requiredActivityIds: edit.requiredActivityIds ?? [],
        targetCount: edit.requiredActivityIds?.length ?? 1,
        maxClaimsPerWindow: 1,
        enabled: true,
        // New missions never pay: rewards are not made up here.
        reward: { resources: [], sourceType: "milestone_quest" },
      }));
    return [...this.questsById.values(), ...added].map((quest) => {
      const edit = story[quest.id];
      if (!edit) return quest;
      const ids = edit.requiredActivityIds;
      return {
        ...quest,
        title: edit.title ?? quest.title,
        description: edit.description ?? quest.description,
        ...(ids ? { requiredActivityIds: ids, targetCount: ids.length } : {}),
        enabled: isLive(
          {
            enabled: edit.enabled ?? quest.enabled,
            from: edit.availableFrom ?? null,
            until: edit.availableUntil ?? null,
          },
          now,
        ),
      };
    });
  }

  getQuest(questId: string): QuestDefinition | undefined {
    return this.quests().find((quest) => quest.id === questId);
  }

  listEnabledActivities(): readonly ActivityCatalogueEntry[] {
    return this.snapshot.activities.filter((a) => this.activityEnabled(a));
  }

  private activityEnabled(activity: ActivityCatalogueEntry): boolean {
    // Activities are always available; no administrator setting turns one off.
    return activity.enabled;
  }

  listEnabledQuests(): readonly QuestDefinition[] {
    return this.quests().filter((quest) => quest.enabled);
  }
}

export const defaultActivityCatalogue = new ActivityCatalogueRegistry();
