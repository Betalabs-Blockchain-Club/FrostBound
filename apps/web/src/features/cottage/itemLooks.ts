import { PREMIUM_ITEMS } from "@frostbound/contracts";

/** How each cottage product looks: a licensed kit model, or one built here. */
export type CottageLook =
  { file: string } | { external: string } | { built: string };

const OPEN_PLAN = "polyfork/open-plan/";

export const COTTAGE_LOOKS: Record<string, CottageLook> = {
  sofa_red: { built: "sofa-red" },
  sofa_green: { built: "sofa-green" },
  sofa_oatmeal: { external: `${OPEN_PLAN}sofa-9c0e7e.glb` },
  lounge_armchair: { external: `${OPEN_PLAN}lounge-armchair-5a72ca.glb` },
  dining_table: { external: `${OPEN_PLAN}dining-table-7af83a.glb` },
  coffee_table: { built: "coffee-table" },
  rug_red: { built: "rug-red" },
  rug_green: { built: "rug-green" },
  carpet_plaid: { built: "carpet-plaid" },
  painting_winter: { built: "painting-winter" },
  painting_forest: { built: "painting-forest" },
  wall_clock: { built: "wall-clock" },
  book_stack: { built: "book-stack" },
  gold_trophy: { built: "gold-trophy" },
  snow_globe: { built: "snow-globe" },
  teddy_bear: { built: "teddy" },
  hung_stockings: { file: "hung-stocking-set.glb" },
  floor_lamp: { built: "floor-lamp" },
  table_lamp: { external: `${OPEN_PLAN}table-lamp-e25998.glb` },
  star_ceiling_light: { built: "star-ceiling-light" },
  quilt_red: { built: "quilt-red" },
  quilt_blue: { built: "quilt-blue" },
  standing_mirror: { built: "standing-mirror" },
  hat_stand: { built: "hat-stand" },
  garden_bench: {
    external: "polyfork/campground-lake/split-log-bench-289780.glb",
  },
  welcome_sign: { file: "north-pole-sign-post.glb" },
  picket_fence: { file: "picket-fence-run.glb" },
  garland_lamp_post: { file: "garland-lamp-post.glb" },
  lawn_bauble: { file: "giant-lawn-ornament-ball.glb" },
};

// Stock that opens at higher levels: one licensed kit model each.
for (const item of PREMIUM_ITEMS)
  COTTAGE_LOOKS[item.id] = { file: `${item.model}.glb` };
