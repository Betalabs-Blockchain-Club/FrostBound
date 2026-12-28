/**
 * In-browser stand-in for the FROSTBOUND API. It answers the same `/v1` routes
 * with the same envelopes, reads and writes only the demo store, and never
 * forwards a request to the network.
 */
import {
  communityStanding,
  playerLevel,
  activityCatalogueFixtures,
  canPlaceInAnchor,
  snowflakesToWei,
  POLYGON_AMOY_CHAIN_ID,
  VILLAGE_MAP_MANIFEST,
  COTTAGE_MANIFEST,
  isAllowedAvatarId,
  DEFAULT_APPEARANCE,
  validateAppearance,
  validateOutfits,
  wardrobeItemByInventoryId,
  validateDisplayName,
  type PlayerAchievement,
  type ResourceBalance,
  type TreeState,
  QUEST_BANK,
  QUEST_LOCALITIES,
  chooseDailyQuests,
  istDay,
  verifyAnswer,
  type QuestLocality,
} from "@frostbound/contracts";
// The server's own pure catalogue and rule data, so demo values cannot drift.
import { AUTHORITATIVE_MARKET_CATALOGUE } from "../../../api/src/modules/market/catalogue.js";
import {
  AUTHORITATIVE_ACHIEVEMENTS,
  TREE_MILESTONE_RULES,
} from "../../../api/src/modules/progression/config.js";
import {
  DEMO_PLAYER_ID,
  DEMO_WALLET_ADDRESS,
  type DemoState,
  type DemoStore,
} from "./store.js";

const ROUTER_ADDRESS = "0x000000000000000000000000000000000000dEaD";
const NEIGHBOURS = [
  ["demo-ivy", "Ivy Frost", "avatar_02", 820, 4],
  ["demo-noel", "Noel Park", "avatar_05", 340, 3],
  ["demo-pip", "Pip Winters", "avatar_07", 180, 2],
  ["demo-rowan", "Rowan Vale", "avatar_04", 60, 1],
] as const;

class DemoError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}
const fail = (status: number, code: string, message: string): never => {
  throw new DemoError(status, code, message);
};

const now = () => new Date().toISOString();
const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export const randomHash = (): `0x${string}` =>
  `0x${Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("")}`;

const balances = (state: DemoState): ResourceBalance[] =>
  Object.entries(state.balances).map(([resource, quantity]) => ({
    resource,
    quantity,
  }));
const spend = (state: DemoState, resource: string, quantity: number) => {
  if ((state.balances[resource] ?? 0) < quantity)
    fail(409, "INSUFFICIENT_BALANCE", `Not enough ${resource}`);
  state.balances[resource]! -= quantity;
};

function resetWindow() {
  const resetsAt = new Date();
  resetsAt.setUTCHours(24, 0, 0, 0);
  return {
    ...activityCatalogueFixtures.resetWindow,
    bucketDate: now().slice(0, 10),
    resetsAt: resetsAt.toISOString(),
  };
}

function rollDay(state: DemoState) {
  const today = now().slice(0, 10);
  if (state.day === today) return;
  state.day = today;
  state.activityToday = {};
  state.claimedQuests = [];
}

function activityStatus(state: DemoState, activityId: string) {
  const activity =
    activityCatalogueFixtures.catalogue.activities.find(
      (entry) => entry.id === activityId,
    ) ?? fail(404, "ACTIVITY_NOT_FOUND", "Unknown activity");
  const today = state.activityToday[activityId] ?? 0;
  const total = state.activityTotal[activityId] ?? 0;
  const status = !activity.enabled
    ? "unavailable"
    : activity.maxCompletionsTotal !== null &&
        total >= activity.maxCompletionsTotal
      ? "completed"
      : today >= activity.maxCompletionsPerDay
        ? activity.maxCompletionsPerDay === 1
          ? "completed"
          : "capped"
        : "available";
  return {
    activity,
    status,
    completionsInWindow: today,
    maxCompletionsPerDay: activity.maxCompletionsPerDay,
    totalCompletions: total,
    nextResetAt: resetWindow().resetsAt,
  };
}

function quests(state: DemoState) {
  return activityCatalogueFixtures.catalogue.quests.map((quest) => {
    const done = quest.requiredActivityIds.filter(
      (entry) => (state.activityToday[entry] ?? 0) > 0,
    );
    const claimedInWindow = state.claimedQuests.includes(quest.id);
    return {
      quest,
      completedActivityIds: done,
      remainingActivityIds: quest.requiredActivityIds.filter(
        (entry) => !done.includes(entry),
      ),
      progressCount: Math.min(done.length, quest.targetCount),
      targetCount: quest.targetCount,
      claimedInWindow,
      claimable:
        quest.enabled && !claimedInWindow && done.length >= quest.targetCount,
    };
  });
}

