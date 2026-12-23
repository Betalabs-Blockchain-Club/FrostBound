/**
 * Frosty's illustrations, chosen from the four paintings in
 * `public/assets/frosty/` by how each one actually looks. The web-sized copies
 * in `src/assets/frosty/` are bundled with the app; each is the original,
 * cropped to the figure and resized to 640px:
 *
 * - `cheerful.webp`  ← "Cheerful Snowman Santa Avatar-3.png": open smile, eyes
 *   up, mid-sentence. Welcoming and explaining.
 * - `joyful.webp`    ← "Joyful Snowman Santa Sticker Avatar-1.png": laughing
 *   with eyes closed. Celebrating.
 * - `confused.webp`  ← "Confused Festive Snowman Avatar-2.png": hand on chin,
 *   question mark. Thinking, puzzled, and the closest thing to apologetic.
 * - `surprised.webp` ← "Surprised Snowman Santa Avatar-4.png": open mouth,
 *   exclamation marks. Notices and warnings.
 *
 * There is no sad, apologetic or plain neutral painting: those moods borrow
 * the nearest honest one rather than a made-up file.
 */
import cheerful from "../../assets/frosty/cheerful.webp";
import confused from "../../assets/frosty/confused.webp";
import joyful from "../../assets/frosty/joyful.webp";
import surprised from "../../assets/frosty/surprised.webp";

export type DialogueMood =
  | "welcoming"
  | "explaining"
  | "celebrating"
  | "surprised"
  | "thinking"
  | "confused"
  | "warning"
  | "apologetic"
  | "neutral";

export const PORTRAITS = { cheerful, confused, joyful, surprised } as const;

export const MOOD_PORTRAIT: Record<DialogueMood, keyof typeof PORTRAITS> = {
  welcoming: "cheerful",
  explaining: "cheerful",
  neutral: "cheerful",
  celebrating: "joyful",
  surprised: "surprised",
  warning: "surprised",
  thinking: "confused",
  confused: "confused",
  apologetic: "confused",
};

export function portraitFor(mood: DialogueMood): string {
  return PORTRAITS[MOOD_PORTRAIT[mood]];
}
