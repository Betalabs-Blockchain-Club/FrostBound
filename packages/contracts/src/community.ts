import type {
  CottageDecorationModelId,
  DecorationCategory,
} from "./cottage.js";
import type {
  ISODateTime,
  InventoryItem,
  ItemId,
  PlayerId,
  ResourceBalance,
} from "./index.js";

export type VillageVisualStateId =
  | "tree_stage_0"
  | "tree_stage_1"
  | "tree_stage_2"
  | "tree_stage_3"
  | "tree_stage_4"
  | "hall_banner_lit"
  | "square_lanterns_lit";

export interface VillageLocationVisualState {
  locationId: string;
  visualStateIds: VillageVisualStateId[];
}

export interface VillageState {
  mapVersion: string;
  locations: VillageLocationVisualState[];
  updatedAt: ISODateTime;
}

export interface ItemCatalogueEntry {
  id: ItemId;
  name: string;
  description: string;
  category: DecorationCategory;
  assetId: string;
  compatibleAnchorIds: string[];
  available: boolean;
  acquisition: "free" | "market";
  snowflakePrice?: number;
  /** The player level needed to buy it; open to all when absent. */
  requiredLevel?: number;
  modelAssetId?: CottageDecorationModelId;
}

export interface PlayerInventory {
  ownedItems: InventoryItem[];
}

export interface PlayerInventorySnapshot extends PlayerInventory {
  resources: ResourceBalance[];
}

export type CottageVisitVisibility = "private" | "public";

export interface CottageConfiguration {
  cottageVersion: string;
  cottageId: string;
  houseModelId: "porch-front-cottage";
  visitVisibility: CottageVisitVisibility;
  anchors: Record<string, ItemId | null>;
  updatedAt: ISODateTime | null;
}

export interface CottageDecorationPurchaseResult {
  itemId: ItemId;
  snowflakesBalance: number;
}

export type DiaryEntryStatus = "draft" | "saved";

export interface DiaryEntry {
  id: string;
  title: string;
  content: string;
  status: DiaryEntryStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface DiaryEntryInput {
  title: string;
  content: string;
  status: DiaryEntryStatus;
}

export type WishVisibility = "private" | "public" | "anonymous_public";

export interface Wish {
  id: string;
  content: string;
  visibility: WishVisibility;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type PublicWish =
  | {
      id: string;
      content: string;
      visibility: "public";
      author: PlayerId;
      createdAt: ISODateTime;
    }
  | {
      id: string;
      content: string;
      visibility: "anonymous_public";
      createdAt: ISODateTime;
    };

export type CommunityReportReason = "spam" | "harassment" | "unsafe" | "other";

export type CommunityFeedItem = PublicWish & {
  supportCount: number;
  supportedByMe: boolean;
};

export interface CommunityReport {
  id: string;
  targetType: "wish";
  targetId: string;
  reporterPlayerId: PlayerId;
  reason: CommunityReportReason;
  details: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: ISODateTime;
  resolvedAt?: ISODateTime;
}

export interface ModerationQueueItem {
  report: CommunityReport;
  content: PublicWish;
  hidden: boolean;
}

export interface AdminAuditEvent {
  id: string;
  actorId: PlayerId;
  action: string;
  target: string;
  reason: string;
  timestamp: ISODateTime;
}

export type ModerationAction = "hide" | "dismiss";
