/** The numbers behind the snowfall; see `Snowfall.tsx` for the drawing. */

export interface SnowLayer {
  count: number;
  /** How far the layer reaches from its centre, which sits this far ahead. */
  radius: number;
  /** Flake size; distant ones are bigger so that they still show. */
  size: number;
  opacity: number;
}

/** Near flakes for depth, a middle fall, and a veil over the distant hills. */
const LAYERS: readonly SnowLayer[] = [
  { count: 2000, radius: 18, size: 1, opacity: 0.95 },
  { count: 5000, radius: 60, size: 2, opacity: 0.85 },
  { count: 6000, radius: 170, size: 4, opacity: 0.75 },
];

export function snowLayers(
  mobile: boolean,
  reducedMotion: boolean,
): SnowLayer[] {
  const share = reducedMotion ? 0.15 : mobile ? 0.35 : 1;
  return LAYERS.map((layer) => ({
    ...layer,
    count: Math.round(layer.count * share),
  }));
}

/** Ground speed of the air, slowly swinging and gusting about one heading. */
export function windAt(time: number, strength: number): [number, number] {
  const heading =
    0.6 + 0.35 * Math.sin(time * 0.037) + 0.15 * Math.sin(time * 0.11);
  const gust = 1 + 0.25 * Math.sin(time * 0.23) * Math.sin(time * 0.07);
  const speed = strength * 0.5 * gust;
  return [Math.cos(heading) * speed, Math.sin(heading) * speed];
}

export const seeded = (n: number) => {
  const x = Math.sin(n * 12.9898 + 4.1) * 43758.5453;
  return x - Math.floor(x);
};
