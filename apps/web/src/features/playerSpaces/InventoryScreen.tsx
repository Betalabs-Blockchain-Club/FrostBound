import { wardrobeItemByInventoryId } from "@frostbound/contracts";
import { useEffect, useState } from "react";
import type {
  ItemCatalogueEntry,
  PlayerInventory,
} from "@frostbound/contracts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/index.js";
import { decorationUrl } from "../cottage/cottageAssets.js";
import type { PlayerSpacesApi } from "./api.js";

export function InventoryScreen({ api }: { api: PlayerSpacesApi }) {
  const [catalogue, setCatalogue] = useState<ItemCatalogueEntry[] | null>(null);
  const [inventory, setInventory] = useState<PlayerInventory | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    setError(null);
    try {
      const [items, owned] = await Promise.all([
        api.getCatalogue(),
        api.getInventory(),
      ]);
      setCatalogue(items);
      setInventory(owned);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your inventory is unavailable right now.",
      );
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  if (error && !catalogue)
    return <ErrorState message={error} onRetry={() => void load()} />;
  if (!catalogue || !inventory)
    return <LoadingState label="Opening your inventory…" />;

  const owned = new Map(
    inventory.ownedItems.map((item) => [item.itemId, item]),
  );
  return (
    <section className="fb-page" aria-labelledby="inventory-title">
      <header className="fb-page-header">
        <div>
          <p className="fb-eyebrow">Your collection</p>
          <h1 id="inventory-title" className="fb-page-title">
            Inventory
          </h1>
          <p className="fb-page-description">
            Items are granted by the game server. You can place an owned
            decoration only in a compatible cottage slot.
          </p>
        </div>
      </header>
      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      {inventory.ownedItems.length === 0 ? (
        <EmptyState
          title="Your inventory is empty"
          message="Earn or receive a decoration in the village, then it will appear here."
          icon="🎁"
        />
      ) : (
        <section aria-labelledby="owned-items-title">
          <h2 id="owned-items-title" className="fb-section-title">
            Your items
          </h2>
          <div className="fb-item-grid">
            {inventory.ownedItems.map((entry) => {
              const clothing = wardrobeItemByInventoryId(entry.itemId);
              const item = catalogue.find(
                (catalogueEntry) => catalogueEntry.id === entry.itemId,
              );
              return (
                <article className="fb-item-card" key={entry.itemId}>
                  {item && <ItemArt item={item} />}
                  <div>
                    <h3>{clothing?.name ?? item?.name ?? entry.itemId}</h3>
                    <p>
                      {clothing
                        ? "Clothing. Wear it in the dressing room."
                        : (item?.description ??
                          "This item is no longer listed.")}
                    </p>
                    <span className="fb-badge">Owned · {entry.quantity}</span>
                    {item && !item.available && (
                      <span className="fb-badge fb-badge--muted">
                        No longer available
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <section aria-labelledby="catalogue-title">
        <h2 id="catalogue-title" className="fb-section-title">
          Item catalogue
        </h2>
        <div className="fb-item-grid">
          {catalogue.map((item) => (
            <article
              className={`fb-item-card${item.available ? "" : " is-unavailable"}`}
              key={item.id}
            >
              <ItemArt item={item} />
              <div>
                <h3>{item.name}</h3>
                <p>{item.description}</p>
                <p className="fb-item-category">
                  {item.category.replaceAll("_", " ")}
                </p>
                {owned.has(item.id) && (
                  <span className="fb-badge">
                    Owned · {owned.get(item.id)?.quantity}
                  </span>
                )}
                {!item.available && (
                  <span className="fb-badge fb-badge--muted">
                    Currently unavailable
                  </span>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}

function ItemArt({ item }: { item: ItemCatalogueEntry }) {
  const source = decorationUrl(item.assetId);
  return source ? (
    <img className="fb-item-art" src={source} alt="" />
  ) : (
    <span className="fb-item-art fb-item-art--fallback" aria-hidden="true">
      ✦
    </span>
  );
}
