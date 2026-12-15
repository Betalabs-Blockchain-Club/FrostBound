import type { ISODateTime, PlayerId, PublicPlayer } from "./index.js";
import type { CottageConfiguration } from "./community.js";

export interface OptionalFeatureFlags {
  postOffice: boolean;
  secretSanta: boolean;
  kitchen: boolean;
  cottageVisiting: boolean;
  chainIndexer: boolean;
}

export const DISABLED_OPTIONAL_FEATURES: OptionalFeatureFlags = {
  postOffice: false,
  secretSanta: false,
  kitchen: false,
  cottageVisiting: false,
  chainIndexer: false,
};

export interface PostOfficeMessage {
  id: string;
  senderPlayerId: PlayerId;
  recipientPlayerId: PlayerId;
  content: string;
  giftTokens: 0 | 1;
  createdAt: ISODateTime;
}

export interface SecretSantaAssignment {
  optedIn: boolean;
  recipientPlayerId: PlayerId | null;
  drawAt: ISODateTime | null;
}

export interface PostOfficeMessageReport {
  id: string;
  messageId: string;
  reporterPlayerId: PlayerId;
  reason: "spam" | "harassment" | "unsafe" | "other";
  details: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: ISODateTime;
  resolvedAt?: ISODateTime;
  content: string;
  senderPlayerId: PlayerId;
  recipientPlayerId: PlayerId;
}

export interface KitchenRecipeStatus {
  recipeId: "winter_supper";
  title: string;
  resource: "snowflakes";
  contributionCost: 1;
  contributed: number;
  goal: number;
  personalContributions: number;
}

export interface KitchenSnapshot {
  recipes: KitchenRecipeStatus[];
  snowflakeBalance: number;
  updatedAt: ISODateTime | null;
}

export interface CottageVisit {
  player: PublicPlayer;
  cottage: CottageConfiguration;
}
