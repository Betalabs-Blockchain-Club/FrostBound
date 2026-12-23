import { CanvasTexture, SRGBColorSpace } from "three";
import { BRAND_CLUB, BRAND_INSTITUTE } from "./sites.js";

const SERIF = '"Cinzel", "Trajan Pro", Georgia, "Times New Roman", serif';

function canvas(width: number, height: number) {
  const el = document.createElement("canvas");
  el.width = Math.round(width);
  el.height = Math.round(height);
  return { el, g: el.getContext("2d")! };
}

interface Line {
  text: string;
  /** Height of the letters as a share of the box. */
  size: number;
}

/** Gold letters with a dark edge, each line shrunk until it fits the width. */
function gold(
  g: CanvasRenderingContext2D,
  lines: readonly Line[],
  box: { x: number; y: number; w: number; h: number },
) {
  const fitted = lines.map(({ text, size }) => {
    const want = box.h * size;
    g.font = `700 ${want}px ${SERIF}`;
    const fit = Math.min(1, box.w / (g.measureText(text).width || 1));
    return { text, px: Math.floor(want * fit) };
  });
  const gap = 1.18;
  const total = fitted.reduce((n, l) => n + l.px * gap, 0);
  let y = box.y + (box.h - total) / 2;
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const { text, px } of fitted) {
    const cy = y + (px * gap) / 2;
    g.font = `700 ${px}px ${SERIF}`;
    g.lineJoin = "round";
    g.lineWidth = Math.max(3, px * 0.11);
    g.strokeStyle = "#2a1507";
    g.strokeText(text, box.x + box.w / 2, cy);
    const fill = g.createLinearGradient(0, cy - px / 2, 0, cy + px / 2);
    fill.addColorStop(0, "#fff2b8");
    fill.addColorStop(0.45, "#f0bf4a");
    fill.addColorStop(1, "#b98322");
    g.fillStyle = fill;
    g.fillText(text, box.x + box.w / 2, cy);
    y += px * gap;
  }
}

