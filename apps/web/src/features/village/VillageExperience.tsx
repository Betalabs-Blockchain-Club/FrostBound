import { useCallback, useRef, useState } from "react";
import {
  VILLAGE_MAP_MANIFEST,
  type VillageMapManifest,
} from "@frostbound/contracts";
import { LocationList } from "./LocationList.js";
import { LocationPanel } from "./LocationPanel.js";
import type { VillageAction } from "./locationActions.js";
import { VillageScene } from "./VillageScene.js";
import "./village.css";

export interface VillageViewProps {
  manifest?: VillageMapManifest;
  selectedId: string | null;
  onSelect: (locationId: string) => void;
  onClose: () => void;
  onAction: (action: VillageAction, locationId: string) => void;
  hotspotRef?: (locationId: string) => (node: HTMLButtonElement | null) => void;
}

/** Stateless village layout: map, panel for `selectedId`, and the list. */
export function VillageView({
  manifest = VILLAGE_MAP_MANIFEST,
  ...props
}: VillageViewProps) {
  const selected =
    manifest.locations.find((l) => l.id === props.selectedId) ?? null;

  return (
    <div className={`village${selected ? " has-panel" : ""}`}>
      <div className="village-main">
        <VillageScene
          manifest={manifest}
          selectedId={selected?.id ?? null}
          onSelect={props.onSelect}
          {...(props.hotspotRef ? { hotspotRef: props.hotspotRef } : {})}
        />
        {selected && (
          <LocationPanel
            location={selected}
            onClose={props.onClose}
            onAction={props.onAction}
          />
        )}
      </div>
      <LocationList
        manifest={manifest}
        selectedId={selected?.id ?? null}
        onSelect={props.onSelect}
      />
    </div>
  );
}

/**
 * The village map experience (FB-10): select a place on the map or in the
 * list to open its panel; actions are passed to `onAction` for the app
 * shell to route. Closing a panel returns focus to where it was opened.
 */
export function VillageExperience(props: {
  manifest?: VillageMapManifest;
  onAction: (action: VillageAction, locationId: string) => void;
  initialSelectedId?: string | null;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(
    props.initialSelectedId ?? null,
  );
  const opener = useRef<HTMLElement | null>(null);
  const hotspots = useRef(new Map<string, HTMLButtonElement>());

  const select = useCallback((locationId: string) => {
    opener.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : (hotspots.current.get(locationId) ?? null);
    setSelectedId(locationId);
  }, []);

  const close = useCallback(() => {
    const target = opener.current;
    setSelectedId(null);
    // Restore focus once the panel has unmounted.
    setTimeout(() => target?.focus(), 0);
  }, []);

  const hotspotRef = useCallback(
    (locationId: string) => (node: HTMLButtonElement | null) => {
      if (node) hotspots.current.set(locationId, node);
      else hotspots.current.delete(locationId);
    },
    [],
  );

  return (
    <VillageView
      {...(props.manifest ? { manifest: props.manifest } : {})}
      selectedId={selectedId}
      onSelect={select}
      onClose={close}
      onAction={props.onAction}
      hotspotRef={hotspotRef}
    />
  );
}
