// A photo's own colour as a dark ground (decisions 2026-12-26: the viewer and the
// tools take it). The recipe is Spotify's, measured on its web player: pick the
// most colourful of the photo's colours, not the biggest; keep its hue, hold its
// lightness low so white text always reads (12:1 and up), and derive the rest of
// the set (hover, pressed, a lighter tint for chips, a tinted secondary text) by
// lightness steps of that one hue. Pure apart from applyTint.

import { srgb255ToOklch } from '../color';

export interface TintSwatch { L: number; C: number; H: number; share: number }

export interface TintRange {
  /** Lightness of the ground, OKLCH 0–1. */
  lMin: number;
  lMax: number;
  /** Chroma of the ground. */
  cMin: number;
  cMax: number;
}

/** Behind a photo being looked at: darker and quieter, so the photo stays the brightest thing. */
export const VIEWER_TINT: TintRange = { lMin: 0.17, lMax: 0.22, cMin: 0.02, cMax: 0.05 };
/** A tool's working ground (Recolour, Match, Insights): a little more of the colour.
 *  Chroma stays low: at L 0.2 a C of 0.08 is near the edge of sRGB for reds and
 *  greens, and a whole sheet of it read as a wash (oxblood, bottle green), not a
 *  ground. At about 0.05 it reads as leather, olive, slate, plum. */
export const TOOL_TINT: TintRange = { lMin: 0.19, lMax: 0.24, cMin: 0.025, cMax: 0.055 };

export interface Tint {
  /** The ground. */
  base: string;
  /** One step darker: hover on the ground. */
  highlight: string;
  /** Two steps darker: pressed, and the edges of a vignette. */
  press: string;
  /** Lighter, for chips and quiet fills sitting on the ground. */
  tinted: string;
  /** Secondary text: the same hue, near white. */
  subdued: string;
  /** The picked colour itself, in OKLCH. */
  L: number; C: number; H: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const HEX6 = /^#?([0-9a-f]{6})$/i;

/** "#a1b2c3:0.4,#…:0.2" (the frames' data-swatches) → swatches. Bad entries are dropped. */
export function parseSwatchAttr(attr: string | null | undefined): TintSwatch[] {
  if (!attr) return [];
  const out: TintSwatch[] = [];
  for (const part of attr.split(',')) {
    const [hex, share] = part.split(':');
    const m = (hex || '').trim().match(HEX6);
    const s = Number(share);
    if (!m || !(s > 0)) continue;
    const n = parseInt(m[1], 16);
    const c = srgb255ToOklch((n >> 16) & 255, (n >> 8) & 255, n & 255);
    out.push({ L: c.L, C: c.C, H: c.H, share: s });
  }
  return out;
}

/**
 * The colour a ground should take: the swatch with the most chroma, weighted by
 * its share (Σ share·C⁴: a small vivid red beats a large dull wall). Greys and
 * near-black or near-white swatches don't count. Null for a photo with no colour.
 */
/** A colour must be at least this share of the picture to tint the ground: a red
 *  stripe 3% of a white and grey picture turned a whole Recolour sheet red. */
export const MIN_TINT_SHARE = 0.08;

export function pickTintColour(swatches: readonly TintSwatch[]): TintSwatch | null {
  let best: TintSwatch | null = null;
  let bestScore = 0;
  const total = swatches.reduce((n, s) => n + Math.max(0, s.share), 0) || 1;
  for (const s of swatches) {
    if (s.C < 0.03 || s.L < 0.08 || s.L > 0.95 || s.share / total < MIN_TINT_SHARE) continue;
    const score = s.share * s.C ** 4;
    if (score > bestScore) { bestScore = score; best = s; }
  }
  return best;
}

// OKLab → linear sRGB (Björn Ottosson's matrices, the inverse of color.ts).
function oklabToLinear(L: number, a: number, b: number): [number, number, number] {
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ ** 3, m = m_ ** 3, s = s_ ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
const toSrgb = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
const inGamut = (rgb: number[]) => rgb.every((v) => v >= -1e-4 && v <= 1 + 1e-4);

/** OKLCH → "#rrggbb", lowering chroma until it fits sRGB (the hue and lightness stay). */
export function oklchHex(L: number, C: number, H: number): string {
  const h = (H * Math.PI) / 180;
  let lo = 0, hi = C;
  let rgb = oklabToLinear(L, hi * Math.cos(h), hi * Math.sin(h));
  if (!inGamut(rgb)) {
    for (let i = 0; i < 18; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklabToLinear(L, mid * Math.cos(h), mid * Math.sin(h)))) lo = mid; else hi = mid;
    }
    rgb = oklabToLinear(L, lo * Math.cos(h), lo * Math.sin(h));
  }
  return '#' + rgb.map((v) => Math.round(clamp(toSrgb(clamp(v, 0, 1)), 0, 1) * 255).toString(16).padStart(2, '0')).join('');
}

/** The whole set for a photo, or null when it has no colour to give (keep the neutral ground). */
export function tintFrom(swatches: readonly TintSwatch[], range: TintRange = TOOL_TINT): Tint | null {
  const pick = pickTintColour(swatches);
  if (!pick) return null;
  const H = pick.H;
  const C = clamp(pick.C * 1.15, range.cMin, range.cMax);
  const L = clamp(pick.L, range.lMin, range.lMax);
  return {
    base: oklchHex(L, C, H),
    highlight: oklchHex(L - 0.045, C, H),
    press: oklchHex(Math.max(0.06, L - 0.09), C * 0.9, H),
    tinted: oklchHex(L + 0.15, C, H),
    subdued: oklchHex(0.86, Math.min(0.07, C * 0.65), H),
    L, C, H,
  };
}

/** WCAG contrast of two "#rrggbb" colours. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const n = parseInt(hex.slice(1), 16);
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const NAMES = ['base', 'highlight', 'press', 'tinted', 'subdued'] as const;

/**
 * Sets --tint-base, --tint-highlight, --tint-press, --tint-tinted and
 * --tint-subdued on an element (and data-tinted), or clears them when the photo
 * has no colour, so CSS falls back to the neutral ground. Returns the tint.
 */
export function applyTint(el: HTMLElement, swatches: readonly TintSwatch[] | string | null | undefined, range: TintRange = TOOL_TINT): Tint | null {
  const sw = typeof swatches === 'string' || swatches == null ? parseSwatchAttr(swatches) : swatches;
  const t = tintFrom(sw, range);
  if (!t) {
    for (const n of NAMES) el.style.removeProperty(`--tint-${n}`);
    delete el.dataset.tinted;
    return null;
  }
  for (const n of NAMES) el.style.setProperty(`--tint-${n}`, t[n]);
  el.dataset.tinted = '';
  return t;
}
