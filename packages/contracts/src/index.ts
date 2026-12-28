export * from "./activities.js";
export * from "./market.js";
export * from "./observatory.js";
export * from "./progression.js";
export * from "./purchases.js";
export * from "./chain.js";
export * from "./receipts.js";
export * from "./polEquivalent.js";
export * from "./village.js";
export * from "./cottage.js";
export * from "./community.js";
export * from "./optionalFeatures.js";
export * from "./secretSanta.js";

export type ISODateTime = string;
export type PlayerId = string;
export type ItemId = string;

/** Private identity fields must never be copied into PublicPlayer or public APIs. */
export interface Player {
  id: PlayerId;
  displayName: string;
  avatarId: string;
  eligibilityStatus: "eligible" | "pending" | "ineligible";
  accountStatus: "active" | "suspended" | "deleted";
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface PublicPlayer {
  id: PlayerId;
  displayNameOrAlias: string;
  avatarId: string;
  publicAchievements: string[];
  publicContributionSummary: number;
  publicVisibility: boolean;
  updatedAt: ISODateTime;
}

export interface ResourceBalance {
  resource: string;
  quantity: number;
}

export interface PlayerState {
  playerId: PlayerId;
  resources: ResourceBalance[];
  ownedItems: InventoryItem[];
  cottageConfiguration: Record<string, ItemId | null>;
  contributionPoints: number;
  achievementIds: string[];
  version: number;
}

export interface InventoryItem {
  itemId: ItemId;
  quantity: number;
  compatibleAnchorIds: string[];
}

export interface VillageLocation {
  id: string;
  label: string;
  description: string;
  hotspot: { x: number; y: number; width: number; height: number };
  enabled: boolean;
}

export interface DecorationAnchor {
  id: string;
  locationId: string;
  compatibleItemIds: ItemId[];
}

export interface ActivityDefinition {
  id: string;
  title: string;
  repeat: "once" | "daily";
  enabled: boolean;
}

export interface ActivityEvent {
  id: string;
  playerId: PlayerId;
  activityId: string;
  completedAt: ISODateTime;
  idempotencyKey: string;
  rewards: ResourceBalance[];
}

export interface CatalogueItem {
  id: ItemId;
  name: string;
  description: string;
  compatibleAnchorIds: string[];
  priceWei?: string;
  enabled: boolean;
}

export interface WalletStatus {
  connected: boolean;
  verified: boolean;
  address?: string;
  chainId?: number;
}

export interface PurchaseQuote {
  id: string;
  itemId: ItemId;
  amountWei: string;
  recipientAddress: string;
  chainId: 80002;
  expiresAt: ISODateTime;
  status: "open" | "submitted" | "fulfilled" | "expired" | "failed";
}

export interface ChainTransaction {
  hash: string;
  chainId: 80002;
  status: "pending" | "confirmed" | "failed" | "reorged";
  blockNumber?: number;
  purpose: "allocation" | "purchase" | "other";
  createdAt: ISODateTime;
}

export interface ApiSuccess<T> {
  data: T;
  requestId: string;
}

export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}

/**
 * Response of `GET /v1/auth/session` for a signed-in, verified, eligible
 * caller. Contains no email, auth UID or allowlist data. Failures use the
 * standard ApiError envelope with an AuthErrorCode.
 */
export interface AuthSession {
  authenticated: true;
  eligibilityStatus: "eligible";
}

export const STAFF_ROLES = ["moderator", "admin"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export type AuthErrorCode =
  | "UNAUTHENTICATED"
  | "SESSION_EXPIRED"
  | "EMAIL_NOT_VERIFIED"
  | "NOT_ELIGIBLE"
  | "AUTH_NOT_CONFIGURED"
  | "ACCOUNT_UNAVAILABLE";

/** Avatars a player may choose. Artwork is keyed by these stable IDs. */
export const AVATAR_IDS = [
  "avatar_01",
  "avatar_02",
  "avatar_03",
  "avatar_04",
  "avatar_05",
  "avatar_06",
  "avatar_07",
  "avatar_08",
] as const;
export type AvatarId = (typeof AVATAR_IDS)[number];
export const DEFAULT_AVATAR_ID: AvatarId = "avatar_01";

export function isAllowedAvatarId(value: unknown): value is AvatarId {
  return (
    typeof value === "string" &&
    (AVATAR_IDS as readonly string[]).includes(value)
  );
}

export const DISPLAY_NAME_MIN_LENGTH = 3;
export const DISPLAY_NAME_MAX_LENGTH = 20;
const RESERVED_DISPLAY_NAMES = new Set([
  "admin",
  "administrator",
  "moderator",
  "mod",
  "frosty",
  "frostbound",
  "system",
  "support",
  "staff",
]);

export type DisplayNameResult =
  { ok: true; value: string } | { ok: false; message: string };

/**
 * Shared display-name rule, used by the browser for instant feedback and by
 * the API as the authority. Trims and collapses inner whitespace, then
 * requires 3–20 letters, digits, spaces, `_`, `.` or `-`, starting with a
 * letter or digit, and not impersonating staff or the game.
 */
export function validateDisplayName(raw: unknown): DisplayNameResult {
  if (typeof raw !== "string")
    return { ok: false, message: "Choose a display name" };
  const value = raw.normalize("NFKC").trim().replace(/\s+/g, " ");
  const length = [...value].length;
  if (length < DISPLAY_NAME_MIN_LENGTH)
    return {
      ok: false,
      message: `Use at least ${DISPLAY_NAME_MIN_LENGTH} characters`,
    };
  if (length > DISPLAY_NAME_MAX_LENGTH)
    return {
      ok: false,
      message: `Use at most ${DISPLAY_NAME_MAX_LENGTH} characters`,
    };
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(value))
    return {
      ok: false,
      message: "Use letters, numbers, spaces, '.', '_' or '-'",
    };
  if (RESERVED_DISPLAY_NAMES.has(value.toLowerCase().replace(/[ _.-]/g, "")))
    return { ok: false, message: "That name is reserved" };
  return { ok: true, value };
}

