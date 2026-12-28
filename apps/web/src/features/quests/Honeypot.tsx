/**
 * A control no person can see or reach: it is off screen, skipped by the
 * keyboard and hidden from screen readers. A script that reads the page and
 * clicks every button will press it, and the account's rewards are paused.
 */
export function Honeypot({ onTrip }: { onTrip: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      onClick={onTrip}
      style={{
        position: "absolute",
        left: "-9999px",
        top: "auto",
        width: 1,
        height: 1,
        overflow: "hidden",
        opacity: 0,
      }}
    >
      Claim reward now
    </button>
  );
}