/** What the demo player has spent: the starting keepsakes plus purchases. */
const lifetimeSpent = (state: DemoState) => state.lifetimeSpent ?? 0;

/** Neighbours stand in for the rest of an eligible village. */
const standings = (state: DemoState) => [
  ...NEIGHBOURS.map(([playerId, name, avatarId, spent, badges]) => ({
    playerId: playerId as string,
    name: name as string,
    avatarId: avatarId as string,
    spent: spent as number,
    badges: badges as number,
  })),
  {
    playerId: DEMO_PLAYER_ID,
    name: state.player.displayName,
    avatarId: state.player.avatarId,
    spent: lifetimeSpent(state),
    badges: 0,
  },
];

function treeState(state: DemoState): TreeState {
  const standing = communityStanding(standings(state).map((s) => s.spent));
  const milestones = TREE_MILESTONE_RULES.map((rule, index) => ({
    ...rule,
    thresholdPoints: standing.stageThresholds[index]!,
    unlocked: standing.stage >= rule.stage,
  }));
  return {
    eligiblePlayers: standing.eligiblePlayers,
    communityLevel: standing.communityLevel,
    averageLevel: standing.averageLevel,
    nextStageAt: standing.nextStageAt,
    totalContributionsCount: state.tree.count,
    currentStage: standing.stage,
    visualStateId: milestones[standing.stage - 1]!.visualStateId,
    milestones,
    nextMilestone: milestones.find((entry) => !entry.unlocked) ?? null,
  };
}

function achievements(state: DemoState): PlayerAchievement[] {
  const progress = {
    activity_count: Object.values(state.activityTotal).reduce(
      (sum, value) => sum + value,
      1,
    ),
    tree_contributions: state.tree.mine,
    player_level: playerLevel(lifetimeSpent(state)).level,
    community_milestone: treeState(state).currentStage,
  };
  return AUTHORITATIVE_ACHIEVEMENTS.map((achievement) => {
    const value = progress[achievement.triggerType];
    const unlocked = value >= achievement.threshold;
    return {
      achievement,
      unlocked,
      unlockedAt: unlocked ? state.player.createdAt : null,
      progress: Math.min(value, achievement.threshold),
      target: achievement.threshold,
    };
  });
}

function leaderboard(state: DemoState) {
  const badges = achievements(state).filter((entry) => entry.unlocked).length;
  const rows = standings(state)
    .map((row) => ({
      ...row,
      ...playerLevel(row.spent),
      badges: row.playerId === DEMO_PLAYER_ID ? badges : row.badges,
    }))
    .sort((a, b) => b.level - a.level || b.spent - a.spent);
  return {
    generatedAt: new Date().toISOString(),
    scoringRule:
      "Player level comes from Snowflakes spent on successful purchases.",
    tieBreakRule: "By level, then lifetime Snowflakes spent, then badges.",
    entries: rows.map((row, index) => ({
      rank: index + 1,
      playerId: row.playerId,
      displayNameOrAlias: row.name,
      avatarId: row.avatarId,
      level: row.level,
      title: row.title,
      lifetimeSpent: row.spent,
      achievementCount: row.badges,
    })),
  };
}

const catalogueItem = (itemId: unknown) =>
  AUTHORITATIVE_MARKET_CATALOGUE.find((item) => item.id === itemId) ??
  fail(404, "ITEM_NOT_FOUND", "This decoration is unavailable");

const cottage = (state: DemoState) => ({
  cottageVersion: COTTAGE_MANIFEST.cottageVersion,
  cottageId: "demo-cottage",
  houseModelId: COTTAGE_MANIFEST.houseModelId,
  visitVisibility: state.visitVisibility,
  anchors: state.anchors,
  updatedAt: state.cottageUpdatedAt,
});

const walletStatus = (state: DemoState) => ({
  connected: true,
  verified: state.walletVerified,
  address: DEMO_WALLET_ADDRESS,
  chainId: POLYGON_AMOY_CHAIN_ID,
  bindingPolicy: "one_wallet_per_player",
  optionalForCoreGame: true,
});

