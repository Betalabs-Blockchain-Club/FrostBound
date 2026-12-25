import { describe, expect, it } from "vitest";
import type { PlayerId } from "@frostbound/contracts";
import { AdminAuditService } from "../admin/audit.js";
import { ModerationService } from "./service.js";

const player = "player_one" as PlayerId;
const now = new Date("2026-12-25T10:00:00.000Z");

function setup() {
  const letters: { to: string; text: string }[] = [];
  const audit = new AdminAuditService();
  const moderation = new ModerationService(audit, undefined, (to, text) =>
    letters.push({ to, text }),
  );
  return { moderation, letters, audit };
}

describe("moderation: warn and lock", () => {
  it("locks messaging until an admin lifts it, and audits both", async () => {
    const { moderation, audit } = setup();
    expect(() => moderation.assertCanMessage(player)).not.toThrow();
    await moderation.setLocked(
      "admin_1",
      player,
      true,
      { reason: "Spam" },
      now,
    );
    expect(moderation.isLocked(player)).toBe(true);
    expect(() => moderation.assertCanMessage(player)).toThrow(
      /locked by the village moderators/,
    );
    expect(moderation.listRestrictions()).toHaveLength(1);
    await moderation.setLocked(
      "admin_1",
      player,
      false,
      { reason: "Resolved" },
      now,
    );
    expect(() => moderation.assertCanMessage(player)).not.toThrow();
    expect(audit.list().map((event) => event.action)).toEqual([
      "moderation_lock_messaging",
      "moderation_lift_lock",
    ]);
  });

  it("warns a player with a letter and a pop-up until it is dismissed", async () => {
    const { moderation, letters } = setup();
    const warning = await moderation.warn(
      "admin_1",
      player,
      { message: "  Please be kind.  " },
      now,
    );
    expect(warning.message).toBe("Please be kind.");
    expect(letters).toEqual([
      {
        to: player,
        text: "Warning from the village moderators: Please be kind.",
      },
    ]);
    expect(moderation.pendingWarnings(player)).toHaveLength(1);
    expect(moderation.pendingWarnings("someone_else")).toHaveLength(0);
    await expect(
      moderation.acknowledge("someone_else" as PlayerId, warning.id, now),
    ).rejects.toThrow(/not found/i);
    await moderation.acknowledge(player, warning.id, now);
    expect(moderation.pendingWarnings(player)).toHaveLength(0);
  });

  it("refuses an empty or oversized message or reason", async () => {
    const { moderation } = setup();
    await expect(
      moderation.warn("a", player, { message: " " }, now),
    ).rejects.toThrow();
    await expect(
      moderation.warn("a", player, { message: "x".repeat(501) }, now),
    ).rejects.toThrow();
    await expect(
      moderation.setLocked("a", player, true, {}, now),
    ).rejects.toThrow();
    expect(moderation.isLocked(player)).toBe(false);
  });
});
