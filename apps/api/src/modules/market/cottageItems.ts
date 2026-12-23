/*
 * Furniture and yard pieces for the cottage, sold for Snowflakes only. Where
 * each may stand follows from its category and the cottage's slots.
 */
import type { DecorationCategory } from "@frostbound/contracts";

export type CottageProduct = readonly [
  id: string,
  name: string,
  description: string,
  category: DecorationCategory,
  price: number,
];

export const COTTAGE_PRODUCTS: readonly CottageProduct[] = [
  ["sofa_red", "Red Sofa", "A deep red sofa with cream cushions.", "sofa", 8],
  ["sofa_green", "Green Sofa", "A forest green sofa.", "sofa", 8],
  ["sofa_oatmeal", "Oatmeal Sofa", "A plain, soft two-seater.", "sofa", 5],
  [
    "lounge_armchair",
    "Armchair",
    "A lounge chair for reading by the fire.",
    "chair",
    4,
  ],
  [
    "dining_table",
    "Dining Table",
    "A wooden table for festive meals.",
    "table",
    5,
  ],
  [
    "coffee_table",
    "Coffee Table",
    "A low table with a shelf underneath.",
    "coffee_table",
    4,
  ],
  ["rug_red", "Red Rug", "A small red rug with a cream border.", "rug", 3],
  [
    "rug_green",
    "Green Rug",
    "A small green rug with a cream border.",
    "rug",
    3,
  ],
  ["carpet_plaid", "Plaid Carpet", "A large plaid carpet.", "carpet", 6],
  [
    "painting_winter",
    "Winter Painting",
    "Pines on a snowy evening.",
    "wall_art",
    4,
  ],
  ["painting_forest", "Sunset Painting", "A forest at sunset.", "wall_art", 4],
  ["wall_clock", "Wall Clock", "A round clock with a brass rim.", "clock", 3],
  ["book_stack", "Winter Books", "A few well-read books.", "shelf_decor", 2],
  [
    "gold_trophy",
    "Golden Cup",
    "A small trophy for the shelf.",
    "shelf_decor",
    3,
  ],
  ["snow_globe", "Snow Globe", "A little tree under glass.", "shelf_decor", 3],
  ["teddy_bear", "Teddy Bear", "A bear with a red scarf.", "shelf_decor", 3],
  [
    "hung_stockings",
    "Stockings",
    "A set of stockings for the mantel.",
    "cottage_trim",
    3,
  ],
  ["floor_lamp", "Floor Lamp", "A tall lamp with a warm shade.", "lamp", 4],
  ["table_lamp", "Table Lamp", "A small lamp for a bedside.", "lamp", 3],
  [
    "star_ceiling_light",
    "Star Light",
    "A glowing star for the ceiling.",
    "ceiling_light",
    5,
  ],
  [
    "quilt_red",
    "Red Quilt",
    "A warm red quilt with green bands.",
    "bedding",
    3,
  ],
  ["quilt_blue", "Blue Quilt", "A cool blue quilt.", "bedding", 3],
  [
    "standing_mirror",
    "Standing Mirror",
    "A full-length mirror on wooden feet.",
    "mirror",
    5,
  ],
  [
    "hat_stand",
    "Hat Stand",
    "A stand with a hat and scarf.",
    "wardrobe_accessory",
    4,
  ],
  [
    "garden_bench",
    "Log Bench",
    "A split-log bench for the garden.",
    "bench",
    4,
  ],
  ["welcome_sign", "Welcome Sign", "A signpost by the path.", "sign", 3],
  ["picket_fence", "Picket Fence", "A run of picket fence.", "fence", 4],
  [
    "garland_lamp_post",
    "Garland Lamp Post",
    "A lamp post wrapped in greenery.",
    "lighting",
    5,
  ],
  [
    "lawn_bauble",
    "Giant Bauble",
    "An oversized ornament for the lawn.",
    "yard_decor",
    4,
  ],
];
