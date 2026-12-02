import { useEffect, useRef } from "react";
import type { VillageMapLocation } from "@frostbound/contracts";
import { Badge, Button, Panel } from "../../components/ui/index.js";
import { actionsFor, type VillageAction } from "./locationActions.js";

const KIND_LABELS: Record<VillageMapLocation["kind"], string> = {
  shared: "Village space",
  activity: "Free activity",
  personal: "Your space",
  social: "Social",
  commerce: "Market & chain",
  community: "Community",
  optional: "Optional",
};

/**
 * Details and allowed actions for one location. Renders as a side panel on
 * wide screens and a bottom sheet on phones (CSS). Takes focus when it
 * opens and closes on Escape.
 */
export function LocationPanel(props: {
  location: VillageMapLocation;
  onClose: () => void;
  onAction: (action: VillageAction, locationId: string) => void;
  /** Label of the server-reported visual state, e.g. "Starlight Canopy". */
  stateLabel?: string | undefined;
}) {
  const { location } = props;
  const ref = useRef<HTMLDivElement>(null);
  const actions = location.enabled ? actionsFor(location.id) : [];
  // Open on the side away from the place, so the panel never hides it.
  const { x, width } = location.hotspot;
  const side = x + width / 2 > 50 ? "is-left" : "is-right";

  useEffect(() => {
    ref.current?.focus();
  }, [location.id]);

  return (
    <div
      ref={ref}
      className={`village-panel ${side}`}
      tabIndex={-1}
      data-location-id={location.id}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          props.onClose();
        }
      }}
    >
      <Panel
        title={location.label}
        subtitle={location.tagline}
        onClose={props.onClose}
        closeLabel={`Close ${location.label}`}
      >
        <div className="village-panel-badges">
          <Badge>{KIND_LABELS[location.kind]}</Badge>
          {!location.enabled && <Badge tone="warning">Coming soon</Badge>}
          {props.stateLabel && (
            <Badge tone="success">Now: {props.stateLabel}</Badge>
          )}
          {location.walletFeature && (
            <Badge tone="accent">Wallet optional</Badge>
          )}
        </div>
        <p className="village-panel-description">{location.description}</p>
        {location.walletFeature && (
          <p className="village-panel-note">
            Browsing is free. A wallet is only needed if you decide to buy
            something.
          </p>
        )}
        {location.enabled ? (
          actions.length > 0 && (
            <div className="village-panel-actions">
              {actions.map((action, index) => (
                <Button
                  key={action.id}
                  variant={index === 0 ? "primary" : "secondary"}
                  onClick={() => props.onAction(action.id, location.id)}
                >
                  {action.label}
                </Button>
              ))}
            </div>
          )
        ) : (
          <p className="village-panel-note">
            This place opens later in the event. Check back soon!
          </p>
        )}
      </Panel>
    </div>
  );
}
