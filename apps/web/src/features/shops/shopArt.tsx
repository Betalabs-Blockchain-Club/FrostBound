/**
 * The picture of one product, with a fallback. Most pictures are rendered
 * from each product's own model and saved in ./images; a product without one
 * still gets a tile, so a card is never an empty box or a broken image.
 */
const PICTURES = import.meta.glob<string>("./images/*.png", {
  eager: true,
  import: "default",
});

export const pictureOf = (id: string): string | undefined =>
  PICTURES[`./images/${id}.png`];

/** A small symbol for each kind of thing, for products without a picture. */
const SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
  [/lamp|light|garland/, "💡"],
  [/painting|art|frame/, "🖼️"],
  [/clock/, "🕰️"],
  [/trophy/, "🏆"],
  [/globe/, "🔮"],
  [/stocking/, "🧦"],
  [/bear|toy/, "🧸"],
  [/sofa|armchair|chair|bench/, "🛋️"],
  [/table/, "🪑"],
  [/rug|carpet|quilt|bed/, "🧶"],
  [/book/, "📚"],
  [/mirror/, "🪞"],
  [/hat|coat|scarf/, "🎩"],
  [/sign|fence|bauble/, "🎄"],
];

export function symbolFor(id: string): string {
  return SYMBOLS.find(([pattern]) => pattern.test(id))?.[1] ?? "🎁";
}

export function ItemPicture({
  id,
  name,
  decorative = false,
}: {
  id: string;
  name: string;
  /** Decorative pictures carry no alt text (the name is shown beside them). */
  decorative?: boolean;
}) {
  const source = pictureOf(id);
  if (source)
    return <img src={source} alt={decorative ? "" : name} loading="lazy" />;
  return (
    <span
      className="fb-shop__fallback"
      role={decorative ? undefined : "img"}
      aria-label={decorative ? undefined : name}
      aria-hidden={decorative ? true : undefined}
    >
      {symbolFor(id)}
    </span>
  );
}