function finish(el: HTMLCanvasElement) {
  const texture = new CanvasTexture(el);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The two names as lines: the club above, the institute larger beneath. */
const BOTH: readonly Line[] = [
  { text: BRAND_CLUB, size: 0.3 },
  { text: BRAND_INSTITUTE, size: 0.5 },
];

/**
 * A festive wooden board with both names: planks, a gold border, studs. At the
 * last stage, holly and berries at the ends.
 */
export function woodBoardTexture(
  aspect: number,
  grand: boolean,
): CanvasTexture {
  const w = 2400;
  const h = w / aspect;
  const { el, g } = canvas(w, h);
  g.fillStyle = "#5a3719";
  g.fillRect(0, 0, w, h);
  const planks = 5;
  for (let i = 0; i < planks; i++) {
    g.fillStyle = i % 2 ? "rgb(255 220 170 / 0.05)" : "rgb(0 0 0 / 0.09)";
    g.fillRect(0, (i * h) / planks, w, h / planks);
    g.fillStyle = "rgb(20 10 3 / 0.55)";
    g.fillRect(0, (i * h) / planks, w, 3);
  }
  for (let i = 0; i < 80; i++) {
    g.fillStyle = `rgb(30 14 4 / ${0.05 + (i % 5) * 0.015})`;
    g.fillRect((i * 97) % w, (i * 53) % h, 120 + ((i * 31) % 220), 2);
  }
  const edge = h * 0.05;
  g.lineWidth = edge * 0.5;
  g.strokeStyle = "#d9a93d";
  g.strokeRect(edge, edge, w - edge * 2, h - edge * 2);
  g.lineWidth = 3;
  g.strokeStyle = "#8b5e1b";
  g.strokeRect(edge * 2, edge * 2, w - edge * 4, h - edge * 4);
  g.fillStyle = "#e6bd55";
  for (const [x, y] of [
    [edge * 2.6, edge * 2.6],
    [w - edge * 2.6, edge * 2.6],
    [edge * 2.6, h - edge * 2.6],
    [w - edge * 2.6, h - edge * 2.6],
  ] as const) {
    g.beginPath();
    g.arc(x, y, edge * 0.4, 0, Math.PI * 2);
    g.fill();
  }
  if (grand)
    for (const side of [-1, 1]) {
      const cx = side < 0 ? h * 0.55 : w - h * 0.55;
      g.fillStyle = "#1f6a3f";
      for (let k = 0; k < 3; k++) {
        g.beginPath();
        g.ellipse(
          cx + side * k * 12,
          h / 2 + (k - 1) * h * 0.1,
          h * 0.14,
          h * 0.05,
          (k - 1) * 0.7,
          0,
          Math.PI * 2,
        );
        g.fill();
      }
      g.fillStyle = "#c8393f";
      for (const d of [-9, 9, 0]) {
        g.beginPath();
        g.arc(cx + d, h / 2 + d, h * 0.035, 0, Math.PI * 2);
        g.fill();
      }
    }
  const side = Math.min(h * 1.1, w * 0.12);
  gold(g, BOTH, { x: side, y: edge * 3, w: w - side * 2, h: h - edge * 6 });
  return finish(el);
}

export type BannerName = "institute" | "club";
export type BannerShape = "wide" | "tall" | "flag";

/** Texture size for a banner shape, so the plane can match its aspect. */
export const BANNER_SIZE: Record<BannerShape, readonly [number, number]> = {
  wide: [2048, 460],
  tall: [320, 560],
  flag: [640, 380],
};

/**
 * Fabric of deep green or burgundy with gold trim, carrying one name: the
 * institute in capitals as large as the shape allows, or the club.
 */
export function fabricTexture(
  name: BannerName,
  tone: "green" | "burgundy",
  shape: BannerShape,
): CanvasTexture {
  const [w, h] = BANNER_SIZE[shape];
  const { el, g } = canvas(w, h);
  const base = tone === "green" ? "#14472f" : "#6e1429";
  const edge = tone === "green" ? "#0b2d1d" : "#44091a";
  const notch = shape === "wide" ? 0 : shape === "tall" ? 70 : 90;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(w, 0);
  if (shape === "flag") {
    // Swallow-tail on the free end, at the right.
    g.lineTo(w, h);
    g.lineTo(w - notch, h / 2);
    g.lineTo(w, 0);
    g.lineTo(w, 0);
    g.closePath();
    g.clearRect(0, 0, w, h);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, 0);
    g.lineTo(w - notch, h / 2);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
  } else {
    g.lineTo(w, h);
    if (notch) g.lineTo(w / 2, h - notch);
    g.lineTo(0, h);
    g.closePath();
  }
  const cloth = g.createLinearGradient(0, 0, 0, h);
  cloth.addColorStop(0, base);
  cloth.addColorStop(1, edge);
  g.fillStyle = cloth;
  g.fill();
  g.save();
  g.clip();
  for (let x = 0; x < w; x += 6) {
    g.fillStyle = x % 12 ? "rgb(255 255 255 / 0.03)" : "rgb(0 0 0 / 0.06)";
    g.fillRect(x, 0, 3, h);
  }
  g.restore();
  const inset = Math.min(w, h) * 0.05;
  g.lineWidth = Math.max(5, inset * 0.45);
  g.strokeStyle = "#e0b04a";
  g.beginPath();
  if (shape === "flag") {
    g.moveTo(inset, inset);
    g.lineTo(w - inset, inset);
    g.lineTo(w - notch - inset, h / 2);
    g.lineTo(w - inset, h - inset);
    g.lineTo(inset, h - inset);
  } else {
    g.moveTo(inset, inset);
    g.lineTo(w - inset, inset);
    g.lineTo(w - inset, h - inset);
    if (notch) g.lineTo(w / 2, h - notch - inset * 1.5);
    g.lineTo(inset, h - inset);
  }
  g.closePath();
  g.stroke();
  const text = name === "institute" ? BRAND_INSTITUTE : BRAND_CLUB;
  if (shape === "wide") {
    g.fillStyle = "#f2d37a";
    g.font = `700 ${h * 0.3}px ${SERIF}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("✦", h * 0.5, h / 2);
    g.fillText("✦", w - h * 0.5, h / 2);
    gold(g, [{ text, size: name === "institute" ? 0.56 : 0.34 }], {
      x: h * 1,
      y: inset * 2,
      w: w - h * 2,
      h: h - inset * 4,
    });
  } else {
    const words =
      name === "institute"
        ? [
            { text: "IIIT", size: 0.2 },
            { text: "KOTTAYAM", size: 0.12 },
          ]
        : [
            { text: "BetaLabs", size: 0.12 },
            { text: "Blockchain", size: 0.1 },
            { text: "Club", size: 0.12 },
          ];
    const flag = shape === "flag";
    gold(
      g,
      flag
        ? name === "institute"
          ? [
              { text: "IIIT", size: 0.4 },
              { text: "KOTTAYAM", size: 0.26 },
            ]
          : [
              { text: "BetaLabs", size: 0.3 },
              { text: "Club", size: 0.3 },
            ]
        : words,
      {
        x: inset * 2,
        y: shape === "tall" ? h * 0.2 : inset * 2,
        w: flag ? w - notch - inset * 3 : w - inset * 4,
        h: shape === "tall" ? h * 0.6 : h - inset * 4,
      },
    );
    if (shape === "tall") {
      g.fillStyle = "#f2d37a";
      g.font = `700 ${w * 0.2}px ${SERIF}`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText("✦", w / 2, h * 0.1);
    }
  }
  return finish(el);
}
