/**
 * A playful, fixed "what would this be in POL" figure for Snowflake amounts.
 * It is only a label: nothing is paid, converted or sent in POL, and the rate
 * never changes with the market.
 */
export const SNOWFLAKES_PER_POL = 100_000;
const DECIMALS = 5; // log10(SNOWFLAKES_PER_POL)

export const POL_EQUIVALENT_LABEL =
  "Illustrative POL equivalent — not actual payment.";

/** Exact decimal POL for a whole number of Snowflakes, e.g. 30 → "0.00030". */
export function snowflakesToPol(snowflakes: number): string {
  if (!Number.isSafeInteger(snowflakes) || snowflakes < 0)
    throw new RangeError("Snowflakes must be a whole number, zero or more");
  // Integer arithmetic only, so there is never a rounding error.
  const whole = Math.floor(snowflakes / SNOWFLAKES_PER_POL);
  const fraction = String(snowflakes % SNOWFLAKES_PER_POL).padStart(
    DECIMALS,
    "0",
  );
  return `${whole}.${fraction}`;
}

/** "≈ 0.00030 POL", for showing beside a Snowflake amount. */
export function formatPolEquivalent(snowflakes: number): string {
  return `≈ ${snowflakesToPol(snowflakes)} POL`;
}
