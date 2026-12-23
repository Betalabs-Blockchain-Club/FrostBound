import { confirmPurchase } from "../checkout/confirmPurchase.js";
import { LevelCard } from "../levels/LevelCards.js";
/**
 * The wardrobe panel. The character it dresses is the one standing in the 3D
 * room: the look being tried is published to the avatar store.
 */
import { Snowflakes } from "../../components/ui/Snowflakes.js";
import { useCallback, useEffect, useState } from "react";
import {
  AVATAR_BODIES,
  AVATAR_OUTFITS,
  MAX_SAVED_OUTFITS,
  fitsBody,
  wardrobeInventoryId,
  wardrobeItem,
  type AvatarAppearance,
  type AvatarTint,
  type SavedOutfit,
  type WardrobeItem,
} from "@frostbound/contracts";
import type { PlayerSpacesApi } from "../playerSpaces/api.js";
import { useStore } from "../pastimes/store.js";
import { BODY_NAMES, CATEGORIES, hairFor, putOn, trail } from "./categories.js";
import { appearanceStore, retryAvatar } from "./store.js";
import { useOutfitThumbnail, useThumbnail } from "./thumbnails.js";
import "./avatar.css";

const SWATCHES = [
  "#c8393f",
  "#e07a2f",
  "#e8b84a",
  "#2f8f4e",
  "#2f6fb0",
  "#3b3f8f",
  "#7d6aa8",
  "#d96f9a",
  "#f1ece0",
  "#7a7f89",
  "#4a3526",
  "#222430",
];
const PALETTES: Partial<Record<AvatarTint, string[]>> = {
  skin: ["#f4cfae", "#e3ac86", "#c68a63", "#a06a45", "#7a4b2e", "#4f301f"],
  irises: ["#2b1c12", "#5a3a22", "#2f6f4a", "#2f5f9a", "#6b7480", "#7a5c2e"],
};
function Tile({
  item,
  body,
  worn,
  owned,
  selected,
  onPick,
}: {
  item: WardrobeItem;
  body: AvatarAppearance["body"];
  worn: boolean;
  owned: boolean;
  selected: boolean;
  onPick: () => void;
}) {
  const picture = useThumbnail(item.id, body);
  return (
    <button
      type="button"
      className="fb-tile"
      data-item={item.id}
      data-owned={owned}
      aria-pressed={selected}
      onClick={onPick}
    >
      {picture ? (
        <img src={picture} alt="" width={64} height={64} />
      ) : (
        <span className="fb-tile__blank" />
      )}
      <span>{item.name}</span>
      <small>
        {worn ? (
          "Wearing"
        ) : owned ? (
          "Owned"
        ) : (
          <Snowflakes amount={item.price} />
        )}
      </small>
    </button>
  );
}

function OutfitTile({
  name,
  look,
  onPick,
}: {
  name: string;
  look: AvatarAppearance;
  onPick: () => void;
}) {
  const picture = useOutfitThumbnail(look);
  return (
    <button type="button" className="fb-tile" onClick={onPick}>
      {picture ? (
        <img src={picture} alt="" width={64} height={64} />
      ) : (
        <span className="fb-tile__blank" />
      )}
      <span>{name}</span>
    </button>
  );
}

function Swatches({
  tint,
  value,
  onChange,
}: {
  tint: AvatarTint;
  value: string | undefined;
  onChange: (colour: string | undefined) => void;
}) {
  return (
    <div className="fb-wardrobe__row" role="group" aria-label="Colour">
      {(PALETTES[tint] ?? SWATCHES).map((colour) => (
        <button
          key={colour}
          type="button"
          className="fb-wardrobe__swatch"
          aria-label={`Colour ${colour}`}
          aria-pressed={value === colour}
          style={{ background: colour }}
          onClick={() => onChange(colour)}
        />
      ))}
      <button type="button" onClick={() => onChange(undefined)}>
        Original
      </button>
    </div>
  );
}

/** A look as text, whatever order its parts were set in. */
const stable = (look: AvatarAppearance) =>
  JSON.stringify([
    look.body,
    Object.entries(look.wear).sort(),
    Object.entries(look.colours).sort(),
  ]);

const withColour = (
  colours: AvatarAppearance["colours"],
  tint: AvatarTint,
  colour: string | undefined,
) => {
  const next = { ...colours };
  if (colour) next[tint] = colour;
  else delete next[tint];
  return next;
};

