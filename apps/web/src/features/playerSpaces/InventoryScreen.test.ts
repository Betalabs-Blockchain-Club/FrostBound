import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type {
  ItemCatalogueEntry,
  PlayerInventory,
} from "@frostbound/contracts";
import { InventoryView } from "./InventoryScreen.js";

const entry = (id: string, name: string): ItemCatalogueEntry =>
  ({
    id,
    name,
    description: `${name} description`,
    category: "ornament",
    assetId: id,
    available: true,
  }) as unknown as ItemCatalogueEntry;

describe("InventoryView", () => {
  const catalogue = [
    entry("star", "Gilded Star"),
    entry("bell", "Silver Bell"),
    entry("wreath", "Holly Wreath"),
  ];

  it("lists only what the player owns, and no shop catalogue", () => {
    const inventory = {
      ownedItems: [{ itemId: "bell", quantity: 2 }],
    } as unknown as PlayerInventory;
    const html = renderToStaticMarkup(
      createElement(InventoryView, { catalogue, inventory }),
    );
    expect(html).toContain("Silver Bell");
    expect(html).toContain("Owned · 2");
    expect(html).not.toContain("Gilded Star");
    expect(html).not.toContain("Holly Wreath");
    expect(html).not.toContain("Item catalogue");
  });

  it("is empty, not a catalogue, when nothing is owned", () => {
    const inventory = { ownedItems: [] } as unknown as PlayerInventory;
    const html = renderToStaticMarkup(
      createElement(InventoryView, { catalogue, inventory }),
    );
    expect(html).toContain("Your inventory is empty");
    expect(html).not.toContain("Gilded Star");
  });
});
