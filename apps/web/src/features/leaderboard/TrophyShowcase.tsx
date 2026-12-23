import { useEffect, useRef, useState } from "react";
import type { PlayerAchievement, PlayerLevel } from "@frostbound/contracts";
import "./trophy.css";

export interface TrophyData {
  achievements: PlayerAchievement[];
  level: PlayerLevel | null;
}

const STORIES: Record<string, string> = {
  ach_first_spark:
    "Every winter leaves behind a story, and yours began with a single spark. One small thing done in the cold, before you knew anyone was watching, and the village was a little less dark for it.",
  ach_tree_tender:
    "The great tree does not grow by itself. It remembers each pair of mittened hands that brought it something, and it keeps a place among its branches for what you offered.",
  ach_hearth_keeper:
    "A hearth stays warm because someone keeps coming back to it. You returned, you carried on, and now there is a light in your window that others can walk home by.",
  ach_village_luminary:
    "Some are written as footprints across the snow, others as kindness shared between neighbours. Yours are both, and there are enough of them now that the whole village can find its way by your light.",
  ach_shared_glow:
    "No one wakes a village alone. When the lanterns came on, they came on for everybody, and a little of that glow has your name folded inside it.",
};
const DEFAULT_STORY =
  "Every winter leaves behind a story. This one celebrates the journey you've made in FrostBound, and every moment that made the village brighter.";

export const storyFor = (id: string) => STORIES[id] ?? DEFAULT_STORY;

/** The newest trophy earned, or else the one closest to being earned. */
export function featuredTrophy(
  list: readonly PlayerAchievement[],
): PlayerAchievement | null {
  const newest = list
    .filter((a) => a.unlocked)
    .sort((a, b) => (b.unlockedAt ?? "").localeCompare(a.unlockedAt ?? ""))[0];
  const closest = [...list].sort(
    (a, b) => b.progress / b.target - a.progress / a.target,
  )[0];
  return newest ?? closest ?? null;
}

export const earnedOn = (iso: string | null): string | null =>
  iso && !Number.isNaN(Date.parse(iso))
    ? new Date(iso).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : null;

const EMBLEMS: Record<string, string> = {
  sparkles: "M0-22 6-6 22 0 6 6 0 22-6 6-22 0-6-6Z",
  pine: "M0-22 13-4H7L17 11H3V21H-3V11H-17L-7-4H-13Z",
  lantern: "M-9-14H9L13 12H-13ZM-6-22H6V-17H-6ZM-13 15H13V21H-13Z",
  star: "M0-22 6-7 22-6 10 4 14 20 0 11-14 20-10 4-22-6-6-7Z",
  bell: "M0-20C12-20 12-4 14 4L20 12H-20L-14 4C-12-4-12-20 0-20ZM-5 15H5Q0 25-5 15Z",
};

function TrophyArt({ icon, locked }: { icon: string; locked: boolean }) {
  return (
    <svg
      className={`fb-trophy__art${locked ? " is-locked" : ""}`}
      viewBox="0 0 240 280"
      role="img"
      aria-label={locked ? "Trophy not yet earned" : "Golden winter trophy"}
    >
      <defs>
        <linearGradient id="fb-gold" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fff1bd" />
          <stop offset=".35" stopColor="#e2b755" />
          <stop offset=".65" stopColor="#a9761f" />
          <stop offset="1" stopColor="#f3d37e" />
        </linearGradient>
      </defs>
      <g fill="url(#fb-gold)" stroke="#7a5416" strokeWidth="2">
        <path d="M62 56C20 50 22 118 82 128L84 112C48 106 42 70 64 70Z" />
        <path d="M178 56C220 50 218 118 158 128L156 112C192 106 198 70 176 70Z" />
        <path d="M56 40H184C184 112 158 154 132 160L136 188C150 190 156 198 158 208H82C84 198 90 190 104 188L108 160C82 154 56 112 56 40Z" />
        <rect x="50" y="30" width="140" height="14" rx="7" />
      </g>
      <path
        d={EMBLEMS[icon] ?? EMBLEMS.star}
        transform="translate(120 93) scale(1.25)"
        fill="#5e1726"
        stroke="#fff1bd"
        strokeWidth="1.5"
      />
      <path d="M68 208H172L182 250H58Z" fill="#5e1726" stroke="#c9a24e" />
      <rect x="48" y="250" width="144" height="18" rx="4" fill="#1e4434" />
      <rect x="86" y="220" width="68" height="16" rx="3" fill="url(#fb-gold)" />
      <g fill="#2f6a48">
        <path d="M50 250c-20-6-28-20-28-32 16 4 30 14 34 30ZM190 250c20-6 28-20 28-32-16 4-30 14-34 30Z" />
      </g>
      <g fill="#b3243b">
        <circle cx="52" cy="248" r="6" />
        <circle cx="188" cy="248" r="6" />
      </g>
    </svg>
  );
}

