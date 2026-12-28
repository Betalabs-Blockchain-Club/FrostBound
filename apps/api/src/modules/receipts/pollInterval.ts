/**
 * How often a receipt timer wakes the database. Each pass queries Postgres, and
 * on a serverless database that keeps the compute awake all day. A deployment
 * can lengthen the wait with an environment variable; unset keeps the default.
 * Values outside one second to one hour are ignored rather than trusted.
 */
const MIN_MS = 1_000;
const MAX_MS = 3_600_000;

export function pollIntervalMs(
  env: Record<string, string | undefined>,
  name: string,
  fallback: number,
): number {
  const text = env[name]?.trim();
  if (!text || !/^\d+$/.test(text)) return fallback;
  const value = Number(text);
  return value >= MIN_MS && value <= MAX_MS ? value : fallback;
}
