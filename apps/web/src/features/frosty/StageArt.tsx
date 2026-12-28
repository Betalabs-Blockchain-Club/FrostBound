import type { ArtId } from "./stageUnlocks.js";

const star = (x: number, y: number, r = 2) => (
  <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff3b0" />
);

/** Small painted pictures for the level-up pop-up. */
const ART: Record<ArtId, () => React.JSX.Element> = {
  candy: () => (
    <>
      <rect x="6" y="26" width="36" height="16" rx="3" fill="#c0392b" />
      <path d="M4 26h40l-4-9H8z" fill="#fff" />
      <path
        d="M12 17l-3 9M20 17l-2 9M28 17l2 9M36 17l3 9"
        stroke="#e74c5c"
        strokeWidth="3"
      />
      <rect x="20" y="32" width="8" height="10" fill="#6b3a1f" />
      <circle cx="39" cy="10" r="4" fill="#ff7aa2" />
    </>
  ),
  ornament: () => (
    <>
      <path d="M24 4v8" stroke="#d9b05a" strokeWidth="2" />
      <circle cx="24" cy="28" r="15" fill="#d6283a" />
      <rect x="20" y="10" width="8" height="5" rx="1" fill="#d9b05a" />
      <path d="M12 26q12 8 24 0" stroke="#ffd966" strokeWidth="3" fill="none" />
      <circle cx="18" cy="22" r="3" fill="#fff" opacity=".5" />
    </>
  ),
  tree: () => (
    <>
      <path d="M24 4l11 14h-6l9 12H30l9 10H9l9-10h-8l9-12h-6z" fill="#1f7a45" />
      <rect x="21" y="40" width="6" height="6" fill="#6b3a1f" />
      {star(24, 6, 3)}
      <circle cx="20" cy="26" r="2" fill="#e74c5c" />
      <circle cx="29" cy="32" r="2" fill="#59a8ff" />
    </>
  ),
  cocoa: () => (
    <>
      <path
        d="M9 18h26v14a10 10 0 01-10 10h-6A10 10 0 019 32z"
        fill="#f4e4c8"
      />
      <path
        d="M35 21h4a5 5 0 010 11h-4"
        stroke="#f4e4c8"
        strokeWidth="3"
        fill="none"
      />
      <ellipse cx="22" cy="18" rx="13" ry="3" fill="#6b3a1f" />
      <path
        d="M16 12q-3-4 0-8M24 12q-3-4 0-8M31 12q-3-4 0-8"
        stroke="#fff"
        strokeWidth="2"
        fill="none"
        opacity=".8"
      />
    </>
  ),
  reindeer: () => (
    <>
      <path
        d="M14 18l-6-10M14 18l-1-9M34 18l6-10M34 18l1-9"
        stroke="#8a5a2b"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <ellipse cx="24" cy="28" rx="13" ry="14" fill="#a8703a" />
      <circle cx="18" cy="25" r="2" fill="#2a1a0c" />
      <circle cx="30" cy="25" r="2" fill="#2a1a0c" />
      <circle cx="24" cy="36" r="4.5" fill="#d6283a" />
    </>
  ),
  workshop: () => (
    <>
      <path d="M4 24L24 6l20 18z" fill="#8c2f2f" />
      <rect x="9" y="24" width="30" height="18" fill="#b98a55" />
      <rect x="20" y="30" width="8" height="12" fill="#5a331a" />
      <rect x="11" y="28" width="7" height="7" fill="#ffd966" />
      <rect x="30" y="28" width="7" height="7" fill="#ffd966" />
    </>
  ),
  "santa-sack": () => (
    <>
      <path d="M14 14q10-10 20 0l4 26q-14 6-28 0z" fill="#a8703a" />
      <path d="M13 15q11 6 22 0" stroke="#d9b05a" strokeWidth="3" fill="none" />
      <rect x="19" y="24" width="10" height="9" fill="#d6283a" />
      <path d="M24 24v9M19 28h10" stroke="#ffd966" strokeWidth="2" />
    </>
  ),
  lights: () => (
    <>
      <path
        d="M3 12q10 12 21 0t21 0"
        stroke="#3b2314"
        strokeWidth="2"
        fill="none"
      />
      {[
        [8, 17, "#e74c5c"],
        [16, 20, "#ffd966"],
        [24, 12, "#46d17f"],
        [32, 20, "#59a8ff"],
        [40, 17, "#ff7aa2"],
      ].map(([x, y, c]) => (
        <circle
          key={String(x)}
          cx={Number(x)}
          cy={Number(y) + 6}
          r="4.5"
          fill={String(c)}
        />
      ))}
    </>
  ),
  carolers: () => (
    <>
      {[12, 24, 36].map((x, i) => (
        <g key={x}>
          <circle cx={x} cy="16" r="5" fill="#f4d0a8" />
          <path
            d={`M${x - 7} 42q0-18 7-18t7 18z`}
            fill={["#d6283a", "#1f7a45", "#2f6fb5"][i]}
          />
          <ellipse cx={x} cy="30" rx="2" ry="3" fill="#2a1a0c" />
        </g>
      ))}
      <path d="M20 6l-2-2M28 6l2-2" stroke="#ffd966" strokeWidth="2" />
    </>
  ),
  santa: () => (
    <>
      <path d="M10 22q14-22 28 0z" fill="#d6283a" />
      <circle cx="38" cy="10" r="4" fill="#fff" />
      <rect x="9" y="19" width="30" height="6" rx="3" fill="#fff" />
      <circle cx="24" cy="30" r="9" fill="#f4d0a8" />
      <path d="M14 32q10 18 20 0q-10 4-20 0z" fill="#fff" />
      <circle cx="20" cy="29" r="1.5" fill="#2a1a0c" />
      <circle cx="28" cy="29" r="1.5" fill="#2a1a0c" />
    </>
  ),
  sleigh: () => (
    <>
      <path d="M8 22h30l-4 14H14z" fill="#b3242f" />
      <path
        d="M4 40q4 4 16 4h20q6 0 6-6"
        stroke="#d9b05a"
        strokeWidth="3"
        fill="none"
        strokeLinecap="round"
      />
      <rect x="14" y="14" width="12" height="9" fill="#d6283a" />
      <path d="M17 14v9M23 14v9M14 18h12" stroke="#ffd966" strokeWidth="1.5" />
    </>
  ),
  fireworks: () => (
    <>
      {[
        [16, 18, "#ffc53d"],
        [34, 14, "#ff4d5e"],
        [28, 34, "#59a8ff"],
      ].map(([x, y, c]) => (
        <g
          key={String(x)}
          stroke={String(c)}
          strokeWidth="2.5"
          strokeLinecap="round"
        >
          <path
            d={`M${x} ${Number(y) - 8}v4M${x} ${Number(y) + 4}v4M${Number(x) - 8} ${y}h4M${Number(x) + 4} ${y}h4M${Number(x) - 6} ${Number(y) - 6}l3 3M${Number(x) + 3} ${Number(y) + 3}l3 3M${Number(x) + 6} ${Number(y) - 6}l-3 3M${Number(x) - 3} ${Number(y) + 3}l-3 3`}
          />
          <circle cx={Number(x)} cy={Number(y)} r="1.6" fill={String(c)} />
        </g>
      ))}
    </>
  ),
  presents: () => (
    <>
      <rect x="4" y="26" width="20" height="16" fill="#2f6fb5" />
      <rect x="26" y="20" width="18" height="22" fill="#d6283a" />
      <rect x="13" y="8" width="16" height="14" fill="#1f7a45" />
      <path d="M14 26v16M35 20v22M21 8v14" stroke="#ffd966" strokeWidth="3" />
      <path d="M4 34h20M26 31h18M13 15h16" stroke="#ffd966" strokeWidth="3" />
    </>
  ),
};

export function StageArt({ art }: { art: ArtId }) {
  const Art = ART[art];
  return (
    <svg
      viewBox="0 0 48 48"
      width="48"
      height="48"
      role="presentation"
      aria-hidden="true"
      focusable="false"
    >
      <Art />
    </svg>
  );
}
