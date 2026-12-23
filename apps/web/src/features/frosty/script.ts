import type { FrostyMood } from "./FrostyArt.js";
import type { VillageLocationId } from "../village3d/locations.js";

/** Every line Frosty can say. Predefined content only: no model, no API. */

export interface TourStep {
  id: string;
  title: string;
  text: string;
  /** Show directions to this village location. */
  target?: VillageLocationId;
  /** The step celebrates once the player has walked a few metres. */
  walk?: boolean;
  mood: FrostyMood;
  /** An optional question the player can ask before moving on. */
  aside?: { choice: string; reply: string; mood: FrostyMood };
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "welcome",
    mood: "welcoming",
    aside: {
      choice: "Who are you, exactly?",
      reply:
        "I'm Frosty! Three snowballs, one very warm scarf, and more village gossip than I should admit to.",
      mood: "celebrating",
    },
    title: "Hi, I'm Frosty!",
    text: "Welcome to FROSTBOUND. I look after the village, and I'd love to show you around. It only takes a minute.",
  },
  {
    id: "move",
    mood: "explaining",
    title: "Stretch your legs",
    text: "Walk with W A S D or the arrow keys. On a phone, use the round joystick. Try a few steps!",
    walk: true,
  },
  {
    id: "look",
    mood: "explaining",
    title: "Look around",
    text: "Drag to turn the view, and scroll or pinch to zoom in and out.",
  },
  {
    id: "hotspots",
    mood: "surprised",
    aside: {
      choice: "What happens inside?",
      reply:
        "Each place opens its own cosy little scene. Come back out any time with Back to Village.",
      mood: "explaining",
    },
    title: "Follow the sparkles",
    text: "Each ✦ marker is a place you can use. Tap it, or walk up to it and press E.",
  },
  {
    id: "snowflakes",
    mood: "surprised",
    aside: {
      choice: "What are they for?",
      reply:
        "Spend them in the village shops to raise your level, or give one to the Common Tree.",
      mood: "surprised",
    },
    title: "Snowflakes",
    text: "The ❄ counter at the top shows your snowflakes. You earn them only by completing each place's daily quests.",
  },
  {
    id: "quests",
    mood: "explaining",
    title: "Activities and quests",
    text: "The reindeer stable keeps the quest board. Follow my arrow there.",
    target: "reindeer-stable",
  },
  {
    id: "tree",
    mood: "welcoming",
    aside: {
      choice: "Why does the tree matter?",
      reply:
        "It belongs to everyone. As offerings add up, the whole village watches it change.",
      mood: "celebrating",
    },
    title: "The Common Tree",
    text: "Offer what you earn to the shared tree. Every offering helps the whole village light it up.",
    target: "common-tree",
  },
  {
    id: "cottage",
    mood: "surprised",
    title: "Your cottage",
    text: "That porch cottage is yours. Decorate it with the things in your inventory.",
    target: "your-cottage",
  },
  {
    id: "done",
    mood: "celebrating",
    title: "You're all set!",
    text: "The Village guide menu at the top jumps straight to any place. Tap me whenever you have a question.",
  },
];

export interface Topic {
  question: string;
  answer: string;
  /** Offers directions to this location. */
  target?: VillageLocationId;
  mood?: FrostyMood;
  followUps?: readonly TopicId[];
}

const topics = <T extends Record<string, Omit<Topic, "followUps">>>(value: T) =>
  value;

const TOPIC_TEXT = topics({
  start: {
    question: "What should I do first?",
    answer:
      "Claim a free activity at the quest board, then offer what you earn to the Common Tree.",
    target: "reindeer-stable",
  },
  move: {
    question: "How do I move around?",
    answer:
      "W A S D or the arrow keys walk, dragging turns the view and scrolling or pinching zooms. Phones get a joystick.",
  },
  hotspots: {
    question: "What are the ✦ markers?",
    answer:
      "Places you can use. Tap one, or walk close and press E. Press Esc to close a panel, then Back to Village to return.",
  },
  snowflakes: {
    mood: "surprised",
    question: "What are snowflakes for?",
    answer:
      "Snowflakes come only from daily quests. Spending them in the shops raises your level.",
    target: "common-tree",
  },
  quests: {
    question: "Where are the quests?",
    answer:
      "Visit a place: each has three quests of its own, new at midnight IST.",
    target: "reindeer-stable",
  },
  tree: {
    question: "What is the Common Tree?",
    answer:
      "One tree for the whole village. Offerings add up to milestones that change how it looks.",
    target: "common-tree",
  },
  cottage: {
    question: "How do I decorate my cottage?",
    answer:
      "Open your cottage and put owned items into its fixed decoration slots.",
    target: "your-cottage",
  },
  inventory: {
    question: "Where are my things?",
    answer: "Your items are on the storage shelf in the elves' workshop.",
    target: "inventory-shelf",
  },
  wishes: {
    question: "How do wishes work?",
    answer:
      "Make a wish at the well. Private wishes are just for you; public ones can appear on the notice board.",
    target: "village-well",
  },
  diary: {
    question: "Who can read my diary?",
    answer: "Your diary is private to you. It lives at the little diary post.",
    target: "diary-post",
  },
  market: {
    question: "Can I buy things?",
    answer:
      "The shops show the seasonal catalogue. Buying is only available when the event switches it on, and you never need it to take part.",
    target: "candy-shop",
  },
  account: {
    question: "Where is my account and wallet?",
    answer: "At Santa's workshop, the big house with the clock.",
    target: "santas-workshop",
  },
  profile: {
    question: "Can I change my look?",
    answer: "Visit the dress-up snowman to change your name and avatar.",
    target: "dress-up-snowman",
  },
});

export type TopicId = keyof typeof TOPIC_TEXT;

const FOLLOW_UPS: Record<TopicId, readonly TopicId[]> = {
  start: ["quests", "snowflakes", "tree"],
  move: ["hotspots", "start"],
  hotspots: ["move", "start"],
  snowflakes: ["quests", "tree"],
  quests: ["snowflakes", "tree"],
  tree: ["snowflakes", "quests"],
  cottage: ["inventory", "market"],
  inventory: ["cottage", "market"],
  wishes: ["diary", "tree"],
  diary: ["wishes", "cottage"],
  market: ["inventory", "snowflakes"],
  account: ["profile", "market"],
  profile: ["account", "cottage"],
};

export const TOPICS = Object.fromEntries(
  Object.entries(TOPIC_TEXT).map(([id, value]) => [
    id,
    { ...value, followUps: FOLLOW_UPS[id as TopicId] },
  ]),
) as Record<TopicId, Topic>;

const DEFAULT_TOPICS: readonly TopicId[] = [
  "start",
  "move",
  "snowflakes",
  "quests",
];

/** What Frosty suggests while the player is looking at a feature. */
const CONTEXT_TOPICS: Readonly<Record<string, readonly TopicId[]>> = {
  "/activities": ["quests", "snowflakes", "tree"],
  "/reindeer-stable": ["quests", "snowflakes", "tree"],
  "/tree": ["tree", "snowflakes", "quests"],
  "/market": ["market", "inventory"],
  "/cottage": ["cottage", "inventory"],
  "/inventory": ["inventory", "cottage"],
  "/diary": ["diary", "wishes"],
  "/wishes": ["wishes", "diary"],
  "/community": ["wishes", "tree"],
  "/leaderboard": ["snowflakes", "quests"],
  "/profile": ["profile", "account"],
};

export function contextTopics(path: string): readonly TopicId[] {
  return CONTEXT_TOPICS[path] ?? DEFAULT_TOPICS;
}
