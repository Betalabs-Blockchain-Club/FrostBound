import { useEffect, useState } from "react";
import {
  COMMUNITY_STAGE_RULES,
  type PlayerLevel,
  type TreeState,
} from "@frostbound/contracts";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import type { SessionController } from "../../session/sessionController.js";
import { portraitFor } from "./portraits.js";
import { loadOnboarding } from "./progress.js";
import {
  NEWS_EVENT,
  WHATS_NEW,
  hasSeenNews,
  loadNewsProgress,
  markNewsSeen,
  saveNewsProgress,
  type NewsProgress,
} from "./whatsNew.js";
import "./news.css";

/** True while the player has not yet read the current note from Frosty. */
export function useUnreadNews(playerId: string | undefined): boolean {
  const [unread, setUnread] = useState(
    () => Boolean(playerId) && !hasSeenNews(playerId!),
  );
  useEffect(() => {
    if (!playerId) return;
    const refresh = () => setUnread(!hasSeenNews(playerId));
    refresh();
    window.addEventListener(NEWS_EVENT, refresh);
    return () => window.removeEventListener(NEWS_EVENT, refresh);
  }, [playerId]);
  return unread;
}

/** What is new, and how the player and the village are doing. */
export function FrostyNewsBody({
  name,
  progress,
}: {
  name?: string | undefined;
  progress: NewsProgress | null;
}) {
  const toNext =
    progress &&
    progress.nextStageAt !== null &&
    Number.isFinite(progress.nextStageAt)
      ? Math.max(0, progress.nextStageAt - progress.communityLevel)
      : null;
  return (
    <div className="fb-news">
      <p>
        Hello{name ? `, ${name}` : ""}! It is so lovely to see you in the
        village again.
      </p>
      {progress && (
        <p className="fb-news__progress">
          You are <strong>level {progress.level}</strong> ({progress.title}).
          The village is in its <strong>{progress.stageName}</strong> stage
          {toNext === null
            ? ", the grandest of all!"
            : `, only ${toNext} more level-up${toNext === 1 ? "" : "s"} to the next.`}
        </p>
      )}
      <h3>{WHATS_NEW.title}</h3>
      <ul>
        {WHATS_NEW.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="fb-news__wish">{WHATS_NEW.wish}</p>
    </div>
  );
}

/** Frosty's letter, pinned at the top of the Post Office. Reading it clears the dot. */
export function FrostyLetter({ playerId }: { playerId: string }) {
  const [progress] = useState(() => loadNewsProgress(playerId));
  useEffect(() => markNewsSeen(playerId), [playerId]);
  return (
    <article className="fb-news-letter" aria-label="A letter from Frosty">
      <p className="fb-eyebrow">From Frosty, always here</p>
      <h2>A warm hello from Frosty</h2>
      <FrostyNewsBody progress={progress} />
    </article>
  );
}

/** Warm pop-up on the first open after each new note. */
export function FrostyGreeting({
  controller,
  playerId,
  playerName,
  onOpenLetter,
}: {
  controller: SessionController;
  playerId: string;
  playerName: string;
  onOpenLetter: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [progress, setProgress] = useState(() => loadNewsProgress(playerId));

  useEffect(() => {
    let live = true;
    // New villagers get Frosty's tour first, so the greeting waits for them.
    if (!hasSeenNews(playerId) && loadOnboarding(playerId) !== null)
      setOpen(true);
    const request = createAuthenticatedApiRequest({
      getToken: (forceRefresh) => controller.getAccessToken(forceRefresh),
    });
    void Promise.all([
      request<PlayerLevel>("/v1/me/level"),
      request<TreeState>("/v1/community/level"),
    ])
      .then(([mine, village]) => {
        // Only trust a complete answer; otherwise the line is simply left out.
        if (
          !live ||
          !Number.isFinite(mine?.level) ||
          typeof mine?.title !== "string" ||
          !Number.isFinite(village?.currentStage) ||
          !Number.isFinite(village?.communityLevel)
        )
          return;
        const next: NewsProgress = {
          level: mine.level,
          title: mine.title,
          stageName:
            COMMUNITY_STAGE_RULES.stages[village.currentStage - 1]?.name ??
            "Dormant",
          communityLevel: village.communityLevel,
          nextStageAt: Number.isFinite(village.nextStageAt)
            ? village.nextStageAt
            : null,
        };
        saveNewsProgress(playerId, next);
        setProgress(next);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [controller, playerId]);

  if (!open) return null;
  const close = () => {
    markNewsSeen(playerId);
    setOpen(false);
  };
  return (
    <div
      className="fb-news-popup"
      role="dialog"
      aria-modal="true"
      aria-labelledby="fb-news-title"
    >
      <div className="fb-news-popup__card">
        <img
          className="fb-news-popup__frosty"
          src={portraitFor("welcoming")}
          alt=""
        />
        <h2 id="fb-news-title">Frosty says hello!</h2>
        <FrostyNewsBody name={playerName} progress={progress} />
        <div className="fb-news-popup__actions">
          <button type="button" autoFocus onClick={close}>
            Thank you, Frosty!
          </button>
          <button
            type="button"
            onClick={() => {
              close();
              onOpenLetter();
            }}
          >
            Keep this letter
          </button>
        </div>
      </div>
    </div>
  );
}

/** Home-screen mail button; the dot shows while Frosty's note is unread. */
export function FrostyMailButton({
  playerId,
  onNavigate,
}: {
  playerId: string | undefined;
  onNavigate: (path: string) => void;
}) {
  const unread = useUnreadNews(playerId);
  return (
    <button
      type="button"
      className="fb-news-bell"
      aria-label={
        unread ? "Letter from Frosty: new, unread" : "Letter from Frosty"
      }
      onClick={() => onNavigate("/post-office")}
    >
      <span aria-hidden="true">✉</span>
      {unread && <span className="fb-news-bell__dot" aria-hidden="true" />}
    </button>
  );
}
