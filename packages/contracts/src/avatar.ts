import { shopPrice } from "./levels.js";
/*
 * The one description of how a player looks. The dressing room edits it, the
 * server validates and stores it, and every 3D view draws from it.
 */
export const AVATAR_SLOTS = [
  "hair",
  "eyes",
  "face",
  "hat",
  "top",
  "coat",
  "bottom",
  "feet",
  "hands",
  "belt",
  "back",
  "neck",
] as const;
export type AvatarSlot = (typeof AVATAR_SLOTS)[number];

export const AVATAR_BODIES = ["adult", "adult-fem", "child"] as const;
export type AvatarBody = (typeof AVATAR_BODIES)[number];

export interface WardrobeItem {
  id: string;
  slot: AvatarSlot;
  name: string;
  /** Snowflakes; 0 is free for everyone. */
  price: number;
}

/** `id` or `id:price`. Ids match the built mesh files. */
const WARDROBE_LIST: Record<AvatarSlot, string> = {
  hair: "cropped-hair side-part buzz bob bun ponytail long-hair afro",
  eyes: "glasses aviators:2 cateyes:2 monocle:4",
  face: "full-beard moustache goatee stubble freckles blush",
  hat: "beanie santa-hat earmuffs:3 antlers:4 cap flat-cap headwrap headscarf felt-hat:3 wide-brim:3 bonnet:3 toque:3 headset:4 top-hat:6 pirate-hat:8",
  top: "t-shirt shirt workshirt tunic gown jumpsuit:4",
  coat: "jumper hoodie coat robe apron long-skirt shell-jacket:4 waistcoat:4 long-coat:6 frock-coat:8 dress-coat:8 tailcoat:8",
  bottom: "pants shorts pleated-skirt dungarees",
  feet: "sneakers ankle-boots slides low-shoes tall-boots:3 work-boots:3 chelsea-boots:3",
  hands: "work-gloves wristwatch:3 bangles:3",
  belt: "belt sash:2",
  back: "pack backpack:3 shoulder-bag:3 tote-bag:2 skis:8",
  neck: "scarf lanyard mantle:4 stole:4 pearls:6 hoop-earrings:2",
};

/** Where the plain name of a garment differs from its file name. */
const NAMES: Record<string, string> = {
  "t-shirt": "T-shirt",
  jumper: "Sweater",
  coat: "Winter coat",
  pants: "Trousers",
  "pleated-skirt": "Skirt",
  "ankle-boots": "Boots",
  sneakers: "Shoes",
  slides: "Slippers",
  "work-gloves": "Gloves",
};
const title = (id: string) =>
  NAMES[id] ?? id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");

export const WARDROBE_ITEMS: readonly WardrobeItem[] = AVATAR_SLOTS.flatMap(
  (slot) =>
    WARDROBE_LIST[slot].split(" ").map((entry) => {
      const [id, price] = entry.split(":") as [string, string?];
      return {
        id,
        slot,
        name: title(id),
        price: price ? shopPrice(Number(price)) : 0,
      };
    }),
);
/** Facial hair is only built for the adult body. */
const ADULT_ONLY = new Set(["full-beard", "moustache", "goatee", "stubble"]);
export const fitsBody = (id: string, body: AvatarBody) =>
  body === "adult" || !ADULT_ONLY.has(id);

const BY_ID = new Map(WARDROBE_ITEMS.map((item) => [item.id, item]));
export const wardrobeItem = (id: string) => BY_ID.get(id);

/** Priced wardrobe items are bought, and owned, under this inventory id. */
export const wardrobeInventoryId = (id: string) =>
  `wear_${id.replaceAll("-", "_")}`;
export const wardrobeItemByInventoryId = (inventoryId: string) =>
  WARDROBE_ITEMS.find(
    (item) => wardrobeInventoryId(item.id) === inventoryId && item.price > 0,
  );

/** Recolourable parts: the slots, plus skin. */
export const AVATAR_TINTS = ["skin", "irises", ...AVATAR_SLOTS] as const;
export type AvatarTint = (typeof AVATAR_TINTS)[number];

export interface AvatarAppearance {
  body: AvatarBody;
  wear: Partial<Record<AvatarSlot, string>>;
  colours: Partial<Record<AvatarTint, string>>;
}

export const DEFAULT_APPEARANCE: AvatarAppearance = {
  body: "adult",
  wear: {
    hair: "side-part",
    top: "shirt",
    coat: "jumper",
    bottom: "pants",
    feet: "ankle-boots",
  },
  colours: {},
};

