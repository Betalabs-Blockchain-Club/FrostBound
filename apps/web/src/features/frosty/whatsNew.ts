/**
 * Frosty's "what's new" note. Edit this for each release: raising `version`
 * makes the greeting pop up again once for every player and puts a new dot
 * on the home-screen mail button until they have read it.
 */
export const WHATS_NEW = {
  version: "2026-12-29",
  title: "What's new in the village",
  items: [
    "The village now grows from every Snowflake spent, added together: stages at 3,000, 8,000 and 18,000.",
    "The Hall of Fame lists every villager. Press Show more, and copy any Player ID.",
    "Village progress never goes backwards, whoever joins, leaves or is refunded.",
    "Places unlock as the village grows, and the guide shows which are still closed.",
    "On a phone, turn it sideways and steer with the joystick.",
  ],
  wish: "Wishing you a cozy, sparkling winter ahead. I'll keep the cocoa warm for you!",
} as const;

export const NEWS_EVENT = "frostbound:news-seen";

const seenKey = (playerId: string) => `frostbound.frosty.news.v1.${playerId}`;
const progressKey = (playerId: string) =>
  `frostbound.frosty.news.progress.v1.${playerId}`;

/** A snapshot of how the player and the village are doing. */
export interface NewsProgress {
  level: number;
  title: string;
  stageName: string;
  communityLevel: number;
  nextStageAt: number | null;
}

export function hasSeenNews(playerId: string): boolean {
  try {
    return window.localStorage.getItem(seenKey(playerId)) === WHATS_NEW.version;
  } catch {
    return false;
  }
}

export function markNewsSeen(playerId: string): void {
  try {
    window.localStorage.setItem(seenKey(playerId), WHATS_NEW.version);
  } catch {
    // Storage blocked: the note is simply offered again next visit.
  }
  window.dispatchEvent(new Event(NEWS_EVENT));
}

export function loadNewsProgress(playerId: string): NewsProgress | null {
  try {
    const raw = window.localStorage.getItem(progressKey(playerId));
    return raw ? (JSON.parse(raw) as NewsProgress) : null;
  } catch {
    return null;
  }
}

export function saveNewsProgress(
  playerId: string,
  progress: NewsProgress,
): void {
  try {
    window.localStorage.setItem(
      progressKey(playerId),
      JSON.stringify(progress),
    );
  } catch {
    // Not remembered; the letter just leaves the progress line out.
  }
}