export function TrophyCard(props: {
  trophy: PlayerAchievement;
  level: PlayerLevel | null;
  playerName: string;
}) {
  const { trophy, level, playerName } = props;
  const { achievement, unlocked, progress, target } = trophy;
  const date = earnedOn(trophy.unlockedAt);
  return (
    <article className="fb-trophy__card" key={achievement.id}>
      <div className="fb-trophy__stage">
        <TrophyArt icon={achievement.badgeIcon} locked={!unlocked} />
      </div>
      <div className="fb-trophy__text">
        <p className="fb-trophy__kicker">
          {unlocked ? "Your winter award" : "Not yet earned"}
        </p>
        <h2>{achievement.title}</h2>
        {unlocked ? (
          <>
            <p className="fb-trophy__story">{storyFor(achievement.id)}</p>
            <p className="fb-trophy__cheer">
              Well done, {playerName}. The village is warmer for having you in
              it.
            </p>
          </>
        ) : (
          <p className="fb-trophy__story">
            An empty place waits on the shelf, dusted with snow. It will be
            yours when you have done this:
          </p>
        )}
        <dl>
          <dt>{unlocked ? "What you did" : "To unlock"}</dt>
          <dd>{achievement.description}</dd>
          {!unlocked && (
            <>
              <dt>Progress</dt>
              <dd>
                {progress} of {target}
                <progress value={progress} max={target} />
              </dd>
            </>
          )}
          {level?.title && (
            <>
              <dt>Your level</dt>
              <dd>
                Level {level.level} · {level.title}
              </dd>
            </>
          )}
          {unlocked && date && (
            <>
              <dt>Recorded on</dt>
              <dd>{date}</dd>
            </>
          )}
        </dl>
      </div>
    </article>
  );
}

export function TrophyShowcase(props: {
  load: () => Promise<TrophyData>;
  playerName: string;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [data, setData] = useState<TrophyData | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal?.();
  }, []);
  useEffect(() => {
    let alive = true;
    props.load().then(
      (next) => alive && setData(next),
      (cause: unknown) =>
        alive &&
        setError(
          cause instanceof Error
            ? cause.message
            : "The trophy is out of reach.",
        ),
    );
    return () => {
      alive = false;
    };
  }, []);

  const list = data?.achievements ?? [];
  const trophy =
    list.find((a) => a.achievement.id === chosen) ?? featuredTrophy(list);

  return (
    <dialog
      ref={dialog}
      className="fb-trophy"
      aria-label="Trophy showcase"
      onClose={props.onClose}
      onKeyDown={(event) => event.stopPropagation()}
    >
      <div className="fb-trophy__snow" aria-hidden="true" />
      <button
        type="button"
        className="fb-trophy__close"
        aria-label="Close trophy showcase"
        onClick={props.onClose}
      >
        ×
      </button>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Polishing your trophy…</p>}
      {data && !trophy && <p>There are no trophies to show yet.</p>}
      {trophy && (
        <TrophyCard
          trophy={trophy}
          level={data!.level}
          playerName={props.playerName}
        />
      )}
      {list.length > 1 && (
        <nav className="fb-trophy__shelf" aria-label="Your trophy shelf">
          {list.map((item) => (
            <button
              key={item.achievement.id}
              type="button"
              aria-pressed={item === trophy}
              onClick={() => setChosen(item.achievement.id)}
            >
              <span aria-hidden="true">{item.unlocked ? "🏆" : "🔒"}</span>{" "}
              {item.achievement.title}
            </button>
          ))}
        </nav>
      )}
    </dialog>
  );
}