export default function DressingRoom({
  api,
  onProfile,
  onClose,
}: {
  api: PlayerSpacesApi;
  /** Opens the display name and profile picture form. */
  onProfile: () => void;
  onClose: () => void;
}) {
  const { look: saved, failed } = useStore(appearanceStore);
  const [look, setLook] = useState<AvatarAppearance>(saved);
  const [path, setPath] = useState<string[]>(["outfits"]);
  const [selected, setSelected] = useState<string | null>(null);
  const [owned, setOwned] = useState<Set<string>>(new Set());
  const [money, setMoney] = useState(0);
  const [outfits, setOutfits] = useState<SavedOutfit[]>([]);
  const [outfitName, setOutfitName] = useState("");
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
    refresh().catch(() => setMessage("Your wardrobe could not be loaded."));
    api.getOutfits().then(setOutfits, () => {});
    api.getAvatar().then(
      (current) => {
        appearanceStore.set({ look: current });
        setLook(current);
      },
      () => setMessage("Your saved look could not be loaded."),
    );
  }, [api, refresh]);
  // The character in the room wears what is being tried, until this closes.
  useEffect(() => appearanceStore.set({ preview: look }), [look]);
  useEffect(() => () => appearanceStore.set({ preview: null, turn: 0 }), []);

  const has = (item: WardrobeItem) =>
    item.price === 0 || owned.has(wardrobeInventoryId(item.id));
  const locked = Object.values(look.wear)
    .map((id) => wardrobeItem(id)!)
    .filter((item) => !has(item));
  const changed = stable(look) !== stable(saved);
  const nodes = trail(path);
  const node = nodes.at(-1);
  const choices = node?.children;
  const item = selected ? wardrobeItem(selected) : undefined;
  const wearing = item && look.wear[item.slot] === item.id;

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
  const persist = async (next: AvatarAppearance) => {
    const stored = await api.saveAvatar(next);
    appearanceStore.set({ look: stored });
  };
  /** Saves just this piece onto the saved look, leaving other try-ons alone. */
  const equip = (target: WardrobeItem, on: boolean) =>
    run(async () => {
      const patch = (from: AvatarAppearance): AvatarAppearance => {
        const wear = on ? putOn(from.wear, target) : { ...from.wear };
        if (!on && wear[target.slot] === target.id) delete wear[target.slot];
        const colours = on
          ? withColour(from.colours, target.slot, look.colours[target.slot])
          : from.colours;
        return { ...from, wear, colours };
      };
      await persist(patch({ ...saved, body: look.body }));
      setLook(patch(look));
      return `${target.name} ${on ? "equipped" : "taken off"}.`;
    });
  const buy = (target: WardrobeItem) =>
    run(async () => {
      const id = wardrobeInventoryId(target.id);
      const approval = await confirmPurchase(api, [id]);
      if (!approval) return "Nothing was bought.";
      await api.purchaseCottageDecoration(
        id,
        `wear-${crypto.randomUUID()}`,
        approval,
      );
      await refresh();
      window.dispatchEvent(new Event("fb:rewards"));
      return `${target.name} is yours.`;
    });
  const preview = (target: WardrobeItem) => {
    setSelected(target.id);
    setLook({ ...look, wear: putOn(look.wear, target) });
    setMessage("");
  };
  const restore = (outfit: Pick<SavedOutfit, "wear" | "colours">) => {
    const keep = <T,>(from: T, keys: (keyof T)[]) =>
      Object.fromEntries(
        keys.flatMap((key) => (from[key] ? [[key, from[key]]] : [])),
      ) as Partial<T>;
    setLook({
      ...look,
      wear: Object.fromEntries(
        Object.entries({
          ...keep(look.wear, ["hair", "face"]),
          ...outfit.wear,
        }).filter(([, id]) => fitsBody(id!, look.body)),
      ),
      colours: {
        ...keep(look.colours, ["skin", "hair", "irises"]),
        ...outfit.colours,
      },
    });
    setMessage("Trying it on. Save look to keep it.");
  };
  const changeBody = (body: AvatarAppearance["body"]) => {
    const wear = Object.fromEntries(
      Object.entries(look.wear).filter(([, id]) => fitsBody(id, body)),
    );
    // Each presentation starts from one of its own hair styles.
    if (wear.hair && !hairFor(body).includes(wear.hair))
      wear.hair = hairFor(body)[0]!;
    setLook({ ...look, body, wear });
  };
  const keepOutfits = (next: SavedOutfit[], done: string) =>
    run(async () => {
      setOutfits(await api.saveOutfits(next));
      setOutfitName("");
      return done;
    });

  return (
    <section className="fb-wardrobe" aria-label="Dressing room">
      <header className="fb-wardrobe__header">
        <h2>Dressing room</h2>
        <span data-testid="wardrobe-money">
          <Snowflakes amount={money} />
        </span>
        <button type="button" onClick={onProfile}>
          Name &amp; picture
        </button>
        <button
          type="button"
          aria-label="Close dressing room"
          onClick={onClose}
        >
          ✕
        </button>
      </header>
      <LevelCard api={api} />

      <nav className="fb-wardrobe__tabs" aria-label="Wardrobe categories">
        {CATEGORIES.map((category) => (
          <button
            key={category.id}
            type="button"
            aria-pressed={path[0] === category.id}
            onClick={() => setPath([category.id])}
          >
            {category.name}
          </button>
        ))}
      </nav>
      <p className="fb-wardrobe__wearing" data-testid="wearing">
        Wearing:{" "}
        {Object.values(look.wear)
          .map((id) => wardrobeItem(id)!.name)
          .join(", ") || "nothing yet"}
      </p>
      {failed && (
        <p role="alert" className="fb-wardrobe__row">
          Your character could not be loaded.
          <button type="button" onClick={retryAvatar}>
            Try again
          </button>
        </p>
      )}
      {path.length > 1 && (
        <div className="fb-wardrobe__crumbs" aria-label="Breadcrumbs">
          <button type="button" onClick={() => setPath(path.slice(0, -1))}>
            ← Back
          </button>
          <span data-testid="breadcrumbs">
            {nodes.map((entry) => entry.name).join(" › ")}
          </span>
        </div>
      )}

      <div className="fb-wardrobe__body">
        {choices && (
          <div className="fb-wardrobe__folders">
            {choices.map((child) => (
              <button
                key={child.id}
                type="button"
                onClick={() => setPath([...path, child.id])}
              >
                {child.name} ›
              </button>
            ))}
          </div>
        )}
        {node?.items && (
          <div className="fb-wardrobe__grid" data-testid="wardrobe-items">
            {node.items(look.body).map((id) => {
              const entry = wardrobeItem(id)!;
              return (
                <Tile
                  key={id}
                  item={entry}
                  body={look.body}
                  worn={saved.wear[entry.slot] === id}
                  owned={has(entry)}
                  selected={selected === id}
                  onPick={() => preview(entry)}
                />
              );
            })}
          </div>
        )}
        {node?.id === "hair-colour" && (
          <Swatches
            tint="hair"
            value={look.colours.hair}
            onChange={(colour) =>
              setLook({
                ...look,
                colours: withColour(look.colours, "hair", colour),
              })
            }
          />
        )}
        {node?.id === "face" &&
          (
            [
              ["skin", "Skin"],
              ["irises", "Eyes"],
            ] as const
          ).map(([tint, label]) => (
            <div key={tint}>
              <span>{label}</span>
              <Swatches
                tint={tint}
                value={look.colours[tint]}
                onChange={(colour) =>
                  setLook({
                    ...look,
                    colours: withColour(look.colours, tint, colour),
                  })
                }
              />
            </div>
          ))}
        {node?.id === "body" && (
          <div className="fb-wardrobe__row" role="group" aria-label="Body">
            {AVATAR_BODIES.map((body) => (
              <button
                key={body}
                type="button"
                aria-pressed={look.body === body}
                onClick={() => changeBody(body)}
              >
                {BODY_NAMES[body]}
              </button>
            ))}
          </div>
        )}
        {node?.id === "outfits" && (
          <>
            <div className="fb-wardrobe__grid">
              {AVATAR_OUTFITS.map((outfit) => (
                <OutfitTile
                  key={outfit.id}
                  name={outfit.name}
                  look={{
                    body: look.body,
                    wear: {
                      hair: look.wear.hair ?? hairFor(look.body)[0]!,
                      ...outfit.wear,
                    },
                    colours: outfit.colours,
                  }}
                  onPick={() => restore(outfit)}
                />
              ))}
            </div>
            <ul className="fb-wardrobe__outfits" aria-label="Your outfits">
              {outfits.map((outfit) => (
                <li key={outfit.name}>
                  <button type="button" onClick={() => restore(outfit)}>
                    {outfit.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${outfit.name}`}
                    disabled={busy}
                    onClick={() =>
                      void keepOutfits(
                        outfits.filter((other) => other !== outfit),
                        `${outfit.name} deleted.`,
                      )
                    }
                  >
                    Delete
                  </button>
                </li>
              ))}
            </ul>
            <form
              className="fb-wardrobe__row"
              onSubmit={(event) => {
                event.preventDefault();
                const name = outfitName.trim();
                void keepOutfits(
                  [
                    ...outfits.filter((other) => other.name !== name),
                    { name, wear: look.wear, colours: look.colours },
                  ],
                  `${name} saved.`,
                );
              }}
            >
              <input
                aria-label="Outfit name"
                placeholder="Name this outfit"
                maxLength={24}
                value={outfitName}
                onChange={(event) => setOutfitName(event.target.value)}
              />
              <button
                type="submit"
                disabled={
                  busy ||
                  !outfitName.trim() ||
                  locked.length > 0 ||
                  outfits.length >= MAX_SAVED_OUTFITS
                }
              >
                Save outfit
              </button>
            </form>
          </>
        )}
      </div>

      <footer className="fb-wardrobe__footer">
        {item && (
          <div className="fb-wardrobe__detail" data-testid="wardrobe-detail">
            <strong>{item.name}</strong>
            <span>
              {has(item) ? (
                wearing ? (
                  "Owned · on your character"
                ) : (
                  "Owned"
                )
              ) : (
                <>
                  Locked · <Snowflakes amount={item.price} />
                </>
              )}
            </span>
            <div className="fb-wardrobe__row">
              {!wearing && (
                <button type="button" onClick={() => preview(item)}>
                  Preview
                </button>
              )}
              {has(item) && saved.wear[item.slot] !== item.id && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void equip(item, true)}
                >
                  Equip
                </button>
              )}
              {(wearing || saved.wear[item.slot] === item.id) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (saved.wear[item.slot] === item.id)
                      void equip(item, false);
                    else {
                      const wear = { ...look.wear };
                      delete wear[item.slot];
                      setLook({ ...look, wear });
                    }
                  }}
                >
                  {has(item) ? "Unequip" : "Take off"}
                </button>
              )}
              {!has(item) && (
                <button
                  type="button"
                  disabled={busy || money < item.price}
                  onClick={() => void buy(item)}
                >
                  Purchase · <Snowflakes amount={item.price} />
                </button>
              )}
            </div>
            {has(item) && wearing && (
              <Swatches
                tint={item.slot}
                value={look.colours[item.slot]}
                onChange={(colour) =>
                  setLook({
                    ...look,
                    colours: withColour(look.colours, item.slot, colour),
                  })
                }
              />
            )}
          </div>
        )}
        <div className="fb-wardrobe__row">
          <button
            type="button"
            className="fb-wardrobe__save"
            disabled={busy || !changed || locked.length > 0}
            onClick={() =>
              void run(async () => {
                await persist(look);
                return "Saved. This is you everywhere now.";
              })
            }
          >
            Save look
          </button>
          <button
            type="button"
            disabled={!changed}
            onClick={() => setLook(saved)}
          >
            Restore saved
          </button>
          {[-1, 1].map((way) => (
            <button
              key={way}
              type="button"
              aria-label={way < 0 ? "Turn left" : "Turn right"}
              onClick={() =>
                appearanceStore.set((state) => ({
                  turn: state.turn + (way * Math.PI) / 4,
                }))
              }
            >
              {way < 0 ? "↶" : "↷"}
            </button>
          ))}
        </div>
        {locked.length > 0 && (
          <p>
            Trying on{" "}
            {locked.map((entry) => entry.name.toLowerCase()).join(", ")}. Buy it
            to keep it.
          </p>
        )}
        <p role="status">{message}</p>
        <p className="fb-wardrobe__credit">
          Clothing from the Polyfork wardrobe. Animations by vinish.dev, CC BY
          4.0.
        </p>
      </footer>
    </section>
  );
}
