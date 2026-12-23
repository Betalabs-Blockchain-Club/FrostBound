import { useId } from "react";

export type FrostyMood =
  "welcoming" | "explaining" | "surprised" | "celebrating";

/** Arm lift in degrees for [left, right]; positive raises the twig. */
const ARMS: Record<FrostyMood, readonly [number, number]> = {
  welcoming: [-4, 46],
  explaining: [-14, 24],
  surprised: [36, 36],
  celebrating: [58, 58],
};

const COAL = "#2f2723";

function Arm({ side, lift }: { side: -1 | 1; lift: number }) {
  return (
    <g transform={`translate(${200 + side * 58} 250) scale(${side} 1)`}>
      <g transform={`rotate(${-lift})`}>
        <g
          className={side === 1 ? "fb-frosty-art__wave" : undefined}
          stroke="#6b452c"
          strokeLinecap="round"
          fill="none"
        >
          <path d="M0 0 L58 -10 L108 -20" strokeWidth="10" />
          <path
            d="M60 -11 L78 -36 M86 -16 L112 -6 M96 -18 L106 -42"
            strokeWidth="6"
          />
          <path d="M8 -6 L52 -14" stroke="#fff" strokeWidth="4" opacity="0.8" />
        </g>
      </g>
    </g>
  );
}

function Face({ mood }: { mood: FrostyMood }) {
  const dot = (x: number, y: number, r: number) => (
    <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={COAL} />
  );
  const eye = (x: number) =>
    mood === "celebrating" ? (
      <path
        d={`M${x - 11} 128 Q${x} 112 ${x + 11} 128`}
        stroke={COAL}
        strokeWidth="6"
        strokeLinecap="round"
        fill="none"
      />
    ) : (
      <g className="fb-frosty-art__eye">
        <circle cx={x} cy="124" r={mood === "surprised" ? 12 : 9} fill={COAL} />
        <circle cx={x + 3} cy="120" r="3" fill="#fff" />
      </g>
    );
  const brow = mood === "surprised" ? 98 : mood === "explaining" ? 105 : null;
  return (
    <>
      {eye(172)}
      {eye(228)}
      {brow !== null && (
        <path
          d={`M160 ${brow + 4} Q172 ${brow - 4} 184 ${brow + 2} M216 ${brow} Q228 ${brow - 8} 240 ${brow + 2}`}
          stroke={COAL}
          strokeWidth="4"
          strokeLinecap="round"
          fill="none"
        />
      )}
      <circle cx="154" cy="152" r="13" fill="#ff8f8f" opacity="0.35" />
      <circle cx="246" cy="152" r="13" fill="#ff8f8f" opacity="0.35" />
      {mood === "surprised" ? (
        <ellipse cx="200" cy="178" rx="12" ry="14" fill={COAL} />
      ) : mood === "celebrating" ? (
        <>
          <path d="M168 166 Q200 208 232 166 Q200 178 168 166Z" fill={COAL} />
          <path
            d="M186 184 Q200 196 214 184 Q200 178 186 184Z"
            fill="#e2675f"
          />
        </>
      ) : (
        [
          [170, 170],
          [183, 179],
          [200, 182],
          [217, 179],
          [230, 170],
        ].map(([x, y]) => dot(x!, y!, 5))
      )}
      {/* carrot nose */}
      <path
        d="M192 138 Q210 134 258 156 Q214 160 194 154 Q186 146 192 138Z"
        fill="#f4932f"
      />
      <path d="M194 154 Q214 160 258 156 Q226 152 196 148Z" fill="#d97618" />
      <path
        d="M206 141 l-3 8 M222 147 l-3 8"
        stroke="#c4640f"
        strokeWidth="2.5"
      />
    </>
  );
}

/**
 * Frosty, drawn large and expressive but faithful to the village model: snow
 * cap, coal eyes, smile and buttons, carrot nose, twig arms and red scarf.
 */
export function FrostyArt({
  mood = "welcoming",
  className,
  crop = "full",
}: {
  mood?: FrostyMood;
  className?: string;
  crop?: "full" | "bust";
}) {
  const snow = useId();
  const [left, right] = ARMS[mood];
  return (
    <svg
      className={`fb-frosty-art ${className ?? ""}`}
      viewBox={crop === "bust" ? "90 30 220 220" : "20 20 360 450"}
      data-mood={mood}
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <radialGradient id={snow} cx="0.38" cy="0.3" r="0.8">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#e8f0fa" />
          <stop offset="1" stopColor="#a9bfdc" />
        </radialGradient>
      </defs>
      <ellipse
        cx="200"
        cy="452"
        rx="150"
        ry="16"
        fill="#dbe8fb"
        opacity="0.5"
      />
      <g className="fb-frosty-art__body">
        <circle cx="200" cy="362" r="92" fill={`url(#${snow})`} />
        <circle cx="200" cy="262" r="68" fill={`url(#${snow})`} />
        <Arm side={-1} lift={left} />
        <Arm side={1} lift={right} />
        <path
          d="M140 322 Q170 340 200 328 Q232 342 262 320"
          stroke="#fff"
          strokeWidth="14"
          strokeLinecap="round"
          fill="none"
        />
        {[246, 280, 350].map((y) => (
          <circle key={y} cx="200" cy={y} r="9" fill={COAL} />
        ))}
        <circle cx="200" cy="138" r="74" fill={`url(#${snow})`} />
        {/* snow cap */}
        <path
          d="M130 114 Q140 60 200 56 Q262 60 270 114 Q250 98 232 110 Q214 90 194 106 Q174 92 160 112 Q146 100 130 114Z"
          fill="#fff"
          stroke="#cfdcef"
          strokeWidth="2"
        />
        <Face mood={mood} />
        {/* scarf */}
        <path
          d="M136 188 Q200 224 264 188 L268 214 Q200 254 132 214Z"
          fill="#c2302f"
        />
        <path
          d="M136 188 Q200 224 264 188 L262 198 Q200 232 138 198Z"
          fill="#e04a41"
        />
        <g className="fb-frosty-art__scarf">
          <path d="M228 222 L262 214 L280 318 L244 324Z" fill="#b5292b" />
          <path
            d="M244 324 l4 16 M256 322 l4 16 M268 320 l4 16"
            stroke="#b5292b"
            strokeWidth="6"
          />
          <path
            d="M237 262 L268 256 M241 286 L273 280"
            stroke="#f3d9a4"
            strokeWidth="6"
          />
        </g>
      </g>
      {mood === "celebrating" && (
        <g className="fb-frosty-art__sparkles" fill="#ffd36e">
          {[
            [66, 86],
            [330, 70],
            [352, 300],
            [50, 320],
            [300, 30],
          ].map(([x, y]) => (
            <path
              key={x}
              d={`M${x} ${y! - 16} l5 11 11 5 -11 5 -5 11 -5 -11 -11 -5 11 -5Z`}
            />
          ))}
        </g>
      )}
    </svg>
  );
}
