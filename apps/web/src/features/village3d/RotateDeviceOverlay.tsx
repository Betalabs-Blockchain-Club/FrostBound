/**
 * Shown on a phone held upright. The village is played in landscape, so this
 * covers it, and the scene behind is paused and cannot be touched.
 */
export function RotateDeviceOverlay() {
  return (
    <div className="fb-rotate" role="alert" data-testid="rotate-device">
      <div className="fb-rotate__card">
        <svg
          className="fb-rotate__icon"
          viewBox="0 0 120 84"
          aria-hidden="true"
          focusable="false"
        >
          <path className="fb-rotate__arc" d="M30 26C38 6 82 6 90 26" />
          <path className="fb-rotate__head" d="M82 22l9 6 4-10" />
          <g className="fb-rotate__phone">
            <rect x="45" y="30" width="30" height="50" rx="6" />
            <path d="M54 36h12" />
            <circle cx="60" cy="74" r="1.6" />
          </g>
        </svg>
        <h2 className="fb-rotate__title">Use landscape mode</h2>
        <p className="fb-rotate__text">
          Rotate your phone to explore the village. Everything is waiting where
          you left it.
        </p>
      </div>
    </div>
  );
}
