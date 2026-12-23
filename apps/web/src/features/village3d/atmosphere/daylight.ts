/** The village's look at a given local hour. Pure data, no rendering. */

export type DayPhase = "night" | "sunrise" | "day" | "sunset";

export interface Daylight {
  phase: DayPhase;
  skyTop: string;
  skyHorizon: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  keyColor: string;
  keyIntensity: number;
  stars: number;
  /** 0 = streetlights and windows off, 1 = fully lit. */
  lamps: number;
}

type Keyframe = Omit<Daylight, "phase" | "lamps">;

const NIGHT: Keyframe = {
  skyTop: "#060b1f",
  skyHorizon: "#24365c",
  hemiSky: "#7f93cc",
  hemiGround: "#2c3658",
  hemiIntensity: 1.4,
  keyColor: "#a9c1f5",
  keyIntensity: 0.8,
  stars: 1,
};
const SUNRISE: Keyframe = {
  skyTop: "#5a74ad",
  skyHorizon: "#f6b08a",
  hemiSky: "#dcc6d6",
  hemiGround: "#6b6785",
  hemiIntensity: 1.35,
  keyColor: "#ffba85",
  keyIntensity: 1.5,
  stars: 0.15,
};
const DAY: Keyframe = {
  skyTop: "#5f98d6",
  skyHorizon: "#cfe1f1",
  hemiSky: "#e8f2ff",
  hemiGround: "#687386",
  hemiIntensity: 1.6,
  keyColor: "#fff0d6",
  keyIntensity: 2.1,
  stars: 0,
};
const SUNSET: Keyframe = {
  skyTop: "#3f4a85",
  skyHorizon: "#f28c62",
  hemiSky: "#d9a9bd",
  hemiGround: "#57537a",
  hemiIntensity: 1.25,
  keyColor: "#ff9d5c",
  keyIntensity: 1.4,
  stars: 0.15,
};

/** Winter hours, in local time. */
const TIMELINE: readonly (readonly [number, Keyframe])[] = [
  [0, NIGHT],
  [5.75, NIGHT],
  [7, SUNRISE],
  [8.75, DAY],
  [15.75, DAY],
  [17.25, SUNSET],
  [18.75, NIGHT],
  [24, NIGHT],
];

export const smoothstep = (from: number, to: number, value: number) => {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

export function mixHex(a: string, b: string, t: number): string {
  const channel = (hex: string, i: number) =>
    parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2]
    .map((i) =>
      Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function phaseAt(hour: number): DayPhase {
  if (hour >= 6.25 && hour < 8.25) return "sunrise";
  if (hour >= 8.25 && hour < 16.5) return "day";
  if (hour >= 16.5 && hour < 18.25) return "sunset";
  return "night";
}

export function daylightAt(hour: number): Daylight {
  const h = ((hour % 24) + 24) % 24;
  const next = TIMELINE.findIndex(([at]) => at > h);
  const [fromHour, from] = TIMELINE[next - 1]!;
  const [toHour, to] = TIMELINE[next]!;
  const t = smoothstep(fromHour, toHour, h);
  const number = (key: "hemiIntensity" | "keyIntensity" | "stars") =>
    from[key] + (to[key] - from[key]) * t;
  const color = (
    key: "skyTop" | "skyHorizon" | "hemiSky" | "hemiGround" | "keyColor",
  ) => mixHex(from[key], to[key], t);
  return {
    phase: phaseAt(h),
    skyTop: color("skyTop"),
    skyHorizon: color("skyHorizon"),
    hemiSky: color("hemiSky"),
    hemiGround: color("hemiGround"),
    hemiIntensity: number("hemiIntensity"),
    keyColor: color("keyColor"),
    keyIntensity: number("keyIntensity"),
    stars: number("stars"),
    // On through dusk and the night, off again once the morning is bright.
    lamps: h < 12 ? 1 - smoothstep(7, 7.75, h) : smoothstep(16.5, 17.25, h),
  };
}

/** Direction towards the light that casts shadows: the sun, else the moon. */
export function keyLightDirection(hour: number): [number, number, number] {
  const t = (hour - 7) / (18 - 7);
  if (t <= 0 || t >= 1) return [-0.45, 0.8, 0.45];
  const elevation = 0.35 + Math.sin(Math.PI * t) * 0.55;
  const azimuth = Math.PI * (0.05 + 0.9 * t);
  return [
    Math.cos(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.sin(azimuth) * Math.cos(elevation),
  ];
}

/** How the sky looks on a celebration night: the Festive and Grand stages. */
export interface CelebrationSky {
  top: string;
  mid: string;
  horizon: string;
  /** The village's own light, warming the horizon towards it. */
  glow: string;
  glowStrength: number;
  milky: number;
  /** How many of the star field's points show, 0..1. */
  stars: number;
  /** The moon's size on the sky. */
  moon: number;
}

const FESTIVE_NIGHT: CelebrationSky = {
  top: "#070d2e",
  mid: "#16296b",
  horizon: "#33478f",
  glow: "#d79a52",
  glowStrength: 0.42,
  milky: 0.18,
  stars: 0.6,
  moon: 0.02,
};
// Deeper and more violet overhead, with a richer, warmer horizon: not just
// brighter, a different night.
const GRAND_NIGHT: CelebrationSky = {
  top: "#050625",
  mid: "#1f1a66",
  horizon: "#3b3a96",
  glow: "#ffc466",
  glowStrength: 0.7,
  milky: 0.45,
  stars: 1,
  moon: 0.03,
};

/**
 * The sky for a stage, or null before Festive. `night` is how far into the
 * dark the real sky has come (0 by day, 1 at night); the celebration sky takes
 * over as dusk falls, and by day the ordinary sky is kept.
 */
export function celebrationSky(
  stage: number,
  night: number,
): (CelebrationSky & { weight: number }) | null {
  if (stage < 3) return null;
  const to = stage >= 4 ? GRAND_NIGHT : FESTIVE_NIGHT;
  return { ...to, weight: night };
}

/** The daylight blended towards the night's, for the celebration sky. */
export function towardsNight(day: Daylight, weight: number): Daylight {
  const night = daylightAt(0);
  const t = Math.min(1, Math.max(0, weight));
  const n = (a: number, b: number) => a + (b - a) * t;
  return {
    ...day,
    skyTop: mixHex(day.skyTop, night.skyTop, t),
    skyHorizon: mixHex(day.skyHorizon, night.skyHorizon, t),
    hemiSky: mixHex(day.hemiSky, night.hemiSky, t),
    hemiGround: mixHex(day.hemiGround, night.hemiGround, t),
    hemiIntensity: n(day.hemiIntensity, night.hemiIntensity),
    keyColor: mixHex(day.keyColor, night.keyColor, t),
    keyIntensity: n(day.keyIntensity, night.keyIntensity),
    stars: n(day.stars, 1),
  };
}
