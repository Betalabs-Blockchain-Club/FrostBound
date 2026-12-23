import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AVATAR_BODIES,
  AVATAR_OUTFITS,
  DEFAULT_APPEARANCE,
  WARDROBE_ITEMS,
  fitsBody,
  validateAppearance,
  wardrobeInventoryId,
  wardrobeItem,
} from "./avatar.js";

const assets = new URL(
  "../../../apps/web/public/assets/avatar/",
  import.meta.url,
);
const manifest = JSON.parse(
  readFileSync(new URL("manifest.json", assets), "utf8"),
) as { items: Record<string, { slot: string; alt: boolean }> };

describe("avatar wardrobe", () => {
  it("has a built mesh for every item on every body", () => {
    for (const item of WARDROBE_ITEMS) {
      expect(manifest.items[item.id]?.slot, item.id).toBe(item.slot);
      for (const body of AVATAR_BODIES) {
        if (!fitsBody(item.id, body)) continue;
        const file = new URL(`${body}/${item.id}.bin`, assets);
        expect(existsSync(file), `${body}/${item.id}`).toBe(true);
      }
    }
  });

  it("has free, valid default and seasonal outfits", () => {
    for (const look of [DEFAULT_APPEARANCE, ...AVATAR_OUTFITS]) {
      for (const [slot, id] of Object.entries(look.wear)) {
        expect(wardrobeItem(id)?.slot, id).toBe(slot);
        expect(wardrobeItem(id)?.price, id).toBe(0);
      }
    }
    expect(validateAppearance(DEFAULT_APPEARANCE, () => false).valid).toBe(
      true,
    );
  });

  it("rejects wrong slots, unknown values and unowned items", () => {
    const base = DEFAULT_APPEARANCE;
    const bad = [
      null,
      { ...base, extra: 1 },
      { ...base, body: "giant" },
      { ...base, wear: { hat: "scarf" } },
      { ...base, wear: { hat: "nope" } },
      { ...base, colours: { coat: "red" } },
      { ...base, colours: { aura: "#ffffff" } },
    ];
    for (const input of bad)
      expect(validateAppearance(input).valid, JSON.stringify(input)).toBe(
        false,
      );
    const fancy = { ...base, wear: { hat: "top-hat" } };
    expect(validateAppearance(fancy, () => false).valid).toBe(false);
    expect(
      validateAppearance(fancy, (id) => id === wardrobeInventoryId("top-hat"))
        .valid,
    ).toBe(true);
  });
});
