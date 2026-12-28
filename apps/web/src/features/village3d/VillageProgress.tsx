import { useRef } from "react";
import { STAGE_NAMES, type TreeState } from "@frostbound/contracts";
import { useExclusivePanel } from "../app/exclusivePanel.js";
import "./villageProgress.css";

export const STAGE_STORIES = [
  "The village sleeps under quiet snow, waiting for its first spark.",
  "Lanterns flicker to life and the great tree begins to stir.",
  "Garlands, carols and warm windows fill every lane.",
  "The whole village is ablaze with light. You did this together!",
] as const;

export interface Progress {
  stage: number;
  name: string;
  level: number;
  complete: boolean;
  percent: number;
  /** Pooled Snowflakes still needed; 0 when complete. */
  remaining: number;
  nextName: string | null;
  manual: boolean;
}

/** What to show, from the server's numbers alone. */
export function villageProgress(village: TreeState): Progress | null {
  const stage = village.currentStage;
  if (!STAGE_NAMES[stage - 1] || !village.milestones?.length) return null;
  const earned = village.automaticStage ?? stage;
  const from = village.milestones[earned - 1]?.thresholdPoints ?? 0;
  const to = village.nextStageAt;
  const complete = stage === 4 || to === null;
  const percent = complete
    ? 100
    : Math.floor(
        Math.min(
          1,
          Math.max(0, (village.communityLevel - from) / (to - from || 1)),
        ) * 100,
      );
  return {
    stage,
    name: STAGE_NAMES[stage - 1]!,
    level: village.communityLevel,
    complete,
    percent,
    remaining: complete ? 0 : Math.max(0, to - village.communityLevel),
    nextName: complete ? null : (STAGE_NAMES[earned] ?? null),
    manual: village.stageMode === "manual",
  };
}

/** A small tree that gains lights and a star as the village wakes. */
function Emblem({ stage }: { stage: number }) {
  const lights: Array<[number, number]> = [
    [24, 22],
    [18, 30],
    [30, 30],
    [14, 38],
    [24, 36],
    [34, 38],
  ];
  return (
    <svg className="fb-progress__emblem" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" className="fb-progress__ring" />
      <path
        d="M24 9 33 22h-4l8 11h-5l7 9H9l7-9h-5l8-11h-4z"
        className="fb-progress__tree"
      />
      {lights.slice(0, (stage - 1) * 2).map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r="1.7" className="light" />
      ))}
      {stage >= 3 && (
        <path
          className="star"
          d="m24 3 2 4.200 4.500.500-3.400 3 1 4.500-4.100-2.300-4.100 2.300 1-4.500-3.400-3 4.500-.500z"
        />
      )}
    </svg>
  );
}

export function VillageProgress({ village }: { village: TreeState }) {
  const root = useRef<HTMLElement>(null);
  // Shares the one open slot with the other HUD panels. It is a status card,
  // so a press in the world does not fold it away.
  const { open, toggle } = useExclusivePanel("village-progress", {
    ref: root,
    defaultOpen: typeof window === "undefined" || window.innerWidth > 720,
    closeOnOutside: false,
  });
  const progress = villageProgress(village);
  if (!progress) return null;
  return (
    <section
      ref={root}
      className="fb-progress"
      data-stage={progress.stage}
      aria-label="Village progression"
    >
      <button
        type="button"
        className="fb-progress__head"
        aria-expanded={open}
        onClick={toggle}
      >
        <Emblem stage={progress.stage} />
        <span>
          <small>Stage {progress.stage} of 4</small>
          <strong>{progress.name}</strong>
        </span>
        <span className="fb-progress__percent">
          {progress.complete ? "✦" : `${progress.percent}%`}
        </span>
      </button>
      <div
        className="fb-progress__bar"
        role="progressbar"
        aria-label="Progress to the next stage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
      >
        <span style={{ width: `${progress.percent}%` }} />
      </div>
      {open && (
        <div className="fb-progress__detail">
          <p className="fb-progress__numbers">
            Village Snowflakes spent <b>{progress.level.toLocaleString()}</b>
            {" · "}
            {progress.complete
              ? "Grand Celebration reached"
              : `${progress.remaining.toLocaleString()} more to ${progress.nextName}`}
          </p>
          <p>{STAGE_STORIES[progress.stage - 1]}</p>
          {progress.manual && (
            <p className="fb-progress__note">
              The organisers have set this stage.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
