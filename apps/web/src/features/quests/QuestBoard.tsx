import { useCallback, useEffect, useRef, useState } from "react";
import { isPhoneNow } from "../village3d/mobileLayout.js";
import { Honeypot } from "./Honeypot.js";
import type {
  DailyQuest,
  DailyQuestBoard,
  QuestLocality,
  QuestProgress,
} from "@frostbound/contracts";
import type { ActivitiesApi } from "../activities/api.js";
import type { QuestApi } from "./api.js";
import { MiniGame } from "./games.js";
import { useExclusivePanel } from "../app/exclusivePanel.js";
import { LOCALITY_NAMES } from "./localities.js";
import "./quests.css";

const message = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong.";

const STORY_STEPS: Record<string, string> = {
  cottage_first_visit: "Step inside your cottage",
  village_welcome_tour: "Meet Frosty at the square",
};

/** The main storyline, kept apart from the dailies; lives in the cottage. */
function Story({
  api,
  onRewarded,
}: {
  api: ActivitiesApi;
  onRewarded: () => void;
}) {
  const [story, setStory] = useState<QuestProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => {
    api.getTodayQuests().then(
      ({ quests }) =>
        setStory(
          quests.find((q) => q.quest.id === "quest_welcome_settler") ?? null,
        ),
      () => setStory(null),
    );
  }, [api]);
  useEffect(load, [load]);
  // Opening a step asks for its ticket now, so a claim never has to wait.
  useEffect(() => {
    for (const id of story?.remainingActivityIds ?? []) void api.openCard?.(id);
  }, [api, story]);
  if (!story || !story.remainingActivityIds.length) return null;
  return (
    <section className="fb-quest__story" aria-label="Story quest">
      <Honeypot onTrip={() => void api.tripwire?.().catch(() => undefined)} />
      <h3>Story · {story.quest.title}</h3>
      {story.quest.requiredActivityIds.map((id) => (
        <button
          key={id}
          type="button"
          disabled={busy || story.completedActivityIds.includes(id)}
          onClick={() => {
            setBusy(true);
            void api
              .completeActivity(id, `story-${id}-${Date.now()}`)
              .then(onRewarded)
              .finally(() => {
                setBusy(false);
                load();
              });
          }}
        >
          {story.completedActivityIds.includes(id) ? "✓ " : ""}
          {STORY_STEPS[id] ?? id}
        </button>
      ))}
    </section>
  );
}

function Player({
  api,
  quest,
  onClose,
  onDone,
}: {
  api: QuestApi;
  quest: DailyQuest;
  onClose: () => void;
  onDone: () => void;
}) {
  const [status, setStatus] = useState<"playing" | "checking" | "won">(
    "playing",
  );
  const [error, setError] = useState<string | null>(null);
  return (
    <div
      className="fb-quest__dialog"
      role="dialog"
      aria-modal="true"
      aria-label={quest.title}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.stopPropagation();
        onClose();
      }}
    >
      <div className="fb-quest__sheet">
        <header>
          <h3>{quest.title}</h3>
          <button type="button" autoFocus onClick={onClose}>
            Close
          </button>
        </header>
        <p>{quest.objective}</p>
        {status === "won" ? (
          <p className="fb-quest__won" role="status">
            Quest complete! {rewardText(quest)}
          </p>
        ) : (
          <MiniGame
            play={quest.play}
            onSubmit={(answer) => {
              if (status !== "playing") return;
              setStatus("checking");
              setError(null);
              api.complete(quest.id, answer).then(
                () => {
                  setStatus("won");
                  onDone();
                },
                (reason) => {
                  setStatus("playing");
                  setError(message(reason));
                },
              );
            }}
          />
        )}
        {error && <p role="alert">{error}</p>}
      </div>
    </div>
  );
}

const rewardText = ({ reward }: DailyQuest) =>
  [...reward.resources.map((r) => `+❄️ ${r.quantity} Snowflakes`)].join(" · ");

/** Today's three quests for the place being visited. */
export function QuestBoard({
  api,
  locality,
  storyApi,
  onRewarded,
}: {
  api: QuestApi;
  locality: QuestLocality;
  storyApi?: ActivitiesApi | undefined;
  onRewarded: () => void;
}) {
  const [board, setBoard] = useState<DailyQuestBoard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState<DailyQuest | null>(null);
  const load = useCallback(() => {
    api.board(locality).then(
      (next) => {
        setBoard(next);
        setError(null);
      },
      (reason) => setError(message(reason)),
    );
  }, [api, locality]);
  useEffect(load, [load]);
  useEffect(() => {
    if (playing) void api.openCard?.(playing.id);
  }, [api, playing]);
  // Roll over at midnight IST without a reload.
  useEffect(() => {
    if (!board) return;
    const wait = Date.parse(board.resetsAt) - Date.now();
    if (wait <= 0) return;
    const timer = setTimeout(load, wait + 1000);
    return () => clearTimeout(timer);
  }, [board, load]);

  // One panel open at a time: opening this one closes the others, a press
  // elsewhere or Escape puts it away. A quest being played keeps it open.
  const root = useRef<HTMLElement>(null);
  const { open, toggle } = useExclusivePanel("quests", {
    ref: root,
    defaultOpen:
      typeof window !== "undefined" && window.innerWidth > 760 && !isPhoneNow(),
    keepOpen: Boolean(playing),
  });

  const done = board?.quests.filter((q) => q.completed).length ?? 0;
  return (
    <aside
      ref={root}
      className="fb-quest"
      aria-label={`${LOCALITY_NAMES[locality]} quests`}
    >
      <button
        type="button"
        className="fb-quest__toggle"
        aria-expanded={open}
        onClick={toggle}
      >
        {LOCALITY_NAMES[locality]} quests
        {board ? ` · ${done}/${board.quests.length}` : ""}
      </button>
      {open && (
        <div className="fb-quest__body">
          {error && (
            <p role="alert">
              {error}{" "}
              <button type="button" onClick={load}>
                Retry
              </button>
            </p>
          )}
          {!board && !error && <p>Fetching today's quests…</p>}
          {board?.shortage && <p>{board.shortage}</p>}
          <Honeypot
            onTrip={() => void api.tripwire?.().catch(() => undefined)}
          />
          <ul>
            {board?.quests.map((quest) => (
              <li key={quest.id}>
                <button
                  type="button"
                  data-quest={quest.id}
                  data-game={quest.play.game}
                  disabled={quest.completed}
                  onClick={() => setPlaying(quest)}
                >
                  <strong>{quest.title}</strong>
                  <span>{quest.objective}</span>
                  <small>
                    {quest.difficulty} · {rewardText(quest)}
                  </small>
                  <small>{quest.completed ? "✓ Done" : "0 / 1"}</small>
                </button>
              </li>
            ))}
          </ul>
          {locality === "cottage" && storyApi && (
            <Story api={storyApi} onRewarded={onRewarded} />
          )}
        </div>
      )}
      {playing && (
        <Player
          api={api}
          quest={playing}
          onClose={() => setPlaying(null)}
          onDone={() => {
            load();
            onRewarded();
          }}
        />
      )}
    </aside>
  );
}