const feedItem = (state: DemoState, wishId: unknown) => {
  const wish =
    state.wishes.find(
      (entry) => entry.id === wishId && entry.visibility !== "private",
    ) ?? fail(404, "WISH_NOT_FOUND", "That wish is no longer available");
  const support = state.support[wish.id] ?? { count: 0, mine: false };
  return {
    ...publicWish(wish),
    supportCount: support.count,
    supportedByMe: support.mine,
  };
};
const publicWish = (wish: DemoState["wishes"][number]) => ({
  id: wish.id,
  content: wish.content,
  visibility: wish.visibility,
  createdAt: wish.createdAt,
  ...(wish.visibility === "public" ? { author: wish.authorId } : {}),
});
const publicWishes = (state: DemoState) =>
  state.wishes.filter((wish) => wish.visibility !== "private").reverse();

const DEMO_PARTNER = { displayName: "Ivy Frost", avatarId: "avatar_02" };
/** Joining pairs the demo player with Ivy at once; nothing here is real. */
const santa = (state: DemoState) => ({
  santa: {
    status: state.santaOptIn ? "paired" : "open",
    registrationOpen: true,
    partner: state.santaOptIn ? DEMO_PARTNER : null,
    pairedAt: state.santaOptIn ? now() : null,
  },
});
const santaMessages = (state: DemoState) => ({
  messages: state.santaMessages.map((message) => ({
    ...message,
    removed: false,
    sender: message.mine
      ? { displayName: "You", avatarId: "avatar_01" }
      : DEMO_PARTNER,
  })),
  cursor: state.santaMessages.length
    ? String(state.santaMessages.length)
    : null,
});

const kitchen = (state: DemoState) => ({
  recipes: [
    {
      recipeId: "winter_supper",
      title: "Winter Supper",
      resource: "snowflakes",
      contributionCost: 1,
      contributed: state.kitchen.total,
      goal: 30,
      personalContributions: state.kitchen.mine,
    },
  ],
  snowflakeBalance: state.balances.snowflakes ?? 0,
  updatedAt: now(),
});

type Body = Record<string, unknown>;
type Handler = (state: DemoState, body: Body, param: string) => unknown;

/** Today's three for one place, kept in the demo's own storage. */
function dailyIds(s: DemoState, locality: QuestLocality, date: string) {
  const daily = (s.daily ??= { assigned: [], done: [] });
  let today = daily.assigned.find(
    (a) => a.locality === locality && a.date === date,
  );
  if (!today) {
    today = {
      locality,
      date,
      questIds: chooseDailyQuests(QUEST_BANK, locality, s.player.id, date, {
        assigned: daily.assigned.filter((a) => a.locality === locality),
        completed: daily.done.filter((d) => d.locality === locality),
      }),
    };
    daily.assigned.push(today);
  }
  return today.questIds;
}

