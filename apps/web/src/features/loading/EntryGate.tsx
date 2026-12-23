import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { AvatarAppearance } from "@frostbound/contracts";
import { createReadiness, type Readiness } from "./readiness.js";
import { villageTasks } from "./villageAssets.js";
import { WinterVillageLoading } from "./WinterVillageLoading.js";

/** Long enough not to flash on a fast connection; never a stand-in for loading. */
export const MIN_DISPLAY_MS = 900;
export const FADE_MS = 650;

/**
 * Keeps the winter loading screen up until the first playable village is
 * ready, then mounts `children` under it and fades the picture away. The
 * village is not mounted behind the picture to warm it up.
 */
export function EntryGate(props: {
  getAvatar: () => Promise<AvatarAppearance>;
  onAvatar: (look: AvatarAppearance) => void;
  onSignOut: () => void;
  /** Tests supply their own coordinator. */
  readiness?: Readiness;
  minDisplayMs?: number;
  children: ReactNode;
}) {
  const latest = useRef(props);
  latest.current = props;
  const [readiness] = useState(
    () =>
      props.readiness ??
      createReadiness(
        villageTasks({
          getAvatar: () => latest.current.getAvatar(),
          onAvatar: (look) => latest.current.onAvatar(look),
        }),
      ),
  );
  const state = useSyncExternalStore(readiness.subscribe, readiness.getState);
  const [minElapsed, setMinElapsed] = useState(false);
  const [fadedOut, setFadedOut] = useState(false);

  useEffect(() => {
    readiness.start();
    const timer = setTimeout(
      () => setMinElapsed(true),
      props.minDisplayMs ?? MIN_DISPLAY_MS,
    );
    return () => clearTimeout(timer);
  }, [readiness, props.minDisplayMs]);

  const entered = state.status === "ready" && minElapsed;
  useEffect(() => {
    if (!entered) return;
    const timer = setTimeout(() => setFadedOut(true), FADE_MS);
    return () => clearTimeout(timer);
  }, [entered]);

  return (
    <>
      {entered && props.children}
      {!fadedOut && (
        <WinterVillageLoading
          progress={state.status === "idle" ? null : state.progress}
          failed={state.status === "failed" ? state.failed : []}
          leaving={entered}
          onRetry={readiness.retry}
          onSignOut={props.onSignOut}
        />
      )}
    </>
  );
}
