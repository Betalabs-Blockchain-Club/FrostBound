import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ActivityFeed } from "./ActivityFeed.js";
import {
  activityFrom,
  describeAudit,
  describeGameChange,
  groupActivity,
} from "./activity.js";

const change = (over: Record<string, unknown>) => ({
  id: "1",
  at: "2026-12-16T10:00:00.000Z",
  actorId: "admin_1",
  section: "items",
  target: "scarf",
  previous: null,
  next: { price: 9 },
  reason: "Sale",
  ...over,
});

describe("activity descriptions", () => {
  it("never leads with a raw section/target identifier", () => {
    const named = describeGameChange(change({}) as never, () => "Red Scarf");
    expect(named.title).toBe("Set the price of Red Scarf to 9");
    expect(named.area).toBe("Shops");
    const legacy = describeGameChange(
      change({ section: "activities", target: "daily_greeting" }) as never,
    );
    expect(legacy.title).not.toContain("daily_greeting");
    expect(legacy.title).not.toContain("/");
  });

  it("describes stage, rotation and announcement changes", () => {
    const stage = describeGameChange(
      change({
        section: "stage",
        target: "village",
        next: { stage: 3 },
      }) as never,
    );
    expect(stage.title).toBe("Set the village to stage 3");
    expect(stage.detail).toBe("Automatic → Festive");
    expect(
      describeGameChange(
        change({ section: "stage", target: "village", next: null }) as never,
      ).title,
    ).toBe("Returned the village to automatic stages");
    expect(
      describeGameChange(
        change({ section: "rotation", target: "market" }) as never,
      ).title,
    ).toBe("Updated the daily rotation for market");
    expect(
      describeGameChange(
        change({ section: "announcements", next: null }) as never,
      ).title,
    ).toBe("Removed an announcement");
  });

  it("describes moderation records", () => {
    expect(
      describeAudit({
        id: "a",
        timestamp: "2026-12-10T00:00:00Z",
        action: "moderation_hide",
        target: "wish:wish_1",
        reason: "x",
      }).title,
    ).toBe("Hid reported content (wish)");
  });
});

describe("activity feed", () => {
  const entries = activityFrom(
    [
      change({ id: "1", at: "2026-12-16T10:00:00Z" }),
      change({ id: "2", at: "2026-12-16T10:05:00Z" }),
      change({
        id: "3",
        at: "2026-12-16T10:09:00Z",
        section: "stage",
        target: "village",
        next: { stage: 2 },
      }),
    ] as never,
    [],
  );

  it("sorts newest first and groups repeated actions", () => {
    expect(entries.map((e) => e.key)).toEqual(["g-3", "g-2", "g-1"]);
    const groups = groupActivity(entries);
    expect(groups).toHaveLength(2);
    expect(groups[1]!.entries).toHaveLength(2);
  });

  it("renders structured entries with a count, reason and a View all control", () => {
    const html = renderToStaticMarkup(
      <ActivityFeed entries={entries} preview={1} />,
    );
    expect(html).toContain("Set the village to stage 2");
    expect(html).toContain("View all (2)");
    expect(html).toContain("admin_1");
    expect(html).not.toContain("items/scarf");
    const full = renderToStaticMarkup(<ActivityFeed entries={entries} />);
    expect(full).toContain("×2");
    expect(full).toContain("“Sale”");
  });

  it("explains an empty feed", () => {
    expect(renderToStaticMarkup(<ActivityFeed entries={[]} />)).toContain(
      "No administrative actions recorded.",
    );
  });
});
