/** What goes into a cup of cocoa, and the named recipes players can follow. */
export const MUGS = {
  mug: { name: "Red mug", colour: "#c8393f", radius: 0.3, height: 0.5 },
  tall: { name: "Tall glass", colour: "#bfe3f5", radius: 0.23, height: 0.7 },
  bowl: { name: "Cosy bowl", colour: "#2f7d55", radius: 0.42, height: 0.32 },
} as const;

export const MILKS = {
  dairy: { name: "Dairy milk", colour: "#fdf6e8" },
  oat: { name: "Oat milk", colour: "#e9dcc0" },
  almond: { name: "Almond milk", colour: "#efe2cf" },
} as const;

export const CHOCOLATES = {
  powder: { name: "Cocoa powder", colour: "#5b3320" },
  milk: { name: "Milk chocolate", colour: "#8a5130" },
  dark: { name: "Dark chocolate", colour: "#3d1f14" },
  white: { name: "White chocolate", colour: "#e9d7b0" },
} as const;

export const FLAVOURS = {
  vanilla: { name: "Vanilla", colour: "#e8d39a" },
  peppermint: { name: "Peppermint", colour: "#5fbf8f" },
  cinnamon: { name: "Cinnamon", colour: "#9a5b2b" },
} as const;

export const TOPPINGS = {
  marshmallows: "Marshmallows",
  cream: "Whipped cream",
  cinnamon: "Cinnamon",
  candycane: "Candy cane",
} as const;

export type Mug = keyof typeof MUGS;
export type Milk = keyof typeof MILKS;
export type Chocolate = keyof typeof CHOCOLATES;
export type Flavour = keyof typeof FLAVOURS;
export type Topping = keyof typeof TOPPINGS;

export interface Recipe {
  mug: Mug;
  milk: Milk;
  chocolate: Chocolate;
  /** Chocolate scoops that go in the pan. */
  scoops: number;
  sugar: boolean;
  flavour: Flavour | null;
  toppings: Topping[];
}

export const STANDARD_SCOOPS = 2;

export const PRESET_IDS = [
  "classic",
  "marshmallow",
  "peppermint",
  "cinnamon",
  "extra",
] as const;
export type PresetId = (typeof PRESET_IDS)[number];

export const PRESETS: Record<
  PresetId,
  { name: string; blurb: string; recipe: Recipe }
> = {
  classic: {
    name: "Classic Hot Chocolate",
    blurb: "Milk chocolate, dairy milk and a spoon of sugar.",
    recipe: {
      mug: "mug",
      milk: "dairy",
      chocolate: "milk",
      scoops: STANDARD_SCOOPS,
      sugar: true,
      flavour: null,
      toppings: [],
    },
  },
  marshmallow: {
    name: "Marshmallow Cocoa",
    blurb: "Cocoa powder, sugar and a pile of marshmallows.",
    recipe: {
      mug: "mug",
      milk: "dairy",
      chocolate: "powder",
      scoops: STANDARD_SCOOPS,
      sugar: true,
      flavour: null,
      toppings: ["marshmallows"],
    },
  },
  peppermint: {
    name: "Peppermint Hot Chocolate",
    blurb: "Dark chocolate, peppermint and a candy cane.",
    recipe: {
      mug: "tall",
      milk: "dairy",
      chocolate: "dark",
      scoops: STANDARD_SCOOPS,
      sugar: false,
      flavour: "peppermint",
      toppings: ["candycane"],
    },
  },
  cinnamon: {
    name: "Cinnamon Cocoa",
    blurb: "Oat milk, cocoa powder, cinnamon and cream.",
    recipe: {
      mug: "bowl",
      milk: "oat",
      chocolate: "powder",
      scoops: STANDARD_SCOOPS,
      sugar: true,
      flavour: "cinnamon",
      toppings: ["cream", "cinnamon"],
    },
  },
  extra: {
    name: "Extra Chocolate Special",
    blurb: "Three scoops of dark chocolate, cream and marshmallows.",
    recipe: {
      mug: "mug",
      milk: "dairy",
      chocolate: "dark",
      scoops: 3,
      sugar: false,
      flavour: null,
      toppings: ["cream", "marshmallows"],
    },
  },
};

/** The colour of the finished drink, so each recipe looks different. */
export function drinkColour(recipe: {
  chocolate: Chocolate | null;
  milk: Milk | null;
  scoops: number;
  flavour: Flavour | null;
}): string {
  const base = recipe.chocolate
    ? CHOCOLATES[recipe.chocolate].colour
    : "#f4ead2";
  const milk = recipe.milk ? MILKS[recipe.milk].colour : "#f4ead2";
  // More chocolate pulls the drink towards the chocolate's own colour.
  const t = Math.min(1, 0.45 + recipe.scoops * 0.17);
  const mix = lerpColour(milk, base, t);
  return recipe.flavour === "peppermint"
    ? lerpColour(mix, "#d9a3a8", 0.18)
    : recipe.flavour === "cinnamon"
      ? lerpColour(mix, "#8a4a22", 0.15)
      : mix;
}

export function lerpColour(a: string, b: string, t: number): string {
  const p = (hex: string) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [ar, ag, ab] = p(a) as [number, number, number];
  const [br, bg, bb] = p(b) as [number, number, number];
  const h = (x: number) => Math.round(x).toString(16).padStart(2, "0");
  return `#${h(ar + (br - ar) * t)}${h(ag + (bg - ag) * t)}${h(ab + (bb - ab) * t)}`;
}
