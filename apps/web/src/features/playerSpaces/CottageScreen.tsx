import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  COTTAGE_MANIFEST,
  canPlaceInAnchor,
  type CottageConfiguration,
  type CottageSceneId,
  type ItemCatalogueEntry,
  type PlayerInventorySnapshot,
} from "@frostbound/contracts";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "../../components/ui/index.js";
import {
  anchorStyle,
  cottageAspectRatio,
  cottageSceneUrl,
  decorationUrl,
  spriteObjectPosition,
} from "../cottage/cottageAssets.js";
import type { PlayerSpacesApi } from "./api.js";

const CottageModelPreview = lazy(() =>
  import("./CottageModelPreview.js").then((module) => ({
    default: module.CottageModelPreview,
  })),
);

class CottageModelErrorBoundary extends Component<
  { children: ReactNode; onRetry: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="fb-cottage-model__state" role="alert">
          <p>The Polyfork cottage preview could not be loaded.</p>
          <button
            type="button"
            className="secondary"
            onClick={this.props.onRetry}
          >
            Retry preview
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function CottageScreen({ api }: { api: PlayerSpacesApi }) {
  const [configuration, setConfiguration] =
    useState<CottageConfiguration | null>(null);
  const [inventory, setInventory] = useState<PlayerInventorySnapshot | null>(
    null,
  );
  const [catalogue, setCatalogue] = useState<ItemCatalogueEntry[] | null>(null);
  const [scene, setScene] = useState<CottageSceneId>("exterior");
  const [selectedAnchor, setSelectedAnchor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [modelLoaded, setModelLoaded] = useState(false);
  const [modelProgress, setModelProgress] = useState(0);
  const [previewAttempt, setPreviewAttempt] = useState(0);

  async function load() {
    setError(null);
    try {
      const [saved, owned, items] = await Promise.all([
        api.getCottage(),
        api.getInventory(),
        api.getCatalogue(),
      ]);
      setConfiguration(saved);
      setInventory(owned);
      setCatalogue(items);
      setModelLoaded(false);
      setModelProgress(0);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Your cottage could not be loaded.",
      );
    }
  }

  useEffect(() => {
    void load();
  }, [api]);

  const itemsById = useMemo(
    () => new Map(catalogue?.map((item) => [item.id, item]) ?? []),
    [catalogue],
  );
  const onModelLoaded = useCallback(() => setModelLoaded(true), []);
  const onModelProgress = useCallback(
    (progress: number) => setModelProgress(progress),
    [],
  );

  async function saveAnchor(anchorId: string, itemId: string | null) {
    setSaving(true);
    setError(null);
    try {
      setConfiguration(await api.setCottageAnchor(anchorId, itemId));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "That decoration could not be saved.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function purchaseDecoration(itemId: string) {
    setSaving(true);
    setError(null);
    try {
      await api.purchaseCottageDecoration(itemId, crypto.randomUUID());
      const [saved, owned] = await Promise.all([
        api.getCottage(),
        api.getInventory(),
      ]);
      setConfiguration(saved);
      setInventory(owned);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "That decoration could not be purchased.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeVisitVisibility(
    visibility: CottageConfiguration["visitVisibility"],
  ) {
    setSaving(true);
    setError(null);
    try {
      setConfiguration(await api.setCottageVisitVisibility(visibility));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Cottage visit privacy could not be updated.",
      );
    } finally {
      setSaving(false);
    }
  }

  if (error && !configuration)
    return <ErrorState message={error} onRetry={() => void load()} />;
  if (!configuration || !inventory || !catalogue)
    return <LoadingState label="Opening your cottage…" />;

  const anchors = COTTAGE_MANIFEST.anchors.filter(
    (anchor) => anchor.scene === scene,
  );
  const selected = COTTAGE_MANIFEST.anchors.find(
    (anchor) => anchor.id === selectedAnchor,
  );
  const currentItemId = selected
    ? configuration.anchors[selected.id]
    : undefined;
  const compatibleOwned = selected
    ? inventory.ownedItems.filter((owned) => {
        const item = itemsById.get(owned.itemId);
        const placedElsewhere = Object.entries(configuration.anchors).filter(
          ([anchorId, placedItemId]) =>
            anchorId !== selected.id && placedItemId === owned.itemId,
        ).length;
        return (
          item &&
          item.compatibleAnchorIds.includes(selected.id) &&
          canPlaceInAnchor(selected.id, item.category) &&
          (owned.quantity > placedElsewhere || currentItemId === owned.itemId)
        );
      })
    : [];
  const compatibleCatalogue = selected
    ? catalogue.filter(
        (item) =>
          item.available &&
          item.snowflakePrice !== undefined &&
          item.compatibleAnchorIds.includes(selected.id) &&
          canPlaceInAnchor(selected.id, item.category),
      )
    : [];
  const snowflakeBalance =
    inventory.resources.find((resource) => resource.resource === "snowflakes")
      ?.quantity ?? 0;
  const sceneAsset = cottageSceneUrl(scene);

  return (
    <section className="fb-page" aria-labelledby="cottage-title">
      <header className="fb-page-header">
        <div>
          <p className="fb-eyebrow">
            Your assigned home · {configuration.cottageId}
          </p>
          <h1 id="cottage-title" className="fb-page-title">
            Your Cottage
          </h1>
          <p className="fb-page-description">
            Select one of the marked slots to place, replace, or remove an owned
            decoration. The cottage layout and slot positions are fixed.
          </p>
        </div>
      </header>

      <section
        className="fb-cottage-model-card"
        aria-labelledby="cottage-model-title"
      >
        <div>
          <p className="fb-eyebrow">Private fixed-view cottage</p>
          <h2 id="cottage-model-title">Polyfork cottage preview</h2>
          <p>
            This uses the kit&apos;s existing cottage model in a private view.
            The shared village scene remains unchanged; decorations snap only to
            supported, predefined slots.
          </p>
        </div>
        <div className="fb-cottage-model" aria-label="3D cottage preview">
          <CottageModelErrorBoundary
            key={previewAttempt}
            onRetry={() => {
              setModelLoaded(false);
              setModelProgress(0);
              setPreviewAttempt((attempt) => attempt + 1);
            }}
          >
            <Suspense
              fallback={
                <div className="fb-cottage-model__state" role="status">
                  Loading the cottage preview…
                </div>
              }
            >
              <CottageModelPreview
                configuration={configuration}
                catalogue={catalogue}
                onProgress={onModelProgress}
                onLoaded={onModelLoaded}
              />
            </Suspense>
          </CottageModelErrorBoundary>
          {!modelLoaded && (
            <div className="fb-cottage-model__progress" role="status">
              Loading original cottage assets… {modelProgress}%
            </div>
          )}
        </div>
        <p className="fb-cottage-model__privacy">
          Cottage visits are currently{" "}
          <strong>{configuration.visitVisibility}</strong>.
        </p>
        <fieldset className="fb-cottage-visibility">
          <legend>Who can visit your cottage?</legend>
          {(["private", "public"] as const).map((visibility) => (
            <label key={visibility}>
              <input
                type="radio"
                name="cottage-visit-visibility"
                value={visibility}
                checked={configuration.visitVisibility === visibility}
                disabled={saving}
                onChange={() => void changeVisitVisibility(visibility)}
              />
              {visibility === "private"
                ? "Private (only you)"
                : "Public to eligible village residents"}
            </label>
          ))}
        </fieldset>
      </section>

      <div className="fb-scene-tabs" role="group" aria-label="Cottage scene">
        {COTTAGE_MANIFEST.scenes.map((item) => (
          <button
            type="button"
            className={scene === item.id ? "" : "secondary"}
            aria-pressed={scene === item.id}
            key={item.id}
            onClick={() => {
              setScene(item.id);
              setSelectedAnchor(null);
            }}
          >
            {item.label}
          </button>
        ))}
      </div>

      {error && (
        <p role="alert" className="fb-inline-error">
          {error}
        </p>
      )}
      <div className="fb-cottage-layout">
        <div
          className="fb-cottage-scene"
          role="region"
          style={{ aspectRatio: cottageAspectRatio() }}
          aria-label={`Fixed cottage ${scene}`}
        >
          <img
            className="fb-cottage-scene__art"
            src={sceneAsset}
            alt={`Your cottage ${scene}`}
          />
          {anchors.map((anchor) => {
            const placedItemId = configuration.anchors[anchor.id];
            const placedItem = placedItemId
              ? itemsById.get(placedItemId)
              : undefined;
            const sprite = placedItem
              ? decorationUrl(placedItem.assetId)
              : undefined;
            return (
              <button
                type="button"
                key={anchor.id}
                className={`fb-cottage-anchor${selectedAnchor === anchor.id ? " is-selected" : ""}`}
                style={anchorStyle(anchor)}
                aria-label={`${anchor.label}${placedItem ? `, ${placedItem.name}` : ", empty slot"}`}
                aria-pressed={selectedAnchor === anchor.id}
                onClick={() => setSelectedAnchor(anchor.id)}
              >
                {sprite && (
                  <img
                    src={sprite}
                    alt=""
                    style={{ objectPosition: spriteObjectPosition(anchor) }}
                  />
                )}
                <span>{anchor.label}</span>
              </button>
            );
          })}
        </div>

        <aside className="fb-decoration-picker" aria-live="polite">
          {selected ? (
            <>
              <p className="fb-eyebrow">Predefined decoration slot</p>
              <h2>{selected.label}</h2>
              <p>
                Compatible:{" "}
                {selected.allowedCategories.join(", ").replaceAll("_", " ")}
              </p>
              {compatibleOwned.length ? (
                <ul className="fb-decoration-options">
                  {compatibleOwned.map((owned) => {
                    const item = itemsById.get(owned.itemId)!;
                    return (
                      <li key={owned.itemId}>
                        <button
                          type="button"
                          className="secondary"
                          disabled={saving}
                          aria-pressed={currentItemId === owned.itemId}
                          onClick={() =>
                            void saveAnchor(selected.id, owned.itemId)
                          }
                        >
                          {item.name} · owned {owned.quantity}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <EmptyState
                  title="No compatible owned decorations"
                  message="Items appear here only after the server grants them to your inventory."
                />
              )}
              {compatibleCatalogue.length > 0 && (
                <section aria-label="Decoration market">
                  <h3>Buy a compatible decoration</h3>
                  <p>
                    Balance: {snowflakeBalance} Snowflakes. Purchases use
                    Snowflakes and do not initiate blockchain transactions.
                  </p>
                  <ul className="fb-decoration-options">
                    {compatibleCatalogue.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          className="secondary"
                          disabled={
                            saving ||
                            snowflakeBalance < (item.snowflakePrice ?? 0)
                          }
                          onClick={() => void purchaseDecoration(item.id)}
                        >
                          Buy {item.name} · {item.snowflakePrice} Snowflakes
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {currentItemId && (
                <button
                  type="button"
                  className="secondary"
                  disabled={saving}
                  onClick={() => void saveAnchor(selected.id, null)}
                >
                  Remove decoration
                </button>
              )}
              {saving && <p role="status">Saving your cottage…</p>}
            </>
          ) : (
            <>
              <p className="fb-eyebrow">Decoration picker</p>
              <h2>Select a slot</h2>
              <p>Choose a highlighted, predefined slot in the cottage scene.</p>
            </>
          )}
        </aside>
      </div>
      <section className="fb-anchor-list">
        <h2 className="fb-section-title">Slots in this scene</h2>
        <ul>
          {anchors.map((anchor) => (
            <li key={anchor.id}>
              <button
                type="button"
                className="secondary"
                aria-pressed={selectedAnchor === anchor.id}
                onClick={() => setSelectedAnchor(anchor.id)}
              >
                {anchor.label}
                {configuration.anchors[anchor.id] && (
                  <span>
                    {" "}
                    ·{" "}
                    {itemsById.get(configuration.anchors[anchor.id]!)?.name ??
                      "Decoration placed"}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </section>
  );
}
