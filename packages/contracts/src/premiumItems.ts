import type { DecorationCategory } from "./cottage.js";

/**
 * Stock that opens as a player levels up: four pieces in each shop, one for
 * each of levels 2 to 5. Each is a licensed kit model, so the shelf, the
 * preview and the cottage all show the same thing. The price rises with the
 * level; the server refuses a purchase below the level.
 */
export type PremiumShop =
  "lights-shop" | "ornament-shop" | "candy-shop" | "market-stall" | "tree-lot";

export interface PremiumItem {
  id: string;
  name: string;
  description: string;
  category: DecorationCategory;
  /** Snowflakes. */
  price: number;
  /** The player level needed to buy it. */
  level: 2 | 3 | 4 | 5;
  shop: PremiumShop;
  /** The kit model file, without its folder. */
  model: string;
}

/** What each level's piece costs; five shops, so every level costs the same. */
export const PREMIUM_PRICE = { 2: 60, 3: 100, 4: 160, 5: 250 } as const;

type Row = readonly [
  id: string,
  name: string,
  description: string,
  category: DecorationCategory,
  model: string,
];

const shop = (
  id: PremiumShop,
  rows: readonly [Row, Row, Row, Row],
): PremiumItem[] =>
  rows.map(([itemId, name, description, category, model], index) => {
    const level = (index + 2) as 2 | 3 | 4 | 5;
    return {
      id: itemId,
      name,
      description,
      category,
      price: PREMIUM_PRICE[level],
      level,
      shop: id,
      model,
    };
  });

export const PREMIUM_ITEMS: readonly PremiumItem[] = [
  ...shop("lights-shop", [
    [
      "village_street_lamp",
      "Village Street Lamp",
      "A tall lamp that lights the lane.",
      "lighting",
      "cobra-head-street-light",
    ],
    [
      "porch_garland_lights",
      "Porch Garland Lights",
      "Greenery and tiny lights for the porch rail.",
      "lighting",
      "porch-rail-garland-run",
    ],
    [
      "yard_inflatable",
      "Glowing Inflatable",
      "A cheerful lit figure for the lawn.",
      "lighting",
      "christmas-yard-inflatable",
    ],
    [
      "candy_cane_arch",
      "Candy Cane Arch",
      "A grand striped arch to walk beneath.",
      "lighting",
      "candy-cane-arch",
    ],
  ]),
  ...shop("ornament-shop", [
    [
      "roof_snow_blanket",
      "Roof Snow Blanket",
      "A thick white blanket along the roof.",
      "cottage_trim",
      "roof-snow-blanket-run",
    ],
    [
      "big_present",
      "Big Wrapped Present",
      "A present as tall as a child.",
      "ornament",
      "big-wrapped-present",
    ],
    [
      "snowy_owl",
      "Snowy Owl",
      "A white owl, watching from its perch.",
      "ornament",
      "snowy-owl",
    ],
    [
      "santa_sleigh",
      "Santa's Sleigh",
      "A little red sleigh, ready for the night.",
      "ornament",
      "santas-sleigh",
    ],
  ]),
  ...shop("candy-shop", [
    [
      "candy_cane_path",
      "Candy Cane Path",
      "Striped markers to line your path.",
      "candy",
      "candy-cane-path-markers",
    ],
    [
      "treat_table",
      "Treat Table",
      "A table laid with sweets for guests.",
      "shelf_decor",
      "north-pole-treat-table",
    ],
    [
      "cocoa_cart",
      "Cocoa Stand",
      "A little stand that steams all evening.",
      "candy",
      "hot-cocoa-stand",
    ],
    [
      "wrapping_table",
      "Wrapping Table",
      "Paper, ribbon and bows, ready to go.",
      "shelf_decor",
      "elf-wrapping-table",
    ],
  ]),
  ...shop("market-stall", [
    [
      "folding_lawn_chair",
      "Folding Lawn Chair",
      "A seat for a cold, bright afternoon.",
      "chair",
      "folding-lawn-chair",
    ],
    [
      "toy_shelf",
      "Toy Shelf",
      "A shelf of wooden toys.",
      "shelf_decor",
      "toy-shelf",
    ],
    [
      "toboggan",
      "Two-Seat Toboggan",
      "Room for two on the hill.",
      "yard_decor",
      "two-seat-toboggan",
    ],
    [
      "market_stall_model",
      "Market Stall",
      "A striped stall of your very own.",
      "yard_decor",
      "christmas-market-stall",
    ],
  ]),
  ...shop("tree-lot", [
    [
      "ornamental_tree",
      "Ornamental Tree",
      "A neat little tree for the front yard.",
      "tree_decor",
      "ornamental-front-yard-tree",
    ],
    [
      "trimmed_shrub",
      "Trimmed Shrub",
      "A clipped green border plant.",
      "yard_decor",
      "trimmed-foundation-shrub",
    ],
    [
      "shade_tree",
      "Broad Shade Tree",
      "A wide tree with a snowy crown.",
      "tree_decor",
      "broad-canopy-shade-tree",
    ],
    [
      "tree_rack",
      "Cut-Tree Rack",
      "A tall rack of fresh-cut firs.",
      "yard_decor",
      "a-frame-cut-tree-rack",
    ],
  ]),
];

export const premiumItem = (id: string): PremiumItem | undefined =>
  PREMIUM_ITEMS.find((item) => item.id === id);
