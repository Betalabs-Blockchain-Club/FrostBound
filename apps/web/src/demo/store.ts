import type { AvatarAppearance, SavedOutfit } from "@frostbound/contracts";
import {
  COTTAGE_MANIFEST,
  type ActivityCompletionResult,
  type AuthoritativePurchaseQuote,
  type DiaryEntry,
  type NormalizedChainTransaction,
  type Player,
  type PostOfficeMessage,
  type Wish,
} from "@frostbound/contracts";
import { observatoryFixtures } from "@frostbound/contracts";

import { onboardingKey } from "../features/frosty/progress.js";

/** The only storage key Demo Mode writes. Deleting it resets the demo. */
export const DEMO_STORAGE_KEY = "frostbound.demo.v1";
export const DEMO_PLAYER_ID = "demo-player";
export const DEMO_WALLET_ADDRESS = "0xDe30000000000000000000000000000000000001";

export interface DemoWish extends Wish {
  authorId: string;
}

export interface DemoState {
  signedIn: boolean;
  player: Player;
  balances: Record<string, number>;
  /** Settled purchases, for the player level. */
  lifetimeSpent?: number;
  items: Record<string, number>;
  anchors: Record<string, string | null>;
  visitVisibility: "private" | "public";
  cottageUpdatedAt: string | null;
  diary: DiaryEntry[];
  wishes: DemoWish[];
  support: Record<string, { count: number; mine: boolean }>;
  day: string;
  activityToday: Record<string, number>;
  activityTotal: Record<string, number>;
  claimedQuests: string[];
  /** Daily quests: what was offered, and what was done. */
  appearance?: AvatarAppearance;
  outfits?: SavedOutfit[];
  daily?: {
    assigned: { locality: string; date: string; questIds: string[] }[];
    done: { locality: string; date: string; questId: string }[];
  };
  completions: Record<string, ActivityCompletionResult>;
  tree: { count: number; mine: number; keys: string[] };
  walletVerified: boolean;
  walletWei: string;
  quotes: Record<string, AuthoritativePurchaseQuote>;
  transactions: NormalizedChainTransaction[];
  kitchen: { total: number; mine: number; keys: string[] };
  messages: PostOfficeMessage[];
  blocks: string[];
  santaOptIn: boolean;
  santaMessages: {
    id: string;
    mine: boolean;
    content: string;
    createdAt: string;
  }[];
}

const HOUR = 3_600_000;
const ago = (hours: number) =>
  new Date(Date.now() - hours * HOUR).toISOString();

export function seedState(): DemoState {
  const wish = (
    id: string,
    authorId: string,
    content: string,
    visibility: Wish["visibility"],
    hours: number,
  ): DemoWish => ({
    id,
    authorId,
    content,
    visibility,
    createdAt: ago(hours),
    updatedAt: ago(hours),
  });
  return {
    signedIn: false,
    player: {
      id: DEMO_PLAYER_ID,
      displayName: "Holly Demo",
      avatarId: "avatar_03",
      eligibilityStatus: "eligible",
      accountStatus: "active",
      createdAt: ago(24 * 20),
      updatedAt: ago(24),
    },
    balances: { snowflakes: 120 },
    lifetimeSpent: 0,
    items: { pine_wreath: 1, cottage_window_glow: 2, warm_lantern: 1 },
    anchors: Object.fromEntries(
      COTTAGE_MANIFEST.anchors.map((anchor) => [anchor.id, null]),
    ),
    visitVisibility: "public",
    cottageUpdatedAt: null,
    diary: [
      {
        id: "diary-1",
        title: "First snowfall",
        content:
          "The whole village turned white overnight. I hung a wreath on the door and drank cocoa by the stand.",
        status: "saved",
        createdAt: ago(48),
        updatedAt: ago(48),
      },
      {
        id: "diary-2",
        title: "Ideas for the tree",
        content: "Save snowflakes for the next milestone.",
        status: "draft",
        createdAt: ago(5),
        updatedAt: ago(5),
      },
    ],
    wishes: [
      wish(
        "wish-1",
        DEMO_PLAYER_ID,
        "A snow day for the whole campus",
        "public",
        30,
      ),
      wish("wish-2", "demo-ivy", "Cocoa with old friends", "public", 20),
      wish("wish-3", "demo-noel", "Good luck in finals", "public", 9),
      wish(
        "wish-4",
        "demo-pip",
        "A quiet, cosy winter break",
        "anonymous_public",
        3,
      ),
    ],
    support: {
      "wish-2": { count: 7, mine: false },
      "wish-3": { count: 12, mine: true },
      "wish-4": { count: 4, mine: false },
    },
    day: new Date().toISOString().slice(0, 10),
    activityToday: {},
    activityTotal: {},
    claimedQuests: [],
    completions: {},
    tree: { count: 26, mine: 3, keys: [] },
    walletVerified: true,
    walletWei: "2500000000000000000",
    quotes: {},
    transactions: observatoryFixtures.map((transaction, index) => ({
      ...transaction,
      ...(index === 0
        ? { playerId: DEMO_PLAYER_ID, from: DEMO_WALLET_ADDRESS }
        : {}),
    })),
    kitchen: { total: 14, mine: 2, keys: [] },
    messages: [
      {
        id: "msg-1",
        senderPlayerId: "demo-ivy",
        recipientPlayerId: DEMO_PLAYER_ID,
        content: "Happy holidays! Your cottage looks lovely.",
        giftTokens: 0,
        createdAt: ago(6),
      },
    ],
    blocks: [],
    santaOptIn: false,
    santaMessages: [],
  };
}

export interface DemoStore {
  get(): DemoState;
  /** Applies a change, saves it and notifies subscribers. */
  update<T>(change: (state: DemoState) => T): T;
  reset(): void;
  subscribe(listener: () => void): () => void;
}

export function createDemoStore(
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem">,
): DemoStore {
  const load = (): DemoState => {
    try {
      const saved = storage.getItem(DEMO_STORAGE_KEY);
      // Missing keys come from the seed, so older saved demos keep working.
      if (saved) return { ...seedState(), ...JSON.parse(saved) };
    } catch {
      /* unreadable demo data falls back to the seed */
    }
    return seedState();
  };
  let state = load();
  const listeners = new Set<() => void>();
  const save = () => {
    try {
      storage.setItem(DEMO_STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage unavailable: the demo still works until reload */
    }
    listeners.forEach((listener) => listener());
  };
  return {
    get: () => state,
    update(change) {
      const next = structuredClone(state);
      const result = change(next);
      state = next;
      save();
      return result;
    },
    reset() {
      // A fresh demo replays Frosty's welcome tour.
      globalThis.localStorage?.removeItem(onboardingKey("demo-player"));
      const signedIn = state.signedIn;
      storage.removeItem(DEMO_STORAGE_KEY);
      state = { ...seedState(), signedIn };
      save();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
