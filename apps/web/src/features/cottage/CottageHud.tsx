/** The cottage's own controls over the 3D view: in and out, decorating. */
import { lazy, Suspense, useEffect } from "react";
import { useThree } from "@react-three/fiber";
import type { PerspectiveCamera } from "three";
import { useStore } from "../pastimes/store.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import { cottageStore } from "./store.js";
import "./cottage.css";

const CottagePanel = lazy(() => import("./CottagePanel.js"));

export function CottageHud({ api }: { api: PlayerSpacesApi }) {
  const { inside, decorating, owner } = useStore(cottageStore);
  useEffect(() => {
    if (cottageStore.get().owner) return;
    let live = true;
    api.getCottage().then(
      (config) => {
        if (live && !cottageStore.get().owner) cottageStore.set({ config });
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [api, owner]);

  if (decorating && !owner)
    return (
      <Suspense fallback={null}>
        <CottagePanel
          api={api}
          onClose={() =>
            cottageStore.set({
              decorating: false,
              slot: null,
              preview: null,
            })
          }
        />
      </Suspense>
    );
  return (
    <>
      <div className="fb-cottage-bar" role="group" aria-label="Cottage">
        {owner && <strong>Visiting {owner.name}</strong>}
        <button
          type="button"
          onClick={() => cottageStore.set({ inside: !inside })}
        >
          {inside ? "Go outside" : "Go inside"}
        </button>
        {owner ? (
          <button
            type="button"
            onClick={() =>
              cottageStore.set({ owner: null, config: null, inside: false })
            }
          >
            Back to my cottage
          </button>
        ) : (
          <button
            type="button"
            onClick={() => cottageStore.set({ decorating: true })}
          >
            Decorate
          </button>
        )}
      </div>
    </>
  );
}

/** Keeps the cottage clear of the decorating panel. */
export function CottageFraming() {
  const { decorating } = useStore(cottageStore);
  const camera = useThree((state) => state.camera) as PerspectiveCamera;
  const size = useThree((state) => state.size);
  useEffect(() => {
    if (!decorating) return;
    const { width, height } = size;
    const narrow = width <= 760;
    camera.setViewOffset(
      width,
      height,
      narrow ? 0 : width * 0.2,
      narrow ? height * 0.24 : 0,
      width,
      height,
    );
    return () => camera.clearViewOffset();
  }, [decorating, camera, size]);
  return null;
}
