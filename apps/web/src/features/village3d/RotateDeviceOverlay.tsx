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
          viewBox="0 0 64 64"
          aria-hidden="true"
          focusable="false"
        >
          <rect
            className="fb-rotate__phone"
            x="21"
            y="8"
            width="22"
            height="40"
            rx="4"
          />
          <path
            className="fb-rotate__arrow"
            d="M12 52c6 6 18 8 28 2m0 0-6-1m6 1 1-6"
          />
        </svg>
        <h2 className="fb-rotate__title">Turn your phone sideways</h2>
        <p className="fb-rotate__text">
          The village is best explored in landscape. Rotate your device to
          continue; everything is waiting where you left it.
        </p>
      </div>
    </div>
  );
}
