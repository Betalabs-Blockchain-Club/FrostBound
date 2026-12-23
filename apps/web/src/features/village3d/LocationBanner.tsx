import type { ReactNode } from "react";

/**
 * The centred header of every village screen, drawn as the title page of an
 * antique Christmas manuscript: a wavy-edged sheet of aged parchment inside
 * gilt and evergreen bands, holly at the top corners, gold flourishes below,
 * and a ribbon beneath it naming the current place.
 *
 * It is one grid cell of the HUD header, so the grid centres it and keeps it
 * clear of the controls on either side. All the drawing is decorative SVG
 * behind the text; the title and the place stay real, selectable text.
 */

const W = 480;
const H = 80;

/** A closed outline with wavy top and bottom edges and curled corners. */
function sheet(inset: number, amp: number): string {
  const waves = 14;
  const curl = 9;
  const left = inset;
  const right = W - inset;
  const top = inset;
  const bottom = H - inset;
  const step = (right - left - 2 * curl) / waves;
  const bulge = 3;
  let d = `M${left + curl} ${top}`;
  for (let i = 0; i < waves; i++) {
    const x = left + curl + i * step;
    d += ` Q${x + step / 2} ${top + (i % 2 ? amp : -amp)} ${x + step} ${top}`;
  }
  d += ` Q${right} ${top} ${right} ${top + curl}`;
  d += ` Q${right + bulge} ${H / 2} ${right} ${bottom - curl}`;
  d += ` Q${right} ${bottom} ${right - curl} ${bottom}`;
  for (let i = 0; i < waves; i++) {
    const x = right - curl - i * step;
    d += ` Q${x - step / 2} ${bottom + (i % 2 ? -amp : amp)} ${x - step} ${bottom}`;
  }
  d += ` Q${left} ${bottom} ${left} ${bottom - curl}`;
  d += ` Q${left - bulge} ${H / 2} ${left} ${top + curl} Z`;
  return d;
}

const OUTER = sheet(2, 3.2);
const GOLD = sheet(8, 2.8);
const GREEN = sheet(15, 2.4);
const PAPER = sheet(19, 2.2);

