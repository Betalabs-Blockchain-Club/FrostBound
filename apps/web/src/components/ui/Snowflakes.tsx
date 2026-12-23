/** The one way the game writes an amount of its currency. */
export function Snowflakes({ amount }: { amount: number }) {
  return (
    <span className="fb-snowflakes" aria-label={`${amount} Snowflakes`}>
      <span aria-hidden="true">❄️ {amount.toLocaleString("en-GB")}</span>
    </span>
  );
}
