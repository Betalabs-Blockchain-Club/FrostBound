import { confirmPurchase } from "../checkout/confirmPurchase.js";
/**
 * One shop's catalogue: picture cards, a turnable preview and buying with Play
 * Snowflakes through the server. Each purchase counts towards the player level.
 */
import { Snowflakes } from "../../components/ui/Snowflakes.js";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import type { ItemCatalogueEntry, ItemId } from "@frostbound/contracts";
import { CottageModelPreview } from "../playerSpaces/CottageModelPreview.js";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import {
  loadPreference,
  savePreference,
  useStore,
  type Store,
} from "../pastimes/store.js";
import { ProductModel } from "./ProductModel.js";
import { SHOP_PRODUCTS, lookOf, type Shop } from "./products.js";
import { LIGHT_COLOURS, type Effect, type ShopState } from "./store.js";
import { ItemPicture } from "./shopArt.js";
import "./shops.css";

interface Stock {
  items: ItemCatalogueEntry[];
  owned: Set<ItemId>;
  money: number;
  /** The player's level, for items that open at a higher one. */
  level: number;
}

const BOX_COLOURS = ["#b3314a", "#2f6b4f", "#2b3a67", "#e8b84a"];

export function ShopPanel({
  shop,
  store,
  api,
  onClose,
}: {
  shop: Shop;
  store: Store<ShopState>;
  api: PlayerSpacesApi;
  onClose: () => void;
}) {
  const { selected, colour, effect } = useStore(store);
  const [stock, setStock] = useState<Stock | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [cottage, setCottage] = useState<Awaited<
    ReturnType<PlayerSpacesApi["getCottage"]>
  > | null>(null);
  // The gift box or bundle being put together, remembered on this device.
  const bundles = shop.id === "candy-shop" || shop.id === "market-stall";
  const bundleKey = `bundle.${shop.id}`;
  const [bundle, setBundle] = useState(() =>
    loadPreference(bundleKey, {
      colour: BOX_COLOURS[0]!,
      items: [] as string[],
    }),
  );
  const keepBundle = (next: typeof bundle) => {
    setBundle(next);
    savePreference(bundleKey, next);
  };

  const load = useCallback(async () => {
    const [items, inventory, mine] = await Promise.all([
      api.getCatalogue(),
      api.getInventory(),
      api.getLevel().catch(() => null),
    ]);
    setStock({
      level: mine?.level ?? 1,
      items,
      owned: new Set(inventory.ownedItems.map((item) => item.itemId)),
      money:
        inventory.resources.find((r) => r.resource === "snowflakes")
          ?.quantity ?? 0,
    });
  }, [api]);

  useEffect(() => {
    load().catch(() => setMessage("The shop could not be opened. Try again."));
  }, [load]);

  const sold = SHOP_PRODUCTS[shop.id].flatMap(([id]) => {
    const item = stock?.items.find((entry) => entry.id === id);
    return item ? [item] : [];
  });
  const item = sold.find((entry) => entry.id === selected) ?? sold[0];

  async function buy(ids: ItemId[]) {
    setBusy(true);
    setMessage("");
    try {
      const approval = await confirmPurchase(api, ids);
      if (!approval) return;
      // One server purchase each; a repeat of the same request is harmless.
      for (const id of ids)
        await api.purchaseCottageDecoration(
          id,
          `shop-${crypto.randomUUID()}`,
          approval,
        );
      setMessage("Bought. You'll find it in your inventory.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "That purchase did not go through.",
      );
    } finally {
      await load().catch(() => {});
      window.dispatchEvent(new Event("fb:rewards"));
      setBusy(false);
    }
  }

  const unownedCost = (ids: string[]) =>
    sold
      .filter((e) => ids.includes(e.id) && !stock!.owned.has(e.id))
      .reduce((sum, e) => sum + (e.snowflakePrice ?? 0), 0);

  async function placeTree(id: ItemId) {
    setBusy(true);
    try {
      setCottage(await api.setCottageAnchor("cottage_front_yard", id));
      setMessage("Planted in your cottage's front yard.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not plant it.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="fb-shop" aria-label={shop.name}>
      <header>
        <div>
          <h2>{shop.name}</h2>
          <p>
            <strong>{shop.keeperName}:</strong> “{shop.greeting}”
          </p>
        </div>
        {stock && (
          <span data-testid="shop-money">
            <Snowflakes amount={stock.money} />
          </span>
        )}
        <button type="button" onClick={onClose}>
          Leave shop
        </button>
      </header>

      {!stock && <p role="status">{message || "Setting out the stock…"}</p>}

      {stock && item && (
        <div className="fb-shop__body">
          <div className="fb-shop__detail" data-testid="shop-detail">
            <div className="fb-shop__preview">
              <Canvas
                key={item.id}
                dpr={[1, 1.5]}
                camera={{ position: [0, 1, 2.6], fov: 40 }}
                aria-label={`3D preview of ${item.name}`}
              >
                <ambientLight intensity={1.6} />
                <directionalLight position={[2, 4, 3]} intensity={2} />
                <Suspense fallback={null}>
                  <group position={[0, -0.7, 0]}>
                    <ProductModel
                      look={lookOf(item.id)!}
                      size={1.4}
                      {...(shop.id === "lights-shop" ? { colour, effect } : {})}
                    />
                  </group>
                </Suspense>
                <OrbitControls
                  target={[0, 0, 0]}
                  enablePan={false}
                  minDistance={1.4}
                  maxDistance={4.5}
                  autoRotate
                  autoRotateSpeed={2}
                />
              </Canvas>
              <span>Drag to turn · pinch or scroll to zoom</span>
            </div>
            <h3>{item.name}</h3>
            <p>{item.description}</p>
            <p>
              <strong>
                <Snowflakes amount={item.snowflakePrice ?? 0} />
              </strong>{" "}
              · {stock.owned.has(item.id) ? "Owned" : "Not owned"}
              {(item.requiredLevel ?? 0) > 1 && (
                <>
                  {" "}
                  ·{" "}
                  <span className="fb-shop__level">
                    {stock.level >= item.requiredLevel!
                      ? `Level ${item.requiredLevel}`
                      : `🔒 Level ${item.requiredLevel}`}
                  </span>
                </>
              )}
            </p>
            <div className="fb-shop__row">
              <button
                type="button"
                className="fb-shop__buy"
                disabled={
                  busy ||
                  stock.owned.has(item.id) ||
                  stock.level < (item.requiredLevel ?? 1) ||
                  stock.money < (item.snowflakePrice ?? 0)
                }
                onClick={() => void buy([item.id])}
              >
                {stock.owned.has(item.id)
                  ? "Owned"
                  : stock.level < (item.requiredLevel ?? 1)
                    ? `Reach level ${item.requiredLevel}`
                    : stock.money < (item.snowflakePrice ?? 0)
                      ? "Not enough Snowflakes"
                      : "Buy"}
              </button>
              {shop.id === "tree-lot" && (
                <button
                  type="button"
                  onClick={() =>
                    void api
                      .getCottage()
                      .then(setCottage)
                      .catch(() => setMessage("Your cottage could not load."))
                  }
                >
                  See it at my cottage
                </button>
              )}
              {bundles && (
                <button
                  type="button"
                  aria-pressed={bundle.items.includes(item.id)}
                  onClick={() =>
                    keepBundle({
                      ...bundle,
                      items: bundle.items.includes(item.id)
                        ? bundle.items.filter((i) => i !== item.id)
                        : [...bundle.items, item.id].slice(-4),
                    })
                  }
                >
                  {bundle.items.includes(item.id) ? "Take out of" : "Add to"}{" "}
                  {shop.id === "candy-shop" ? "gift box" : "bundle"}
                </button>
              )}
            </div>
            <p role="status">{message}</p>

            {shop.id === "lights-shop" && (
              <div className="fb-shop__tool">
                <div className="fb-shop__row" role="group" aria-label="Colour">
                  {LIGHT_COLOURS.map(([name, value]) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={name}
                      aria-pressed={colour === value}
                      className="fb-shop__swatch"
                      style={{ background: value }}
                      onClick={() => store.set({ colour: value })}
                    />
                  ))}
                </div>
                <div className="fb-shop__row" role="group" aria-label="Pattern">
                  {(["steady", "twinkle", "chase"] as Effect[]).map((value) => (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={effect === value}
                      onClick={() => store.set({ effect: value })}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {bundles && (
              <div className="fb-shop__tool">
                <h3>
                  {shop.id === "candy-shop" ? "Your gift box" : "Your bundle"}
                </h3>
                <div
                  className="fb-shop__box"
                  style={{ borderColor: bundle.colour }}
                  data-testid="shop-bundle"
                >
                  {bundle.items.length === 0 && <span>Empty (holds 4)</span>}
                  {bundle.items.map((id) => {
                    const entry = sold.find((e) => e.id === id);
                    return entry ? (
                      <ItemPicture key={id} id={entry.id} name={entry.name} />
                    ) : null;
                  })}
                </div>
                <div
                  className="fb-shop__row"
                  role="group"
                  aria-label="Wrapping colour"
                >
                  {BOX_COLOURS.map((value, i) => (
                    <button
                      key={value}
                      type="button"
                      aria-label={`Wrapping ${i + 1}`}
                      aria-pressed={bundle.colour === value}
                      className="fb-shop__swatch"
                      style={{ background: value }}
                      onClick={() => keepBundle({ ...bundle, colour: value })}
                    />
                  ))}
                </div>
                {unownedCost(bundle.items) > 0 && (
                  <button
                    type="button"
                    disabled={busy || stock.money < unownedCost(bundle.items)}
                    onClick={() =>
                      void buy(
                        bundle.items.filter((id) => !stock.owned.has(id)),
                      )
                    }
                  >
                    Buy what's missing ·{" "}
                    <Snowflakes amount={unownedCost(bundle.items)} />
                  </button>
                )}
              </div>
            )}

            {shop.id === "tree-lot" && cottage && (
              <div className="fb-shop__tool">
                <h3>At your cottage</h3>
                <div className="fb-shop__cottage">
                  <CottageModelPreview
                    configuration={{
                      ...cottage,
                      anchors: {
                        ...cottage.anchors,
                        cottage_front_yard: item.id,
                      },
                    }}
                    catalogue={stock.items}
                    onProgress={() => {}}
                    onLoaded={() => {}}
                  />
                </div>
                {stock.owned.has(item.id) ? (
                  <button
                    type="button"
                    disabled={
                      busy || cottage.anchors.cottage_front_yard === item.id
                    }
                    onClick={() => void placeTree(item.id)}
                  >
                    {cottage.anchors.cottage_front_yard === item.id
                      ? "Planted"
                      : "Plant it in my yard"}
                  </button>
                ) : (
                  <p>A preview only. Buy the tree to plant it.</p>
                )}
              </div>
            )}
          </div>

          <ul className="fb-shop__cards">
            {sold.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-pressed={entry.id === item.id}
                  onClick={() => {
                    setMessage("");
                    store.set({ selected: entry.id });
                  }}
                >
                  <ItemPicture id={entry.id} name={entry.name} decorative />
                  <strong>{entry.name}</strong>
                  <small>{entry.description}</small>
                  <span>
                    <Snowflakes amount={entry.snowflakePrice ?? 0} /> ·{" "}
                    {stock.owned.has(entry.id) ? "Owned" : "Not owned"}
                  </span>
                  <em>{entry.id === item.id ? "Selected" : "Preview"}</em>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