function Paper() {
  return (
    <svg
      className="fb-banner__paper"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient id="fb-banner-vellum" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fdf6e0" />
          <stop offset="1" stopColor="#ecd9a6" />
        </linearGradient>
        <linearGradient id="fb-banner-gilt" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f6dc8e" />
          <stop offset="0.5" stopColor="#c9962f" />
          <stop offset="1" stopColor="#f0d078" />
        </linearGradient>
        <radialGradient id="fb-banner-age" cx="0.5" cy="0.5" r="0.75">
          <stop offset="0.55" stopColor="#8a5a1c" stopOpacity="0" />
          <stop offset="1" stopColor="#7a4a14" stopOpacity="0.45" />
        </radialGradient>
        <filter id="fb-banner-grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.85"
            numOctaves="2"
            seed="7"
          />
          <feColorMatrix
            type="matrix"
            values="0 0 0 0 0.45  0 0 0 0 0.3  0 0 0 0 0.12  0 0 0 0.55 -0.12"
          />
        </filter>
        <clipPath id="fb-banner-clip">
          <path d={PAPER} />
        </clipPath>
      </defs>
      {/* Evergreen outer band, gilt band, evergreen keyline, then the page. */}
      <path
        d={OUTER}
        fill="#1d4a35"
        stroke="#0d2619"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={GOLD}
        fill="url(#fb-banner-gilt)"
        stroke="#6f4a14"
        strokeWidth="1.2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={GREEN}
        fill="#245a40"
        stroke="#0d2619"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <path d={PAPER} fill="url(#fb-banner-vellum)" />
      <g clipPath="url(#fb-banner-clip)">
        <rect
          width={W}
          height={H}
          filter="url(#fb-banner-grain)"
          opacity="0.5"
        />
        <rect width={W} height={H} fill="url(#fb-banner-age)" />
      </g>
      <path
        d={PAPER}
        fill="none"
        stroke="#a9792b"
        strokeWidth="0.8"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** A sprig of holly: two leaves and three berries. */
function Holly({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`fb-banner__holly fb-banner__holly--${side}`}
      viewBox="0 0 44 30"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M22 17 C16 6 7 6 2 10 C6 12 5 15 3 18 C8 17 10 20 9 24 C14 22 18 21 22 17Z"
        fill="#2c6b46"
        stroke="#0d2619"
        strokeWidth="1"
      />
      <path
        d="M22 17 C28 6 37 6 42 10 C38 12 39 15 41 18 C36 17 34 20 35 24 C30 22 26 21 22 17Z"
        fill="#2c6b46"
        stroke="#0d2619"
        strokeWidth="1"
      />
      <path d="M22 17 L8 12 M22 17 L36 12" stroke="#e8c36a" strokeWidth="0.8" />
      <g fill="#c8312c" stroke="#5c0f12" strokeWidth="0.8">
        <circle cx="22" cy="19" r="3.2" />
        <circle cx="17.5" cy="22" r="2.8" />
        <circle cx="26.5" cy="22" r="2.8" />
      </g>
      <circle cx="21" cy="18" r="0.9" fill="#ffd9d4" />
    </svg>
  );
}

/** A small gold curl for the lower corners. */
function Curl({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`fb-banner__curl fb-banner__curl--${side}`}
      viewBox="0 0 30 22"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M2 20 C2 9 9 3 20 3 C25 3 28 6 26 9 C24 12 19 10 20 7"
        fill="none"
        stroke="#8a5f1f"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M2 20 C2 9 9 3 20 3 C25 3 28 6 26 9 C24 12 19 10 20 7"
        fill="none"
        stroke="#f6dc8e"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle cx="4" cy="10" r="1.4" fill="#f6dc8e" />
    </svg>
  );
}

/** A swallowtail end with its fold: the darker triangle is the ribbon turning
    back behind the page. */
function Tail({ side }: { side: "left" | "right" }) {
  return (
    <svg
      className={`fb-banner__tail fb-banner__tail--${side}`}
      viewBox="0 0 32 60"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <polygon
        points="32,48 12,48 32,60"
        fill="#3d0a0d"
        stroke="#8a5f1f"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <polygon
        points="32,6 0,6 10,27 0,48 32,48"
        fill="#8c2024"
        stroke="#e8c36a"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d="M32 12 H8 M32 42 H8"
        stroke="#e8c36a"
        strokeWidth="0.8"
        opacity="0.7"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function LocationBanner({
  title,
  place,
  titleId,
}: {
  title: ReactNode;
  /** The current place's name; no ribbon is shown without one. */
  place?: string | null | undefined;
  titleId: string;
}) {
  return (
    <div className="fb-banner">
      <div className="fb-banner__scroll">
        <Paper />
        <Holly side="left" />
        <Holly side="right" />
        <Curl side="left" />
        <Curl side="right" />
        <h1 id={titleId} className="fb-banner__title">
          <span className="fb-banner__flake" aria-hidden="true">
            {"\u2744\uFE0E"}
          </span>
          {title}
          <span className="fb-banner__flake" aria-hidden="true">
            {"\u2744\uFE0E"}
          </span>
        </h1>
      </div>
      {/* Keyed, so a new place unfurls rather than swapping abruptly. */}
      {place && (
        <p key={place} className="fb-banner__place" aria-live="polite">
          <Tail side="left" />
          <span className="fb-banner__ribbon">
            <span className="fb-banner__ornament" aria-hidden="true">
              ✦
            </span>
            {place}
            <span className="fb-banner__ornament" aria-hidden="true">
              ✦
            </span>
          </span>
          <Tail side="right" />
        </p>
      )}
    </div>
  );
}
