import { confirmPurchase } from "../checkout/confirmPurchase.js";
/**
 * Decorating: pick a slot, try things in it, buy what you like and place it.
 * The scene behind shows the choice as it will look.
 */
import { Snowflakes } from "../../components/ui/Snowflakes.js";
import { useCallback, useEffect, useState } from "react";
import {
  COTTAGE_MANIFEST,
  type ItemCatalogueEntry,
} from "@frostbound/contracts";
import { useStore } from "../pastimes/store.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import { decorationUrl } from "./cottageAssets.js";
import { cottageStore } from "./store.js";
import "./cottage.css";

export default function CottagePanel({
  api,
  onClose,
}: {
  api: PlayerSpacesApi;
  onClose: () => void;
}) {
  const { config, slot, preview, inside } = useStore(cottageStore);
  const [catalogue, setCatalogue] = useState<readonly ItemCatalogueEntry[]>([]);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [money, setMoney] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const refresh = useCallback(async () => {
    const inventory = await api.getInventory();
    setOwned(new Set(inventory.ownedItems.map((item) => item.itemId)));
    setMoney(
      inventory.resources.find((r) => r.resource === "snowflakes")?.quantity ??
        0,
    );
  }, [api]);
  useEffect(() => {
    api
      .getCatalogue()
      .then(setCatalogue, () =>
        setMessage("The catalogue could not be loaded."),
      );
    refresh().catch(() => setMessage("Your inventory could not be loaded."));
  }, [api, refresh]);
  const scene = inside ? "interior" : "exterior";
  const slots = COTTAGE_MANIFEST.anchors.filter((a) => a.scene === scene);
  const anchor = slots.find((a) => a.id === slot);
  const placed = (itemId: string) =>
    COTTAGE_MANIFEST.anchors.find((a) => config?.anchors[a.id] === itemId);
  const current = anchor ? config?.anchors[anchor.id] : null;
  const choices = anchor
    ? catalogue.filter((item) => item.compatibleAnchorIds.includes(anchor.id))
    : [];
  const chosen = choices.find((item) => item.id === preview);

  async function run(work: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await work());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "That did not work.");
    } finally {
      setBusy(false);
    }
  }
  const place = (anchorId: string, itemId: string | null, done: string) =>
    run(async () => {
      const next = await api.setCottageAnchor(anchorId, itemId);
      cottageStore.set({ config: next, preview: null });
      window.dispatchEvent(new Event("fb:rewards"));
      return done;
    });

  return (
    <section className="fb-cottage" aria-label="Decorate your cottage">
      <header>
        <h2>Decorate {inside ? "inside" : "outside"}</h2>
        <span data-testid="cottage-money">
          <Snowflakes amount={money} />
        </span>
        <button type="button" aria-label="Close decorating" onClick={onClose}>
          ✕
        </button>
      </header>

      {!anchor && <p>Choose a place to decorate.</p>}
      <div className="fb-cottage__slots" role="group" aria-label="Places">
        {slots.map((entry) => (
          <button
            key={entry.id}
            type="button"
            data-slot={entry.id}
            aria-pressed={slot === entry.id}
            onClick={() => cottageStore.set({ slot: entry.id, preview: null })}
          >
            {entry.label}
            {config?.anchors[entry.id] ? " ✓" : ""}
          </button>
        ))}
      </div>

      {anchor && (
        <div className="fb-cottage__grid" data-testid="cottage-items">
          {choices.map((item) => {
            const elsewhere = placed(item.id);
            return (
              <button
                key={item.id}
                type="button"
                data-item={item.id}
                aria-pressed={preview === item.id}
                onClick={() => cottageStore.set({ preview: item.id })}
              >
                <img src={decorationUrl(item.assetId)} alt="" />
                <span>{item.name}</span>
                <small>
                  {elsewhere ? (
                    elsewhere.id === anchor.id ? (
                      "Here"
                    ) : (
                      `In ${elsewhere.label}`
                    )
                  ) : owned.has(item.id) ? (
                    "Owned"
                  ) : (
                    <Snowflakes amount={item.snowflakePrice ?? 0} />
                  )}
                </small>
              </button>
            );
          })}
          {choices.length === 0 && <p>Nothing is made for this place yet.</p>}
        </div>
      )}

      <footer>
        {chosen && anchor && chosen.id !== current && (
          <>
            <p>
              Trying {chosen.name} in {anchor.label.toLowerCase()}.
            </p>
            {!owned.has(chosen.id) ? (
              <button
                type="button"
                className="fb-cottage__main"
                disabled={busy || money < (chosen.snowflakePrice ?? 0)}
                onClick={() =>
                  void run(async () => {
                    const approval = await confirmPurchase(api, [chosen.id]);
                    if (!approval) return "Nothing was bought.";
                    await api.purchaseCottageDecoration(
                      chosen.id,
                      `cottage-${crypto.randomUUID()}`,
                      approval,
                    );
                    await refresh();
                    window.dispatchEvent(new Event("fb:rewards"));
                    return `${chosen.name} is yours. Place it when you like.`;
                  })
                }
              >
                Buy · <Snowflakes amount={chosen.snowflakePrice ?? 0} />
              </button>
            ) : (
              <button
                type="button"
                className="fb-cottage__main"
                disabled={busy || Boolean(placed(chosen.id))}
                onClick={() =>
                  void place(anchor.id, chosen.id, `${chosen.name} placed.`)
                }
              >
                {placed(chosen.id) ? "Already in use" : "Place here"}
              </button>
            )}
          </>
        )}
        {current && anchor && (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void place(anchor.id, null, "Put away. It is still yours.")
            }
          >
            Remove from {anchor.label.toLowerCase()}
          </button>
        )}
        <label className="fb-cottage__visibility">
          <input
            type="checkbox"
            disabled={busy || !config}
            checked={config?.visitVisibility === "public"}
            onChange={(event) =>
              void run(async () => {
                const next = await api.setCottageVisitVisibility(
                  event.target.checked ? "public" : "private",
                );
                cottageStore.set({ config: next });
                return next.visitVisibility === "public"
                  ? "Others can visit your cottage."
                  : "Your cottage is private.";
              })
            }
          />
          Let others visit
        </label>
        <p role="status">{message}</p>
      </footer>
    </section>
  );
}
