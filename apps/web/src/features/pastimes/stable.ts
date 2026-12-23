/* The stable's animals, tools and jobs. Care is for its own sake. */
export const DEER = [
  { id: "comet", name: "Comet", x: -3.4 },
  { id: "dancer", name: "Dancer", x: 0 },
  { id: "vixen", name: "Vixen", x: 3.4 },
] as const;
export type DeerId = (typeof DEER)[number]["id"];

export const FOODS = {
  oats: { name: "Oats", colour: "#e3c27a" },
  carrot: { name: "Carrot", colour: "#f08a2c" },
  apple: { name: "Apple", colour: "#d63a3a" },
  moss: { name: "Lichen moss", colour: "#8fbf6f" },
} as const;
export type Food = keyof typeof FOODS;

export const ACCESSORIES = {
  scarf: "Scarf",
  bell: "Collar bell",
  nose: "Red nose",
  wreath: "Antler wreath",
} as const;
export type Accessory = keyof typeof ACCESSORIES;

export const GEAR = ["Yoke", "Traces", "Reins", "Sleigh bells"] as const;
export const CHECKS = ["Neck strap", "Buckle", "Left bell", "Right bell"];
export const TIDY = ["Straw", "Muck", "Spilt oats", "Old rope", "Straw bale"];

export type Job =
  "feed" | "groom" | "pet" | "dress" | "tidy" | "inspect" | "sleigh";
export const JOBS: Record<Job, { name: string; hint: string }> = {
  feed: { name: "Feed", hint: "Pick something tasty for them." },
  groom: {
    name: "Brush",
    hint: "Rub back and forth over the reindeer, or press Brush.",
  },
  pet: { name: "Pet", hint: "Tap the reindeer to make a fuss." },
  dress: { name: "Dress up", hint: "Choose what they wear. It is remembered." },
  tidy: { name: "Muck out", hint: "Tap each mess in front of the stalls." },
  inspect: {
    name: "Harness check",
    hint: "Tap each marker to check it, and fasten anything loose.",
  },
  sleigh: {
    name: "Sleigh gear",
    hint: "Choose a piece, then tap the matching glowing spot by the sleigh.",
  },
};
