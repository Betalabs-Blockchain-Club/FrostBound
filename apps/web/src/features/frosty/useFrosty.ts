import { useCallback, useState } from "react";
import type { VillageLocationId } from "../village3d/locations.js";
import { loadOnboarding, saveOnboarding } from "./progress.js";
import { TOUR_STEPS } from "./script.js";

export type Frosty = ReturnType<typeof useFrosty>;

/** Tour position, directions and whether the chat is open. */
export function useFrosty(playerId: string | undefined) {
  const [stepIndex, setStepIndex] = useState<number | null>(() =>
    playerId && !loadOnboarding(playerId) ? 0 : null,
  );
  const [reached, setReached] = useState(false);
  // While exploring, the dialogue steps aside so the player can act on it.
  const [exploring, setExploring] = useState(false);
  const [guide, setGuide] = useState<VillageLocationId | null>(null);
  const [chatOpen, setChatOpen] = useState(false);

  const step = stepIndex === null ? null : (TOUR_STEPS[stepIndex] ?? null);
  const target = step
    ? exploring && !reached
      ? (step.target ?? null)
      : null
    : guide;

  const goTo = useCallback((index: number | null) => {
    setReached(false);
    setExploring(false);
    setStepIndex(index);
  }, []);

  const finish = useCallback(
    (status: "completed" | "skipped") => {
      if (playerId) saveOnboarding(playerId, status);
      goTo(null);
    },
    [goTo, playerId],
  );

  return {
    enabled: Boolean(playerId),
    step,
    stepIndex,
    reached,
    exploring: exploring && !reached,
    explore: useCallback(() => setExploring(true), []),
    target,
    chatOpen,
    setChatOpen,
    start: useCallback(
      (index = 0) => {
        setChatOpen(false);
        setGuide(null);
        goTo(index);
      },
      [goTo],
    ),
    next: () => {
      if (stepIndex === null) return;
      if (stepIndex + 1 >= TOUR_STEPS.length) finish("completed");
      else goTo(stepIndex + 1);
    },
    skip: useCallback(() => finish("skipped"), [finish]),
    guideTo: useCallback(
      (id: VillageLocationId | null) => {
        if (stepIndex !== null) finish("skipped");
        setGuide(id);
        if (id) setChatOpen(false);
      },
      [finish, stepIndex],
    ),
    /** The player reached the target, or finished walking. */
    arrive: useCallback(() => {
      setReached(true);
      setExploring(false);
      setGuide(null);
    }, []),
  };
}