export const AVATAR_OUTFITS: {
  id: string;
  name: string;
  wear: AvatarAppearance["wear"];
  colours: AvatarAppearance["colours"];
}[] = [
  {
    id: "winter",
    name: "Winter casual",
    wear: {
      top: "shirt",
      coat: "coat",
      bottom: "pants",
      feet: "ankle-boots",
      hat: "beanie",
      neck: "scarf",
    },
    colours: { coat: "#8d3b3b", hat: "#2f4a6b", neck: "#d9a441" },
  },
  {
    id: "elf",
    name: "Christmas outfit",
    wear: {
      top: "tunic",
      bottom: "pants",
      feet: "ankle-boots",
      belt: "belt",
      hat: "santa-hat",
    },
    colours: {
      top: "#2f8f4e",
      bottom: "#c8393f",
      hat: "#c8393f",
      feet: "#c8393f",
      belt: "#e8b84a",
    },
  },
  {
    id: "hoodie",
    name: "Cozy hoodie",
    wear: {
      top: "t-shirt",
      coat: "hoodie",
      bottom: "pants",
      feet: "sneakers",
    },
    colours: { coat: "#5b7fa6", bottom: "#3b3f4a" },
  },
  {
    id: "sleep",
    name: "Sleepwear",
    wear: { top: "t-shirt", bottom: "shorts", coat: "robe", feet: "slides" },
    colours: { coat: "#7d6aa8", top: "#cfd8ee", bottom: "#4a4f78" },
  },
];

export type AppearanceCheck =
  { valid: true; data: AvatarAppearance } | { valid: false; error: string };

/**
 * `owns` answers for priced items. Without it, only the shape is checked (used
 * when reading a saved look back).
 */
export function validateAppearance(
  input: unknown,
  owns?: (inventoryId: string) => boolean,
): AppearanceCheck {
  const fail = (error: string): AppearanceCheck => ({ valid: false, error });
  const record = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);
  if (!record(input)) return fail("Appearance must be an object");
  if (Object.keys(input).sort().join() !== "body,colours,wear")
    return fail("Appearance needs exactly body, wear and colours");
  const { body, wear, colours } = input;
  if (!AVATAR_BODIES.includes(body as AvatarBody)) return fail("Unknown body");
  if (!record(wear) || !record(colours))
    return fail("Wear and colours must be objects");
  for (const [slot, id] of Object.entries(wear)) {
    const item = typeof id === "string" ? BY_ID.get(id) : undefined;
    if (!item || item.slot !== slot)
      return fail(`Nothing like that fits ${slot}`);
    if (!fitsBody(item.id, body as AvatarBody))
      return fail(`${item.name} doesn't come in that body`);
    if (item.price > 0 && owns && !owns(wardrobeInventoryId(item.id)))
      return fail(`You don't own the ${item.name.toLowerCase()} yet`);
  }
  for (const [tint, colour] of Object.entries(colours))
    if (
      !AVATAR_TINTS.includes(tint as AvatarTint) ||
      typeof colour !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(colour)
    )
      return fail("Colours must be #rrggbb values for known parts");
  return { valid: true, data: { body, wear, colours } as AvatarAppearance };
}

/** A look the player named and kept: what to wear, not extra copies of it. */
export interface SavedOutfit {
  name: string;
  wear: AvatarAppearance["wear"];
  colours: AvatarAppearance["colours"];
}
export const MAX_SAVED_OUTFITS = 8;

export function validateOutfits(
  input: unknown,
  owns?: (inventoryId: string) => boolean,
): { valid: true; data: SavedOutfit[] } | { valid: false; error: string } {
  const fail = (error: string) => ({ valid: false as const, error });
  if (!Array.isArray(input) || input.length > MAX_SAVED_OUTFITS)
    return fail(`Keep at most ${MAX_SAVED_OUTFITS} outfits`);
  const data: SavedOutfit[] = [];
  for (const entry of input as unknown[]) {
    const { name, ...rest } = (entry ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || !/^[\p{L}\p{N} '-]{1,24}$/u.test(name))
      return fail("Outfit names are 1 to 24 letters or numbers");
    if (data.some((other) => other.name === name))
      return fail("Outfit names must be different");
    const check = validateAppearance({ body: "adult", ...rest }, owns);
    if (!check.valid) return fail(check.error);
    data.push({ name, wear: check.data.wear, colours: check.data.colours });
  }
  return { valid: true, data };
}
