import { STAGE_NAMES } from "@frostbound/contracts";

/** Turns recorded admin changes into readable activity entries. */

export type ActivityArea =
  "Village" | "Gameplay" | "Events" | "Shops" | "Moderation" | "Admin";

export interface ActivityEntry {
  key: string;
  at: string;
  /** Human title: "Set the village stage", never "stage/village". */
  title: string;
  icon: string;
  area: ActivityArea;
  actor: string | null;
  reason: string;
  /** An extra line, such as "Automatic → Awakening". */
  detail?: string;
}

export interface ActivityGroup {
  key: string;
  title: string;
  icon: string;
  area: ActivityArea;
  actor: string | null;
  /** Newest first. */
  detail?: string | undefined;
  entries: ActivityEntry[];
}

export interface GameChange {
  id: string;
  at: string;
  actorId: string;
  section: string;
  target: string;
  previous?: unknown;
  next?: unknown;
  reason: string;
}

export interface AuditChange {
  id: string;
  timestamp: string;
  actorId?: string | null;
  action: string;
  target: string;
  reason: string;
}

export const words = (id: string) =>
  id.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();

const sentence = (text: string) =>
  text ? text[0]!.toUpperCase() + text.slice(1) : text;

type Lookup = (section: string, id: string) => string | undefined;

const SECTION_AREA: Record<string, ActivityArea> = {
  stage: "Village",
  quests: "Gameplay",
  rotation: "Gameplay",
  story: "Gameplay",
  events: "Events",
  activities: "Events",
  announcements: "Events",
  items: "Shops",
};

const SECTION_ICON: Record<string, string> = {
  stage: "🏘️",
  quests: "🎯",
  rotation: "🔄",
  story: "📖",
  events: "🎉",
  activities: "🎉",
  announcements: "📣",
  items: "🛍️",
};

const field = (value: unknown, key: string) =>
  (value as Record<string, unknown> | null | undefined)?.[key];

/** A readable description of one change to the game's settings. */
export function describeGameChange(
  change: GameChange,
  name: Lookup = () => undefined,
): Pick<ActivityEntry, "title" | "icon" | "area"> & { detail?: string } {
  const label = name(change.section, change.target) ?? words(change.target);
  const removed = change.next === null || change.next === undefined;
  let title: string;
  switch (change.section) {
    case "stage":
      title = removed
        ? "Returned the village to automatic stages"
        : `Set the village to stage ${field(change.next, "stage") ?? ""}`.trim();
      break;
    case "quests":
      title = removed
        ? `Reset quest “${label}”`
        : field(change.next, "enabled") === false
          ? `Disabled quest “${label}”`
          : `Edited quest “${label}”`;
      break;
    case "rotation":
      title = `Updated the daily rotation for ${label}`;
      break;
    case "story":
      title = removed ? `Reset mission “${label}”` : `Saved mission “${label}”`;
      break;
    case "announcements":
      title = removed
        ? "Removed an announcement"
        : `Published announcement “${String(field(change.next, "title") ?? label)}”`;
      break;
    case "items": {
      const price = field(change.next, "price");
      title =
        typeof price === "number"
          ? `Set the price of ${label} to ${price}`
          : field(change.next, "enabled") === false
            ? `Hid ${label} from the shop`
            : `Updated ${label} in the shop`;
      break;
    }
    default:
      title = `Changed ${words(change.section)} settings`;
  }
  const stageName = (value: unknown) => {
    const stage = field(value, "stage");
    return typeof stage === "number"
      ? (STAGE_NAMES[stage - 1] ?? `Stage ${stage}`)
      : "Automatic";
  };
  return {
    title,
    icon: SECTION_ICON[change.section] ?? "⚙️",
    area: SECTION_AREA[change.section] ?? "Admin",
    ...(change.section === "stage"
      ? { detail: `${stageName(change.previous)} → ${stageName(change.next)}` }
      : {}),
  };
}

const AUDIT_TITLES: Record<string, [string, string]> = {
  moderation_hide: ["Hid reported content", "🛡️"],
  moderation_dismiss: ["Dismissed a report", "✔️"],
  moderation_restore: ["Restored hidden content", "↩️"],
  moderation_remove: ["Removed reported content", "🛡️"],
};

/** A readable description of one moderation/audit record. */
export function describeAudit(
  event: AuditChange,
): Pick<ActivityEntry, "title" | "icon" | "area"> {
  const known = AUDIT_TITLES[event.action];
  const kind = event.target.split(":")[0] ?? "";
  const about = kind ? ` (${words(kind)})` : "";
  return {
    title: known ? `${known[0]}${about}` : sentence(words(event.action)),
    icon: known?.[1] ?? "📝",
    area: event.action.startsWith("moderation") ? "Moderation" : "Admin",
  };
}

export function activityFrom(
  game: readonly GameChange[],
  audit: readonly AuditChange[],
  name?: Lookup,
): ActivityEntry[] {
  return [
    ...audit.map((e): ActivityEntry => ({
      key: `m-${e.id}`,
      at: e.timestamp,
      actor: e.actorId ?? null,
      reason: e.reason,
      ...describeAudit(e),
    })),
    ...game.map((e): ActivityEntry => ({
      key: `g-${e.id}`,
      at: e.at,
      actor: e.actorId,
      reason: e.reason,
      ...describeGameChange(e, name),
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/**
 * Neighbouring entries with the same title by the same person collapse into
 * one group, so a run of identical saves reads as one line with a count.
 */
export function groupActivity(
  entries: readonly ActivityEntry[],
): ActivityGroup[] {
  const groups: ActivityGroup[] = [];
  for (const entry of entries) {
    const last = groups.at(-1);
    if (last && last.title === entry.title && last.actor === entry.actor)
      last.entries.push(entry);
    else
      groups.push({
        key: entry.key,
        title: entry.title,
        icon: entry.icon,
        area: entry.area,
        actor: entry.actor,
        detail: entry.detail,
        entries: [entry],
      });
  }
  return groups;
}
