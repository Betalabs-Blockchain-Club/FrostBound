import { useEffect, useState, type ReactNode } from "react";
import {
  COMMUNITY_STAGE_RULES,
  type PlayerLevel,
  type TreeState,
} from "@frostbound/contracts";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import type { SessionController } from "../../session/sessionController.js";
import { DialogueButton, FrostyDialogue } from "./FrostyDialogue.js";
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
import "./frosty.css";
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

/**
 * What is new, how the player and the village are doing, and a wish: on the
 * same parchment as every other conversation with Frosty. A modal greeting,
 * or an inline letter on the Post Office page.
 */
export function FrostyNewsDialogue({
  name,
  progress,
  modal = false,
  actions,
  corner,
  onEscape,
}: {
  name?: string | undefined;
  progress: NewsProgress | null;
  modal?: boolean;
  actions?: ReactNode;
  /** A small control at the top corner, reachable without scrolling. */
  corner?: ReactNode;
  onEscape?: () => void;
}) {
  const toNext =
    progress &&
    progress.nextStageAt !== null &&
    Number.isFinite(progress.nextStageAt)
      ? Math.max(0, progress.nextStageAt - progress.communityLevel)
      : null;
  return (
    <FrostyDialogue
      label={modal ? "Frosty says hello!" : "A letter from Frosty"}
      mood="welcoming"
      variant="instructional"
      modal={modal}
      className={modal ? "" : "fb-fd--inline"}
      eyebrow={modal ? "A warm welcome" : "From Frosty, always here"}
      title={modal ? "Frosty says hello!" : "A warm hello from Frosty"}
      lead={`Hello${name ? `, ${name}` : ""}! It is so lovely to see you in the village again.`}
      items={WHATS_NEW.items}
      secondary={<p className="fb-news__wish">{WHATS_NEW.wish}</p>}
      actions={actions}
      corner={corner}
      {...(onEscape ? { onEscape } : {})}
    >
      {progress && (
        <p className="fb-news__progress">
          You are <strong>level {progress.level}</strong> ({progress.title}).
          The village is in its <strong>{progress.stageName}</strong> stage
          {toNext === null
            ? ", the grandest of all!"
            : `, only ${toNext.toLocaleString()} more Snowflakes spent together to the next.`}
        </p>
      )}
      <p className="fb-news__heading">
        <strong>{WHATS_NEW.title}</strong>
      </p>
    </FrostyDialogue>
  );
}

/** Frosty's letter, pinned at the top of the Post Office. Reading it clears the dot. */
export function FrostyLetter({ playerId }: { playerId: string }) {
  const [progress] = useState(() => loadNewsProgress(playerId));
  useEffect(() => markNewsSeen(playerId), [playerId]);
  return <FrostyNewsDialogue progress={progress} />;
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
    <div className="fb-news-stage">
      <div className="fb-frosty-stage__backdrop" aria-hidden="true" />
      <FrostyNewsDialogue
        name={playerName}
        progress={progress}
        modal
        onEscape={close}
        corner={
          <button type="button" onClick={close}>
            Close
          </button>
        }
        actions={
          <>
            <DialogueButton onClick={close}>Thank you, Frosty!</DialogueButton>
            <DialogueButton
              primary
              onClick={() => {
                close();
                onOpenLetter();
              }}
            >
              Keep this letter
            </DialogueButton>
          </>
        }
      />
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
