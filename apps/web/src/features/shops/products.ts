/**
 * The five shops and what each one sells. Names, prices and ownership come from
 * the server's catalogue; this only says which shop shows an item and how it
 * looks. The same look is used on the shelf, in the preview and for its picture.
 */
import { PREMIUM_ITEMS } from "@frostbound/contracts";
import { COTTAGE_LOOKS } from "../cottage/itemLooks.js";

export type ShopId =
  "lights-shop" | "ornament-shop" | "candy-shop" | "market-stall" | "tree-lot";

export interface Shop {
  id: ShopId;
  name: string;
  /** Kit character who keeps the shop. */
  keeper: string;
  keeperName: string;
  greeting: string;
  colour: string;
}

export const SHOPS: Record<ShopId, Shop> = {
  "lights-shop": {
    id: "lights-shop",
    name: "Christmas Lights Shop",
    keeper: "elf-toymaker",
    keeperName: "Ember the lamplighter",
    greeting: "Try the colours before you take a light home.",
    colour: "#2b3a67",
  },
  "ornament-shop": {
    id: "ornament-shop",
    name: "Ornament Shop",
    keeper: "mrs-claus",
    keeperName: "Clara the ornament maker",
    greeting: "Turn them over. Every side is painted.",
    colour: "#6d2e5b",
  },
  "candy-shop": {
    id: "candy-shop",
    name: "Candy Shop",
    keeper: "elf-present-carrier",
    keeperName: "Pippin the candy maker",
    greeting: "Fill a gift box with your favourites.",
    colour: "#b3314a",
  },
  "market-stall": {
    id: "market-stall",
    name: "Christmas Market Stall",
    keeper: "caroler",
    keeperName: "Marlo the trader",
    greeting: "Handmade goods, and bundles tied while you wait.",
    colour: "#2f6b4f",
  },
  "tree-lot": {
    id: "tree-lot",
    name: "Christmas Tree Lot",
    keeper: "parent-with-cut-tree",
    keeperName: "Rowan the tree seller",
    greeting: "See how a tree looks at your cottage before you choose.",
    colour: "#3c5a2a",
  },
};

export const shopFor = (locationId: string | null | undefined) =>
  locationId && locationId in SHOPS ? SHOPS[locationId as ShopId] : undefined;

/** A kit model, or a shape put together in code where the kit has none. */
export type Look = { file: string } | { shape: string } | { external: string };

/** In shelf order. */
const CORE_PRODUCTS: Record<ShopId, readonly [string, Look][]> = {
  "lights-shop": [
    ["cottage_window_glow", { file: "window-candle" }],
    ["warm_lantern", { shape: "lantern" }],
    ["fairy_light_strand", { shape: "strand" }],
    ["cottage_roofline_lights", { file: "roofline-string-light-run" }],
    ["icicle_lights", { file: "icicle-light-run" }],
    ["glow_reindeer", { file: "light-up-wireframe-reindeer" }],
  ],
  "ornament-shop": [
    ["glass_bauble", { shape: "bauble" }],
    ["snowflake_ornament", { shape: "snowflake" }],
    ["golden_star", { shape: "star" }],
    ["silver_bell", { shape: "bell" }],
    ["velvet_ribbon", { shape: "ribbon" }],
    ["pine_wreath", { file: "evergreen-door-wreath" }],
    ["grand_tree_decoration", { shape: "topper" }],
  ],
  "candy-shop": [
    ["candy_cane_bundle", { shape: "canes" }],
    ["swirl_lollipop", { shape: "lollipop" }],
    ["chocolate_box", { shape: "chocolates" }],
    ["gingerbread_cottage", { file: "gingerbread-house" }],
    ["peppermint_jar", { shape: "peppermints" }],
    ["gumdrop_jar", { shape: "gumdrops" }],
  ],
  "market-stall": [
    ["knit_scarf", { shape: "scarf" }],
    ["woolly_mittens", { shape: "mittens" }],
    ["stocking_set", { file: "hung-stocking-set" }],
    ["toy_sack", { file: "sack-of-toys" }],
    ["wooden_sled", { file: "wooden-runner-sled" }],
    ["yard_wrapped_presents", { file: "wrapped-present-pile" }],
    ["yard_snowman", { file: "snowman" }],
  ],
  "tree-lot": [
    ["potted_fir", { file: "cut-fir-in-a-bucket" }],
    ["slim_evergreen", { file: "columnar-evergreen-shrub" }],
    ["yard_fir_tree", { file: "front-yard-fir-tree" }],
    ["grand_spruce", { file: "village-christmas-tree" }],
  ],
};

export const lookOf = (itemId: string): Look | undefined =>
  Object.values(SHOP_PRODUCTS)
    .flat()
    .find(([id]) => id === itemId)?.[1];

/** Which shop sells each piece of cottage furniture. */
const FURNISHINGS: Record<ShopId, string> = {
  "lights-shop": "floor_lamp table_lamp star_ceiling_light garland_lamp_post",
  "ornament-shop":
    "painting_winter painting_forest wall_clock gold_trophy snow_globe hung_stockings",
  "candy-shop": "teddy_bear",
  "market-stall":
    "sofa_red sofa_green sofa_oatmeal lounge_armchair dining_table coffee_table rug_red rug_green carpet_plaid book_stack quilt_red quilt_blue standing_mirror hat_stand",
  "tree-lot": "garden_bench welcome_sign picket_fence lawn_bauble",
};

const furnishing = (id: string): [string, Look] => {
  const look = COTTAGE_LOOKS[id]!;
  if ("built" in look) return [id, { shape: look.built }];
  if ("file" in look) return [id, { file: look.file.replace(".glb", "") }];
  return [id, look];
};

export const SHOP_PRODUCTS = Object.fromEntries(
  Object.entries(CORE_PRODUCTS).map(([shop, products]) => [
    shop,
    [
      ...products,
      ...FURNISHINGS[shop as ShopId].split(" ").map(furnishing),
      ...PREMIUM_ITEMS.filter((item) => item.shop === shop).map((item) =>
        furnishing(item.id),
      ),
    ],
  ]),
) as unknown as Record<ShopId, readonly [string, Look][]>;
