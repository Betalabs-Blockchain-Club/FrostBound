/** What the owner has put outside, and the slot markers while decorating. */
import { COTTAGE_MANIFEST } from "@frostbound/contracts";
import { useStore } from "../pastimes/store.js";
import { CottageItem } from "./CottageItem.js";
import { cottageStore, itemAt } from "./store.js";

const SLOTS = COTTAGE_MANIFEST.anchors.filter((a) => a.scene === "exterior");

export function ExteriorSlots() {
  const view = useStore(cottageStore);
  return (
    <group name="cottage-exterior-slots">
      {SLOTS.map((anchor) => {
        const itemId = itemAt(view, anchor.id);
        const [x, y, z] = anchor.modelTransform.position;
        const chosen = view.slot === anchor.id;
        return (
          <group key={anchor.id}>
            {itemId && <CottageItem itemId={itemId} anchor={anchor} />}
            {view.decorating && !view.owner && (
              <mesh
                name={`marker-${anchor.id}`}
                position={[x, y + 0.15, z]}
                onClick={(event) => {
                  if (event.delta > 6) return;
                  event.stopPropagation();
                  cottageStore.set({ slot: anchor.id, preview: null });
                }}
              >
                <sphereGeometry args={[chosen ? 0.3 : 0.18, 12, 8]} />
                <meshBasicMaterial
                  color={chosen ? "#ffd870" : "#7fd4ff"}
                  transparent
                  opacity={itemId && !chosen ? 0.35 : 0.85}
                  depthTest={false}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}