/** Response of `GET /v1/me` and the onboarding/profile endpoints. */
export interface Me {
  player: Player;
  onboardingComplete: boolean;
}

/** Body of `POST /v1/onboarding/complete`. */
export interface OnboardingInput {
  displayName: string;
  avatarId: AvatarId;
}

/** Body of `PATCH /v1/me/profile`; at least one field is required. */
export interface ProfileUpdate {
  displayName?: string;
  avatarId?: AvatarId;
}

export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}

export function isValidWei(value: string): boolean {
  return /^(0|[1-9]\d*)$/.test(value);
}

export function isDecorationCompatible(
  item: InventoryItem,
  anchor: DecorationAnchor,
): boolean {
  return (
    item.quantity > 0 &&
    item.compatibleAnchorIds.includes(anchor.id) &&
    anchor.compatibleItemIds.includes(item.itemId)
  );
}

export function isApiError(value: unknown): value is ApiError {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ApiError>;
  return (
    typeof candidate.requestId === "string" &&
    !!candidate.error &&
    typeof candidate.error.code === "string" &&
    typeof candidate.error.message === "string"
  );
}

export function isApiSuccess<T = unknown>(
  value: unknown,
): value is ApiSuccess<T> {
  return (
    !!value &&
    typeof value === "object" &&
    "data" in value &&
    "requestId" in value &&
    typeof value.requestId === "string"
  );
}

export function isValidHotspot(location: VillageLocation): boolean {
  const { x, y, width, height } = location.hotspot;
  return (
    [x, y, width, height].every(Number.isFinite) &&
    x >= 0 &&
    y >= 0 &&
    width > 0 &&
    height > 0 &&
    x + width <= 100 &&
    y + height <= 100
  );
}

export const fixtures = {
  player: {
    id: "player_example_01",
    displayName: "Snowfall",
    avatarId: "avatar_01",
    eligibilityStatus: "eligible",
    accountStatus: "active",
    createdAt: "2026-11-24T00:00:00.000Z",
    updatedAt: "2026-11-24T00:00:00.000Z",
  } satisfies Player,
  publicPlayer: {
    id: "player_example_01",
    displayNameOrAlias: "Snowfall",
    avatarId: "avatar_01",
    publicAchievements: [],
    publicContributionSummary: 0,
    publicVisibility: true,
    updatedAt: "2026-11-24T00:00:00.000Z",
  } satisfies PublicPlayer,
  inventoryItem: {
    itemId: "wreath_basic",
    quantity: 1,
    compatibleAnchorIds: ["cottage_door_wreath"],
  } satisfies InventoryItem,
  resourceBalance: {
    resource: "snowflakes",
    quantity: 4,
  } satisfies ResourceBalance,
  villageLocation: {
    id: "common_tree",
    label: "Community Tree",
    description: "A place to gather.",
    hotspot: { x: 40, y: 40, width: 12, height: 16 },
    enabled: true,
  } satisfies VillageLocation,
  decorationAnchor: {
    id: "cottage_door_wreath",
    locationId: "player_cottage",
    compatibleItemIds: ["wreath_basic"],
  } satisfies DecorationAnchor,
  activity: {
    id: "daily_greeting",
    title: "Share a greeting",
    repeat: "daily",
    enabled: true,
  } satisfies ActivityDefinition,
  walletStatus: { connected: false, verified: false } satisfies WalletStatus,
  purchaseQuote: {
    id: "quote_example_01",
    itemId: "lantern_gold",
    amountWei: "5000000000000000",
    recipientAddress: "0x0000000000000000000000000000000000000001",
    chainId: 80002,
    expiresAt: "2026-11-24T00:05:00.000Z",
    status: "open",
  } satisfies PurchaseQuote,
  chainTransaction: {
    hash: `0x${"a".repeat(64)}`,
    chainId: 80002,
    status: "pending",
    purpose: "purchase",
    createdAt: "2026-11-24T00:00:00.000Z",
  } satisfies ChainTransaction,
  apiSuccess: {
    data: { ok: true },
    requestId: "req_example_01",
  } satisfies ApiSuccess<{ ok: boolean }>,
  apiError: {
    error: { code: "VALIDATION_ERROR", message: "Request is invalid" },
    requestId: "req_example_02",
  } satisfies ApiError,
  page: { items: [], nextCursor: null } satisfies Page<never>,
};
export * from "./quests.js";
export * from "./questBank.js";
export * from "./avatar.js";
export * from "./levels.js";
export * from "./premiumItems.js";
export * from "./admin.js";
export * from "./checkout.js";
