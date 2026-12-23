/**
 * A small glowing marker fixed to a piece of furniture. It shows when the
 * player is near the object or has tapped it; it can always be tabbed to.
 */
import { Html } from "@react-three/drei";
import type { SyntheticEvent } from "react";
import "./cottage.css";

// The marker sits over the canvas: a press on it must not also walk the floor.
const keep = (event: SyntheticEvent) => event.stopPropagation();

export function ObjectMarker({
  position,
  label,
  shown,
  disabled = false,
  onUse,
}: {
  position: [number, number, number];
  label: string;
  shown: boolean;
  disabled?: boolean;
  onUse: () => void;
}) {
  return (
    <Html position={position} center zIndexRange={[5, 0]}>
      <button
        type="button"
        className={shown ? "fb-marker is-shown" : "fb-marker"}
        disabled={disabled}
        onPointerDown={keep}
        onPointerUp={keep}
        onClick={(event) => {
          keep(event);
          onUse();
        }}
      >
        <span className="fb-marker__glow" aria-hidden="true" />
        {label}
      </button>
    </Html>
  );
}
