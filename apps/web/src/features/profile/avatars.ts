import { AVATAR_IDS, type AvatarId } from "@frostbound/contracts";

/**
 * Placeholder avatar presentation until avatar artwork lands with the design
 * system. Keyed by the stable contract IDs, so swapping in images later only
 * changes this file.
 */
const AVATAR_LOOKS: Record<AvatarId, { symbol: string; label: string }> = {
  avatar_01: { symbol: "❄️", label: "Snowflake" },
  avatar_02: { symbol: "⛄", label: "Snowman" },
  avatar_03: { symbol: "🦌", label: "Reindeer" },
  avatar_04: { symbol: "🎄", label: "Christmas tree" },
  avatar_05: { symbol: "🔔", label: "Bell" },
  avatar_06: { symbol: "🕯️", label: "Candle" },
  avatar_07: { symbol: "🎁", label: "Gift" },
  avatar_08: { symbol: "🧣", label: "Scarf" },
};

export const AVATAR_OPTIONS = AVATAR_IDS.map((id) => ({
  id,
  ...AVATAR_LOOKS[id],
}));

export function avatarLook(id: string) {
  return AVATAR_LOOKS[id as AvatarId] ?? AVATAR_LOOKS.avatar_01;
}
