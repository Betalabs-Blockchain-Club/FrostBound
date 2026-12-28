import { useEffect, useState } from "react";
import { COMMUNITY_STAGE_RULES, type TreeState } from "@frostbound/contracts";
import { createAuthenticatedApiRequest } from "../../lib/api.js";
import type { SessionController } from "../../session/sessionController.js";
import { DialogueButton, FrostyDialogue } from "./FrostyDialogue.js";
import { loadOnboarding } from "./progress.js";
import { StageArt } from "./StageArt.js";
import {
  STAGE_NEWS,
  loadSeenStage,
  saveSeenStage,
  unlocksBetween,
  type StageUnlock,
} from "./stageUnlocks.js";
import { NEWS_EVENT, hasSeenNews } from "./whatsNew.js";
import "./frosty.css";
import "./news.css";

const POLL_MS = 90_000;

/** The pop-up itself: a short line and a picture of each new thing. */
export function StageUnlockedDialogue({
  stage,
  unlocks,
  onClose,
}: {
  stage: 2 | 3 | 4;
  unlocks: readonly StageUnlock[];
  onClose: () => void;
}) {
  const news = STAGE_NEWS[stage];
  return (
    <div className="fb-news-stage" data-testid="stage-unlocked">
      <div className="fb-frosty-stage__backdrop" aria-hidden="true" />
      <FrostyDialogue
        label={`The village reached ${news.title}`}
        mood="celebrating"
        variant="standard"
        modal
        eyebrow="Village level-up"
        title={news.title}
        onEscape={onClose}
        corner={
          <button type="button" onClick={onClose}>
            Close
          </button>
        }
        actions={
          <DialogueButton primary onClick={onClose}>
            Let's explore!
          </DialogueButton>
        }
      >
        <p className="fb-stage-new">{news.line}</p>
        <ul className="fb-stage-grid">
          {unlocks.map((unlock) => (
            <li key={unlock.label}>
              <StageArt art={unlock.art} />
              <span>{unlock.label}</span>
            </li>
          ))}
        </ul>
      </FrostyDialogue>
    </div>
  );
}

/**
 * Tells the player, once, when the village has reached a new stage and what
 * opened with it. It waits for the tour and Frosty's greeting, so two pop-ups
 * never stack.
 */
export function VillageStageGreeting({
  controller,
  playerId,
}: {
  controller: SessionController;
  playerId: string;
}) {
  const [shown, setShown] = useState<{
    stage: 2 | 3 | 4;
    unlocks: StageUnlock[];
  } | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const again = () => setTick((n) => n + 1);
    window.addEventListener(NEWS_EVENT, again);
    const timer = window.setInterval(again, POLL_MS);
    return () => {
      window.removeEventListener(NEWS_EVENT, again);
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (shown) return;
    if (loadOnboarding(playerId) === null || !hasSeenNews(playerId)) return;
    let live = true;
    const request = createAuthenticatedApiRequest({
      getToken: (forceRefresh) => controller.getAccessToken(forceRefresh),
    });
    void request<TreeState>("/v1/community/level")
      .then((village) => {
        const stage = village?.currentStage;
        if (!live || !Number.isInteger(stage) || stage < 2 || stage > 4) return;
        const seen = loadSeenStage(playerId);
        if (stage <= seen) return;
        setShown({
          stage: stage as 2 | 3 | 4,
          unlocks: unlocksBetween(seen, stage),
        });
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [controller, playerId, shown, tick]);

  if (!shown) return null;
  return (
    <StageUnlockedDialogue
      stage={shown.stage}
      unlocks={shown.unlocks}
      onClose={() => {
        saveSeenStage(playerId, shown.stage);
        setShown(null);
      }}
    />
  );
}

/** The stage names, for tests and other screens. */
export const STAGE_TITLES = COMMUNITY_STAGE_RULES.stages.map((s) => s.name);