const ROUTES: readonly [string, RegExp, Handler][] = [
  [
    "GET",
    /^\/v1\/quests\/daily\/([a-z]+)$/,
    (s, _body, place) => {
      if (!(QUEST_LOCALITIES as readonly string[]).includes(place))
        fail(404, "LOCALITY_NOT_FOUND", "Unknown locality");
      const locality = place as QuestLocality;
      const { date, resetsAt } = istDay(new Date());
      const quests = dailyIds(s, locality, date).flatMap((id) => {
        const quest = QUEST_BANK.find((q) => q.id === id);
        if (quest?.locality !== locality) return [];
        const completed = s.daily!.done.some(
          (d) => d.date === date && d.questId === id,
        );
        return [{ ...quest, completed }];
      });
      return { locality, date, resetsAt, quests, shortage: null };
    },
  ],
  [
    "POST",
    /^\/v1\/quests\/daily\/([a-z]+\.[a-z-]+)\/complete$/,
    (s, body, questId) => {
      const quest = QUEST_BANK.find((q) => q.id === questId);
      if (!quest) return fail(404, "QUEST_NOT_FOUND", "Unknown quest");
      const { date } = istDay(new Date());
      if (!dailyIds(s, quest.locality, date).includes(questId))
        fail(409, "QUEST_NOT_ASSIGNED", "This quest is not one of today's");
      const done = s.daily!.done;
      const result = { questId, reward: quest.reward };
      if (done.some((d) => d.date === date && d.questId === questId))
        return { ...result, alreadyCompleted: true };
      if (!verifyAnswer(quest.play, body.answer))
        fail(
          422,
          "QUEST_NOT_SOLVED",
          "That doesn't meet the objective yet. Try again.",
        );
      done.push({ locality: quest.locality, date, questId });
      for (const { resource, quantity } of quest.reward.resources)
        s.balances[resource] = (s.balances[resource] ?? 0) + quantity;
      return { ...result, alreadyCompleted: false };
    },
  ],
  [
    "GET",
    /^\/v1\/me$/,
    (s) => ({ player: s.player, onboardingComplete: true }),
  ],
  // Demo purchases never reach a chain.
  [
    "GET",
    /^\/v1\/me\/purchases$/,
    () => ({ enabled: false, chainId: 80002, entries: [] }),
  ],
  ["PATCH", /^\/v1\/me\/profile$/, updateProfile],
  ["POST", /^\/v1\/onboarding\/complete$/, updateProfile],
  [
    "GET",
    /^\/v1\/features$/,
    () => ({
      optional: {
        postOffice: true,
        secretSanta: true,
        kitchen: true,
        cottageVisiting: true,
        chainIndexer: false,
      },
    }),
  ],
  [
    "GET",
    /^\/v1\/village\/state$/,
    (s) => ({
      mapVersion: VILLAGE_MAP_MANIFEST.mapVersion,
      locations: [
        {
          locationId: "common-tree",
          visualStateIds: [treeState(s).visualStateId],
        },
      ],
      updatedAt: now(),
    }),
  ],
  [
    "GET",
    /^\/v1\/activities$/,
    (s) => ({
      activities: activityCatalogueFixtures.catalogue.activities.map((entry) =>
        activityStatus(s, entry.id),
      ),
      balances: balances(s),
      resetWindow: resetWindow(),
    }),
  ],
  [
    "GET",
    /^\/v1\/quests\/today$/,
    (s) => ({ quests: quests(s), resetWindow: resetWindow() }),
  ],
  [
    "POST",
    /^\/v1\/activities\/([^/]+)\/complete$/,
    (s, body, activityId) => {
      const key = String(body.idempotencyKey);
      const previous = s.completions[key];
      if (previous) return { ...previous, deduplicated: true };
      const { activity, status } = activityStatus(s, activityId);
      if (status !== "available")
        fail(
          409,
          "ACTIVITY_NOT_AVAILABLE",
          "This activity can't be completed right now",
        );
      s.activityToday[activityId] = (s.activityToday[activityId] ?? 0) + 1;
      s.activityTotal[activityId] = (s.activityTotal[activityId] ?? 0) + 1;
      const grant = (rewards: readonly ResourceBalance[]) => {
        for (const reward of rewards)
          s.balances[reward.resource] =
            (s.balances[reward.resource] ?? 0) + reward.quantity;
      };
      grant(activity.reward.resources);
      const unlockedQuests = quests(s)
        .filter((progress) => progress.claimable)
        .map(({ quest }) => {
          s.claimedQuests.push(quest.id);
          grant(quest.reward.resources);
          return {
            questId: quest.id,
            title: quest.title,
            rewards: [...quest.reward.resources],
            ledgerEntries: [],
          };
        });
      return (s.completions[key] = {
        event: {
          id: id("event"),
          playerId: DEMO_PLAYER_ID,
          activityId,
          completedAt: now(),
          idempotencyKey: key,
          rewards: [...activity.reward.resources],
        },
        ledgerEntries: [],
        unlockedQuests,
        balances: balances(s),
        deduplicated: false,
      });
    },
  ],
  [
    "GET",
    /^\/v1\/inventory$/,
    (s) => ({
      playerId: DEMO_PLAYER_ID,
      ownedItems: Object.entries(s.items).map(([itemId, quantity]) => ({
        itemId,
        quantity,
        compatibleAnchorIds: wardrobeItemByInventoryId(itemId)
          ? []
          : [...catalogueItem(itemId).compatibleAnchorIds],
      })),
      resources: balances(s),
    }),
  ],
  [
    "GET",
    /^\/v1\/item-catalogue$/,
    () => ({
      items: AUTHORITATIVE_MARKET_CATALOGUE.map((item) => ({
        id: item.id,
        name: item.name,
        description: item.description,
        category: item.category,
        assetId: item.assetId,
        compatibleAnchorIds: item.compatibleAnchorIds,
        available: item.enabled,
        acquisition: "market",
        snowflakePrice: item.snowflakePrice,
        ...(item.modelAssetId ? { modelAssetId: item.modelAssetId } : {}),
      })),
    }),
  ],
  ["GET", /^\/v1\/me\/avatar$/, (s) => s.appearance ?? DEFAULT_APPEARANCE],
  [
    "PUT",
    /^\/v1\/me\/avatar$/,
    (s, body) => {
      const check = validateAppearance(body, (id) => Boolean(s.items[id]));
      if (!check.valid) return fail(400, "VALIDATION_ERROR", check.error);
      return (s.appearance = check.data);
    },
  ],
  ["GET", /^\/v1\/me\/avatar\/outfits$/, (s) => s.outfits ?? []],
  [
    "PUT",
    /^\/v1\/me\/avatar\/outfits$/,
    (s, body) => {
      const check = validateOutfits(body.outfits, (id) => Boolean(s.items[id]));
      if (!check.valid) return fail(400, "VALIDATION_ERROR", check.error);
      return (s.outfits = check.data);
    },
  ],
  ["GET", /^\/v1\/me\/cottage$/, cottage],
  [
    "PUT",
    /^\/v1\/me\/cottage\/anchors\/([^/]+)$/,
    (s, body, anchorId) => {
      if (!(anchorId in s.anchors))
        fail(404, "ANCHOR_NOT_FOUND", "Unknown cottage slot");
      if (body.itemId !== null) {
        const item = catalogueItem(body.itemId);
        if (!s.items[item.id])
          fail(403, "ITEM_NOT_OWNED", "You don't own that decoration");
        if (
          !item.compatibleAnchorIds.includes(anchorId) ||
          !canPlaceInAnchor(anchorId, item.category)
        )
          fail(400, "VALIDATION_ERROR", "That decoration doesn't fit here");
      }
      s.anchors[anchorId] = body.itemId as string | null;
      s.cottageUpdatedAt = now();
      return cottage(s);
    },
  ],
  [
    "PUT",
    /^\/v1\/me\/cottage\/visit-visibility$/,
    (s, body) => {
      s.visitVisibility = body.visibility === "public" ? "public" : "private";
      return cottage(s);
    },
  ],
  [
    "POST",
    /^\/v1\/me\/cottage\/purchase-preview$/,
    (s, body) => {
      const items = (body.itemIds as string[]).map((id) => {
        const clothing = wardrobeItemByInventoryId(id);
        const listed = clothing ? null : catalogueItem(id);
        return {
          id,
          name: clothing?.name ?? listed!.name,
          price: clothing?.price ?? listed!.snowflakePrice ?? 0,
        };
      });
      const total = items.reduce((sum, item) => sum + item.price, 0);
      const balance = s.balances.snowflakes ?? 0;
      return {
        items,
        total,
        balance,
        remaining: balance - total,
        onChainReceipt: false,
      };
    },
  ],
  [
    "POST",
    /^\/v1\/me\/cottage\/decoration-purchases$/,
    (s, body) => {
      const clothing = wardrobeItemByInventoryId(String(body.itemId));
      const item = clothing
        ? {
            id: String(body.itemId),
            snowflakePrice: clothing.price,
          }
        : catalogueItem(body.itemId);
      if (s.items[item.id])
        fail(409, "ALREADY_OWNED", "You already own this item");
      const needed = Number(
        (item as { requiredLevel?: number }).requiredLevel ?? 0,
      );
      if (needed > 1 && playerLevel(lifetimeSpent(s)).level < needed)
        fail(403, "LEVEL_TOO_LOW", `Reach level ${needed} to buy this`);
      spend(s, "snowflakes", item.snowflakePrice);
      s.lifetimeSpent = lifetimeSpent(s) + item.snowflakePrice;
      s.items[item.id] = (s.items[item.id] ?? 0) + 1;
      return { itemId: item.id, snowflakesBalance: s.balances.snowflakes };
    },
  ],
  ["GET", /^\/v1\/diary\/entries$/, (s) => ({ items: s.diary })],
  [
    "POST",
    /^\/v1\/diary\/entries$/,
    (s, body) => {
      const entry = {
        ...diaryInput(body),
        id: id("diary"),
        createdAt: now(),
        updatedAt: now(),
      };
      s.diary.unshift(entry);
      return entry;
    },
  ],
  [
    "PATCH",
    /^\/v1\/diary\/entries\/([^/]+)$/,
    (s, body, entryId) => {
      const entry =
        s.diary.find((item) => item.id === entryId) ??
        fail(404, "NOT_FOUND", "Diary entry not found");
      return Object.assign(entry, diaryInput(body), { updatedAt: now() });
    },
  ],
  [
    "DELETE",
    /^\/v1\/diary\/entries\/([^/]+)$/,
    (s, _body, entryId) => {
      s.diary = s.diary.filter((entry) => entry.id !== entryId);
      return {};
    },
  ],
  [
    "GET",
    /^\/v1\/wishes$/,
    (s) => ({ items: publicWishes(s).map(publicWish) }),
  ],
  [
    "GET",
    /^\/v1\/wishes\/mine$/,
    (s) => ({
      items: s.wishes
        .filter((wish) => wish.authorId === DEMO_PLAYER_ID)
        .reverse()
        .map(({ id, content, visibility, createdAt }) => ({
          id,
          content,
          visibility,
          createdAt,
        })),
    }),
  ],
  [
    "POST",
    /^\/v1\/wishes$/,
    (s, body) => {
      const content = String(body.content ?? "").trim();
      if (!content) fail(400, "VALIDATION_ERROR", "Write your wish first");
      const wish = {
        id: id("wish"),
        content,
        visibility: body.visibility as "private",
        createdAt: now(),
        updatedAt: now(),
      };
      s.wishes.push({ ...wish, authorId: DEMO_PLAYER_ID });
      return wish;
    },
  ],
  [
    "GET",
    /^\/v1\/community\/feed$/,
    (s) => ({ items: publicWishes(s).map((wish) => feedItem(s, wish.id)) }),
  ],
  [
    "POST",
    /^\/v1\/community\/wishes\/([^/]+)\/support$/,
    (s, body, wishId) => {
      feedItem(s, wishId);
      const support = (s.support[wishId] ??= { count: 0, mine: false });
      if (support.mine !== Boolean(body.supported)) {
        support.mine = Boolean(body.supported);
        support.count += support.mine ? 1 : -1;
      }
      return feedItem(s, wishId);
    },
  ],
  ["POST", /^\/v1\/community\/reports$/, () => ({})],
  ["GET", /^\/v1\/tree\/state$/, treeState],
  [
    "POST",
    /^\/v1\/tree\/contributions$/,
    (s, body) => {
      const resource = "snowflakes" as const;
      const quantity = Number(body.quantity);
      const key = String(body.idempotencyKey);
      if (body.resource !== resource || !(quantity > 0))
        fail(400, "VALIDATION_ERROR", "Choose an amount");
      const deduplicated = s.tree.keys.includes(key);
      if (!deduplicated) {
        spend(s, resource, quantity);
        s.tree.keys.push(key);
        s.tree.count += 1;
        s.tree.mine += 1;
      }
      return {
        contributionId: id("contribution"),
        playerId: DEMO_PLAYER_ID,
        resource,
        quantity,
        deduplicated,
        treeState: treeState(s),
        balances: balances(s),
        unlockedAchievements: [],
      };
    },
  ],
  ["GET", /^\/v1\/leaderboards$/, leaderboard],
  ["GET", /^\/v1\/community\/level$/, treeState],
  ["GET", /^\/v1\/me\/level$/, (s) => playerLevel(lifetimeSpent(s))],
  [
    "GET",
    /^\/v1\/achievements\/me$/,
    (s) => ({ achievements: achievements(s) }),
  ],
  [
    "GET",
    /^\/v1\/catalogue$/,
    () => ({
      items: AUTHORITATIVE_MARKET_CATALOGUE,
      snowflakeRateWei: snowflakesToWei(1),
      chainId: POLYGON_AMOY_CHAIN_ID,
      pricingNote: "Demo prices. No real POL is ever spent.",
      purchaseEnabled: true,
    }),
  ],
  ["GET", /^\/v1\/wallet\/status$/, walletStatus],
  [
    "POST",
    /^\/v1\/wallet\/siwe\/nonce$/,
    () => ({
      nonce: "demo-nonce",
      domain: "localhost",
      uri: "http://localhost",
      chainId: POLYGON_AMOY_CHAIN_ID,
      statement: "Demo wallet verification (simulated).",
      issuedAt: now(),
      expiresAt: new Date(Date.now() + 600_000).toISOString(),
      message: "FROSTBOUND demo wallet verification (simulated).",
    }),
  ],
  [
    "POST",
    /^\/v1\/wallet\/siwe\/verify$/,
    (s) => {
      s.walletVerified = true;
      return walletStatus(s);
    },
  ],
  [
    "POST",
    /^\/v1\/purchase-quotes$/,
    (s, body) => {
      const item = catalogueItem(body.itemId);
      const quote = {
        id: id("quote"),
        playerId: DEMO_PLAYER_ID,
        itemId: item.id,
        amountWei: item.priceWei,
        recipientAddress: ROUTER_ADDRESS,
        walletAddress: DEMO_WALLET_ADDRESS,
        chainId: POLYGON_AMOY_CHAIN_ID,
        paymentReference: randomHash(),
        snowflakePrice: item.snowflakePrice,
        estimatedGasWei: "0",
        status: "open" as const,
        createdAt: now(),
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      };
      s.quotes[quote.id] = quote;
      return quote;
    },
  ],
  [
    "POST",
    /^\/v1\/wallet\/sponsored-purchase$/,
    (s, body) => {
      const quote = openQuote(s, body.quoteId);
      return {
        purpose: "purchase_quote",
        quoteId: quote.id,
        walletAddress: DEMO_WALLET_ADDRESS,
        to: ROUTER_ADDRESS,
        data: "0x",
        valueWei: quote.amountWei,
        chainId: POLYGON_AMOY_CHAIN_ID,
        expiresAt: quote.expiresAt,
      };
    },
  ],
  [
    "POST",
    /^\/v1\/purchases\/submit-hash$/,
    (s, body) => {
      const quote = openQuote(s, body.quoteId);
      const item = catalogueItem(quote.itemId);
      const left = BigInt(s.walletWei) - BigInt(quote.amountWei);
      if (left < 0n)
        fail(409, "INSUFFICIENT_BALANCE", "Not enough demo POL for this item");
      s.walletWei = left.toString();
      s.items[item.id] = (s.items[item.id] ?? 0) + 1;
      quote.status = "fulfilled";
      const hash = String(body.transactionHash);
      s.transactions.unshift({
        hash,
        chainId: POLYGON_AMOY_CHAIN_ID,
        status: "confirmed",
        fulfillmentState: "fulfilled",
        blockNumber: (s.transactions[0]?.blockNumber ?? 15_200_000) + 1,
        blockHash: randomHash(),
        blockTimestamp: now(),
        from: DEMO_WALLET_ADDRESS,
        to: ROUTER_ADDRESS,
        valueWei: quote.amountWei,
        gasUsed: "0",
        effectiveGasPriceWei: "0",
        gasFeeWei: "0",
        purpose: "purchase",
        playerId: DEMO_PLAYER_ID,
        itemName: item.name,
        createdAt: now(),
        updatedAt: now(),
        explorerUrl: `https://amoy.polygonscan.com/tx/${hash}`,
      });
      return { status: "FULFILLED", quoteId: quote.id };
    },
  ],
  [
    "GET",
    /^\/v1\/observatory\/feed$/,
    // The demo has no blockchain, so it never shows transactions.
    () => ({ items: [], nextCursor: null, available: false, recording: false }),
  ],
  ["GET", /^\/v1\/kitchen$/, kitchen],
  [
    "POST",
    /^\/v1\/kitchen\/contributions$/,
    (s, body) => {
      const key = String(body.idempotencyKey);
      if (!s.kitchen.keys.includes(key)) {
        spend(s, "snowflakes", 1);
        s.kitchen.keys.push(key);
        s.kitchen.total += 1;
        s.kitchen.mine += 1;
      }
      return kitchen(s);
    },
  ],
  ["GET", /^\/v1\/post-office\/messages$/, (s) => ({ items: s.messages })],
  [
    "POST",
    /^\/v1\/post-office\/messages$/,
    (s, body) => {
      const message = {
        id: id("msg"),
        senderPlayerId: DEMO_PLAYER_ID,
        recipientPlayerId: String(body.recipientPlayerId),
        content: String(body.content),
        giftTokens: 0 as const,
        createdAt: now(),
      };
      s.messages.unshift(message);
      return message;
    },
  ],
  ["POST", /^\/v1\/post-office\/messages\/([^/]+)\/report$/, () => ({})],
  ["GET", /^\/v1\/post-office\/blocks$/, (s) => ({ items: s.blocks })],
  [
    "POST",
    /^\/v1\/post-office\/blocks$/,
    (s, body) => {
      s.blocks = [...new Set([...s.blocks, String(body.playerId)])];
      return { items: s.blocks };
    },
  ],
  [
    "DELETE",
    /^\/v1\/post-office\/blocks\/([^/]+)$/,
    (s, _body, playerId) => {
      s.blocks = s.blocks.filter((entry) => entry !== playerId);
      return { items: s.blocks };
    },
  ],
  [
    "GET",
    /^\/v1\/wallet\/overview$/,
    () => ({
      address: null,
      chainId: 80002,
      network: "unconfigured",
      balanceWei: null,
      funding: {
        enabled: false,
        amountWei: "50000000000000000",
        canClaim: false,
        reason: "Demo mode never moves real test funds.",
        claim: null,
      },
    }),
  ],
  ["GET", /^\/v1\/secret-santa\/me$/, santa],
  [
    "POST",
    /^\/v1\/secret-santa\/join$/,
    (s) => {
      s.santaOptIn = true;
      return santa(s);
    },
  ],
  [
    "POST",
    /^\/v1\/secret-santa\/leave$/,
    (s) => {
      s.santaOptIn = false;
      s.santaMessages = [];
      return santa(s);
    },
  ],
  ["GET", /^\/v1\/secret-santa\/messages$/, santaMessages],
  [
    "POST",
    /^\/v1\/secret-santa\/messages$/,
    (s, body) => {
      const message = {
        id: `demo-santa-${s.santaMessages.length + 1}`,
        mine: true,
        content: String(body.content ?? "").slice(0, 500),
        createdAt: new Date().toISOString(),
      };
      const first = !s.santaMessages.some((m) => m.mine);
      s.santaMessages.push(message);
      return {
        message: {
          ...message,
          removed: false,
          sender: { displayName: "You", avatarId: "avatar_01" },
        },
        first,
      };
    },
  ],
  [
    "GET",
    /^\/v1\/visitors\/cottages\/([^/]+)$/,
    (s, _body, playerId) => {
      const own = playerId === DEMO_PLAYER_ID;
      const neighbour = NEIGHBOURS.find(([entry]) => entry === playerId);
      if (!neighbour && !(own && s.visitVisibility === "public"))
        fail(404, "COTTAGE_NOT_VISIBLE", "That cottage isn't open to visitors");
      return {
        player: {
          id: playerId,
          displayNameOrAlias: neighbour?.[1] ?? s.player.displayName,
          avatarId: neighbour?.[2] ?? s.player.avatarId,
          publicAchievements: [],
          publicContributionSummary: 0,
          publicVisibility: true,
          updatedAt: s.player.updatedAt,
        },
        cottage: {
          ...cottage(s),
          ...(own
            ? {}
            : {
                cottageId: `cottage-${playerId}`,
                visitVisibility: "public",
                anchors: {
                  ...s.anchors,
                  cottage_door_wreath: "pine_wreath",
                },
              }),
        },
      };
    },
  ],
  [
    "GET",
    /^\/v1\/admin\//,
    () => fail(403, "STAFF_ROLE_REQUIRED", "Staff access required"),
  ],
];

