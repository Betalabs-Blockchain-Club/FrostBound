import { smoothstep } from "./daylight.js";

export type SnowLevel = "light" | "moderate" | "heavy";

export interface Weather {
  level: SnowLevel;
  /** 0..1: share of snowflakes in the air. */
  snow: number;
  /** 0..1: how overcast the sky is. */
  cloud: number;
  wind: number;
}

const PERIOD_MS = 90_000;
const BLEND_MS = 25_000;
const INTENSITY: Record<SnowLevel, number> = {
  light: 0.25,
  moderate: 0.55,
  heavy: 1,
};

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function rawLevel(period: number): SnowLevel {
  const r = hash(period);
  return r < 0.5 ? "light" : r < 0.83 ? "moderate" : "heavy";
}

/** Heavy snow is occasional: it never takes two periods in a row. */
export function levelForPeriod(period: number): SnowLevel {
  const level = rawLevel(period);
  return level === "heavy" && rawLevel(period - 1) === "heavy"
    ? "moderate"
    : level;
}

export function weatherFor(snow: number, level: SnowLevel): Weather {
  return { level, snow, cloud: 0.2 + 0.75 * snow, wind: 0.4 + 1.8 * snow };
}

/** Deterministic in wall-clock time, easing from one period into the next. */
export function weatherAt(ms: number): Weather {
  const period = Math.floor(ms / PERIOD_MS);
  const level = levelForPeriod(period);
  const from = INTENSITY[levelForPeriod(period - 1)];
  const t = smoothstep(0, BLEND_MS, ms - period * PERIOD_MS);
  return weatherFor(from + (INTENSITY[level] - from) * t, level);
}

export const fixedWeather = (level: SnowLevel) =>
  weatherFor(INTENSITY[level], level);
