import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrostyMailButton, FrostyNewsDialogue } from "./FrostyNews.js";
import {
  WHATS_NEW,
  hasSeenNews,
  loadNewsProgress,
  markNewsSeen,
  saveNewsProgress,
} from "./whatsNew.js";

function fakeWindow() {
  const store = new Map<string, string>();
  const listeners: (() => void)[] = [];
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    },
    dispatchEvent: () => {
      listeners.forEach((l) => l());
      return true;
    },
    addEventListener: (_: string, l: () => void) => listeners.push(l),
    removeEventListener: () => undefined,
  });
  return store;
}

describe("Frosty's note", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = fakeWindow();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("is unread until the player has read this version", () => {
    expect(hasSeenNews("p1")).toBe(false);
    markNewsSeen("p1");
    expect(hasSeenNews("p1")).toBe(true);
    expect(hasSeenNews("p2")).toBe(false);
  });

  it("comes back for everyone when the version is raised", () => {
    store.set("frostbound.frosty.news.v1.p1", "an-older-version");
    expect(hasSeenNews("p1")).toBe(false);
    store.set("frostbound.frosty.news.v1.p1", WHATS_NEW.version);
    expect(hasSeenNews("p1")).toBe(true);
  });

  it("remembers the last progress for the letter", () => {
    expect(loadNewsProgress("p1")).toBeNull();
    const progress = {
      level: 3,
      title: "Helper",
      stageName: "Festive",
      communityLevel: 5000,
      nextStageAt: 8000,
    };
    saveNewsProgress("p1", progress);
    expect(loadNewsProgress("p1")).toEqual(progress);
  });

  it("shows a red dot on the mail button only while unread", () => {
    const unread = renderToStaticMarkup(
      <FrostyMailButton playerId="p1" onNavigate={() => undefined} />,
    );
    expect(unread).toContain("fb-news-bell__dot");
    expect(unread).toContain("new, unread");
    markNewsSeen("p1");
    const read = renderToStaticMarkup(
      <FrostyMailButton playerId="p1" onNavigate={() => undefined} />,
    );
    expect(read).not.toContain("fb-news-bell__dot");
  });
});

describe("FrostyNewsDialogue", () => {
  it("greets, shows personal progress, the news and a wish", () => {
    const html = renderToStaticMarkup(
      <FrostyNewsDialogue
        name="Ada"
        progress={{
          level: 3,
          title: "Helper",
          stageName: "Festive",
          communityLevel: 5000,
          nextStageAt: 8000,
        }}
      />,
    );
    expect(html).toContain("Hello, Ada!");
    expect(html).toContain("level 3");
    expect(html).toContain("Festive");
    expect(html).toContain("only 3,000 more Snowflakes spent");
    for (const item of WHATS_NEW.items)
      expect(html).toContain(item.slice(0, 20));
    expect(html).toContain(WHATS_NEW.wish.slice(0, 20));
  });

  it("still reads well before the progress has loaded", () => {
    const html = renderToStaticMarkup(<FrostyNewsDialogue progress={null} />);
    expect(html).toContain("Hello!");
    expect(html).not.toContain("fb-news__progress");
  });
});