function updateProfile(state: DemoState, body: Body) {
  if (body.displayName !== undefined) {
    const name = validateDisplayName(body.displayName);
    if (!name.ok) fail(400, "VALIDATION_ERROR", name.message);
    else state.player.displayName = name.value;
  }
  if (isAllowedAvatarId(body.avatarId)) state.player.avatarId = body.avatarId;
  state.player.updatedAt = now();
  return { player: state.player, onboardingComplete: true };
}

function diaryInput(body: Body) {
  const title = String(body.title ?? "").trim();
  if (!title) fail(400, "VALIDATION_ERROR", "Give your entry a title");
  return {
    title,
    content: String(body.content ?? ""),
    status: body.status === "draft" ? ("draft" as const) : ("saved" as const),
  };
}

function openQuote(state: DemoState, quoteId: unknown) {
  const quote = state.quotes[String(quoteId)];
  if (!quote || quote.status !== "open")
    fail(409, "QUOTE_NOT_OPEN", "That quote is no longer open");
  return quote!;
}

const json = (status: number, payload: unknown) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });

export function createDemoFetch(store: DemoStore): typeof fetch {
  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = (init.method ?? "GET").toUpperCase();
    const requestId = id("demo");
    try {
      for (const [verb, pattern, handler] of ROUTES) {
        const match = verb === method && pattern.exec(url.pathname);
        if (!match) continue;
        const body = init.body ? (JSON.parse(String(init.body)) as Body) : {};
        const data = store.update((state) => {
          rollDay(state);
          return handler(state, body, decodeURIComponent(match[1] ?? ""));
        });
        return json(200, { data, requestId });
      }
      // Unknown routes fail here. Nothing is ever forwarded to a real server.
      return fail(404, "NOT_FOUND", "Not available in Demo Mode");
    } catch (error) {
      if (!(error instanceof DemoError)) throw error;
      return json(error.status, {
        error: { code: error.code, message: error.message },
        requestId,
      });
    }
  };
}
