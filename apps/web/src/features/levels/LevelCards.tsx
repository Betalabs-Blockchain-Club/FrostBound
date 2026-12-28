/** Where the player and the village stand. Both are worked out by the server. */
import { useEffect, useState } from "react";
import {
  COMMUNITY_STAGE_RULES,
  PLAYER_LEVELS,
  type PlayerLevel,
  type TreeState,
} from "@frostbound/contracts";
import { Snowflakes } from "../../components/ui/Snowflakes.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import "./levels.css";

function useLoaded<T>(load: () => Promise<T>) {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let live = true;
    const read = () =>
      void load().then(
        (next) => {
          if (live) setValue(next);
        },
        () => undefined,
      );
    read();
    window.addEventListener("fb:rewards", read);
    return () => {
      live = false;
      window.removeEventListener("fb:rewards", read);
    };
  }, [load]);
  return value;
}

export function LevelCard({ api }: { api: PlayerSpacesApi }) {
  const level = useLoaded<PlayerLevel>(api.getLevel);
  if (!level?.title) return null;
  const from = PLAYER_LEVELS[level.level - 1]!.spent;
  return (
    <section className="fb-level" aria-label="Your level">
      <strong>
        Level {level.level} · {level.title}
      </strong>
      <p>
        Lifetime spent: <Snowflakes amount={level.lifetimeSpent} />
      </p>
      {level.nextLevelAt === null ? (
        <p>You have reached the highest level.</p>
      ) : (
        <>
          <progress
            aria-label="Progress to the next level"
            value={level.lifetimeSpent - from}
            max={level.nextLevelAt - from}
          />
          <p>
            <Snowflakes amount={level.nextLevelAt - level.lifetimeSpent} /> more
            to level {level.level + 1}
          </p>
        </>
      )}
    </section>
  );
}

export function CommunitySummary({ api }: { api: PlayerSpacesApi }) {
  const village = useLoaded<TreeState>(api.getCommunityLevel);
  if (village?.communityLevel === undefined) return null;
  return (
    <section className="fb-level" aria-label="Community level">
      <strong>
        {COMMUNITY_STAGE_RULES.stages[village.currentStage - 1]?.name}
      </strong>
      <p>
        {village.eligiblePlayers} eligible players · ❄️{" "}
        {village.communityLevel.toLocaleString()} spent together · average level{" "}
        {village.averageLevel}
      </p>
      {village.nextStageAt === null ? (
        <p>The village is at its final stage.</p>
      ) : (
        <>
          <progress
            aria-label="Progress to the next stage"
            value={village.communityLevel}
            max={village.nextStageAt}
          />
          <p>
            ❄️ {village.communityLevel.toLocaleString()} of{" "}
            {village.nextStageAt.toLocaleString()} spent for the next stage
          </p>
        </>
      )}
    </section>
  );
}
