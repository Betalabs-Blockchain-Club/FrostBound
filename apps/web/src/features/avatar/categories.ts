/**
 * The wardrobe's menu: a short, curated choice. The server still accepts every
 * built item; this is only what the dressing room offers.
 */
import type {
  AvatarAppearance,
  AvatarBody,
  WardrobeItem,
} from "@frostbound/contracts";

export interface Node {
  id: string;
  name: string;
  children?: Node[];
  /** Item ids offered for a body. */
  items?: (body: AvatarBody) => string[];
}

export const BODY_NAMES: Record<AvatarBody, string> = {
  adult: "Male",
  "adult-fem": "Female",
  child: "Child",
};

const HAIR: Record<AvatarBody, string[]> = {
  adult: ["side-part", "cropped-hair", "buzz", "afro"],
  "adult-fem": ["long-hair", "bob", "ponytail", "bun"],
  child: ["side-part", "bob", "ponytail", "afro"],
};
const FACE: Record<AvatarBody, string[]> = {
  adult: ["freckles", "blush", "moustache", "full-beard"],
  "adult-fem": ["freckles", "blush"],
  child: ["freckles", "blush"],
};
export const hairFor = (body: AvatarBody) => HAIR[body];

const all = (ids: string) => () => ids.split(" ");

export const CATEGORIES: Node[] = [
  { id: "outfits", name: "Outfits" },
  { id: "tops", name: "Tops", items: all("shirt jumper hoodie coat") },
  {
    id: "bottoms",
    name: "Bottoms",
    items: (body) => [
      "pants",
      "shorts",
      ...(body === "adult" ? [] : ["pleated-skirt"]),
    ],
  },
  {
    id: "footwear",
    name: "Footwear",
    items: all("ankle-boots sneakers slides"),
  },
  {
    id: "accessories",
    name: "Accessories",
    items: all("beanie santa-hat earmuffs scarf glasses work-gloves"),
  },
  {
    id: "appearance",
    name: "Appearance",
    children: [
      { id: "hair", name: "Hair style", items: (body) => HAIR[body] },
      { id: "hair-colour", name: "Hair colour" },
      { id: "face", name: "Face", items: (body) => FACE[body] },
      { id: "body", name: "Body" },
    ],
  },
];

/** The nodes along a path of ids, stopping at the first one that is unknown. */
export function trail(path: readonly string[]): Node[] {
  const found: Node[] = [];
  let level = CATEGORIES;
  for (const id of path) {
    const node = level.find((entry) => entry.id === id);
    if (!node) break;
    found.push(node);
    level = node.children ?? [];
  }
  return found;
}

/**
 * What is worn after picking an item. The four tops are alternatives to the
 * player, though sweaters and coats are really a layer over a shirt.
 */
export function putOn(
  wear: AvatarAppearance["wear"],
  item: WardrobeItem,
): AvatarAppearance["wear"] {
  const next = { ...wear, [item.slot]: item.id };
  if (item.slot === "top") delete next.coat;
  if (item.slot === "coat") next.top ??= "shirt";
  return next;
}
