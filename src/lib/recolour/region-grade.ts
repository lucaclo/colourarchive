// Recolour with masks (#231 Phase 2, the overhaul's W8): three grades from the
// same board, blended per pixel by the photo's sky and people mattes.
//
//   - rest: today's grade, made from the photo's colours outside the sky, with
//     the skin keeper off: the masks say where people are, so wood, sand and a
//     tan wall take the board as any colour does;
//   - people: the rest's grade with the skin keeper on (the same share-out, so
//     a person's clothes go where the rest's colours of that kind go);
//   - sky: made from the sky's own colours, given the board's sky colours (the
//     board picture's own sky where it has one, else its light colours), and
//     committing to their hue, so a blue sky under a sunset board turns to the
//     board's evening rather than to grey.
//
// Each is a plain Grade, so each bakes to a table read as today; the preview
// shader and the Image blend the tables by the mattes (`blendRegions`, the one
// formula both follow). Preset and LUT carry the one grade they always did
// (`makeGrade`), without masks.

import { oklchToHex } from '../colour-search';
import { linearToOklab, makeGrade, oklabToLinear, parseSwatches, srgbDecode, srgbEncode, type Grade, type GradeParams, type PaletteSwatch } from './grade';

/** Below this share of the photo a region is left to the rest's grade. */
export const MIN_REGION = 0.02;

/** What the sky's grade changes from the rest's, given the board's own sky: it commits to its hue. */
export const SKY_PARAMS: Partial<GradeParams> = { hueCommit: 1, mix: 0.72, skinKeep: 0, sepKeep: 0.5 };
/**
 * Given a board that shows no sky: the sky leans toward the board's light
 * colours but keeps most of its own, as no picture says what colour a sky
 * should be in this board (a sunset under a green board stays a sunset, a
 * little greener; not lime).
 */
export const SKY_SOFT: Partial<GradeParams> = { hueCommit: 0, mix: 0.3, zoneMix: 0.4, skinKeep: 0, sepKeep: 0.5 };

export type RegionKind = 'rest' | 'people' | 'sky';

/**
 * The params each region's grade is made with, from the request's own:
 * `soft` when the board shows no sky of its own (the sky then leans toward its
 * light colours, SKY_SOFT). The Mac rebuilds each grade with these.
 */
export function regionParams(kind: RegionKind, params: Partial<GradeParams>, soft: boolean): Partial<GradeParams> {
  if (kind === 'rest') return { ...params, skinKeep: 0 };
  if (kind === 'people') return { ...params, skinKeep: params.skinKeep ?? 1 };
  return { ...params, ...(soft ? SKY_SOFT : SKY_PARAMS) };
}

/**
 * One pixel's colour from the three tables' answers, by its mattes (0–1):
 * people over the rest, then the sky over that; no sky grade, the sky matte
 * counts for nothing. The preview shader (preview-gl.ts) and the Image's two
 * maskedmerge (render.ts) follow this.
 */
export function blendRegions(
  rest: ArrayLike<number>,
  people: ArrayLike<number>,
  sky: ArrayLike<number> | null,
  mSky: number,
  mPeople: number,
  out: Float64Array = new Float64Array(3),
): Float64Array {
  for (let c = 0; c < 3; c++) {
    const o = rest[c] * (1 - mPeople) + people[c] * mPeople;
    out[c] = sky ? o * (1 - mSky) + sky[c] * mSky : o;
  }
  return out;
}

/** Swatches as the bar writes them ("#rrggbb:share,…"), which `parseSwatches` reads back. */
export function swatchText(swatches: PaletteSwatch[]): string {
  return swatches.map((s) => `${oklchToHex(s)}:${s.share}`).join(',');
}

export interface RegionGrades {
  rest: Grade;
  people: Grade;
  /** Null when the photo has too little sky. */
  sky: Grade | null;
  /** The share of the photo each covers (by the sample), 0–1. */
  skyShare: number;
  peopleShare: number;
  /**
   * The sky's swatches: the board's own sky, or its light colours, as
   * `swatchText` writes them and `parseSwatches` reads them back, so the Mac
   * rebuilds the very grade from the request's text.
   */
  skySwatches: PaletteSwatch[];
  /** Whether the sky's grade leans softly (the board shows no sky; SKY_SOFT), as `regionParams` takes it. */
  soft: boolean;
}

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The board's light colours, for a sky when the board shows none of its own:
 * each swatch weighted by its share and by how light it is, so a sky takes the
 * board's pale colours rather than its shadows. A board with no light colour
 * keeps its own shares.
 */
export function lightColours(palette: PaletteSwatch[]): PaletteSwatch[] {
  const w = palette.map((s) => s.share * (0.1 + smoothstep(0.45, 0.85, s.L)));
  const total = w.reduce((a, b) => a + b, 0);
  if (!(total > 0)) return palette;
  return palette.map((s, i) => ({ ...s, share: w[i] / total })).filter((s) => s.share > 0.01);
}

/**
 * A picture's sky colours: its pixels under the sky matte, clustered into at
 * most `k` colours in OKLab (k-means from lightness quantiles), each with its
 * share. Empty when the sky covers under MIN_REGION of the picture.
 * `pixels` are encoded sRGB triplets 0–1; `sky` one weight 0–1 per pixel.
 */
export function skyColours(pixels: ArrayLike<number>, sky: ArrayLike<number>, k = 3): PaletteSwatch[] {
  const n = sky.length;
  const lab: number[] = [];
  const lin = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    if (sky[i] < 0.7) continue;
    linearToOklab(srgbDecode(pixels[i * 3]), srgbDecode(pixels[i * 3 + 1]), srgbDecode(pixels[i * 3 + 2]), lin);
    lab.push(lin[0], lin[1], lin[2]);
  }
  const m = lab.length / 3;
  if (m < Math.max(8, MIN_REGION * n)) return [];
  // Start from lightness quantiles, so the clusters span the sky's light.
  const order = Array.from({ length: m }, (_, i) => i).sort((a, b) => lab[a * 3] - lab[b * 3]);
  const c = new Float64Array(k * 3);
  for (let j = 0; j < k; j++) {
    const at = order[Math.min(m - 1, Math.floor(((j + 0.5) / k) * m))] * 3;
    c[j * 3] = lab[at];
    c[j * 3 + 1] = lab[at + 1];
    c[j * 3 + 2] = lab[at + 2];
  }
  const of = new Int32Array(m);
  for (let it = 0; it < 12; it++) {
    for (let i = 0; i < m; i++) {
      let best = 0;
      let bd = Infinity;
      for (let j = 0; j < k; j++) {
        const d = (lab[i * 3] - c[j * 3]) ** 2 + (lab[i * 3 + 1] - c[j * 3 + 1]) ** 2 + (lab[i * 3 + 2] - c[j * 3 + 2]) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
      of[i] = best;
    }
    const sum = new Float64Array(k * 4);
    for (let i = 0; i < m; i++) {
      const j = of[i];
      sum[j * 4] += lab[i * 3];
      sum[j * 4 + 1] += lab[i * 3 + 1];
      sum[j * 4 + 2] += lab[i * 3 + 2];
      sum[j * 4 + 3]++;
    }
    for (let j = 0; j < k; j++) {
      if (!sum[j * 4 + 3]) continue;
      c[j * 3] = sum[j * 4] / sum[j * 4 + 3];
      c[j * 3 + 1] = sum[j * 4 + 1] / sum[j * 4 + 3];
      c[j * 3 + 2] = sum[j * 4 + 2] / sum[j * 4 + 3];
    }
  }
  const count = new Float64Array(k);
  for (let i = 0; i < m; i++) count[of[i]]++;
  const out: PaletteSwatch[] = [];
  for (let j = 0; j < k; j++) {
    if (!count[j]) continue;
    // Back through sRGB so the swatch is a colour a picture can hold.
    oklabToLinear(c[j * 3], c[j * 3 + 1], c[j * 3 + 2], lin);
    for (let t = 0; t < 3; t++) lin[t] = srgbDecode(srgbEncode(Math.min(1, Math.max(0, lin[t]))));
    const okl = linearToOklab(lin[0], lin[1], lin[2], new Float64Array(3));
    out.push({ L: okl[0], C: Math.hypot(okl[1], okl[2]), H: ((Math.atan2(okl[2], okl[1]) * 180) / Math.PI + 360) % 360, share: count[j] / m });
  }
  return out;
}

/** Samples where the weight is at least `from` (or under it, `below`), as a new triplet array. */
function pick(sample: ArrayLike<number>, w: ArrayLike<number>, keep: (v: number) => boolean): Float32Array {
  const n = w.length;
  let m = 0;
  for (let i = 0; i < n; i++) if (keep(w[i])) m++;
  const out = new Float32Array(m * 3);
  for (let i = 0, j = 0; i < n; i++) {
    if (!keep(w[i])) continue;
    out[j++] = sample[i * 3];
    out[j++] = sample[i * 3 + 1];
    out[j++] = sample[i * 3 + 2];
  }
  return out;
}

const mean = (w: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < w.length; i++) s += w[i];
  return w.length ? s / w.length : 0;
};

/**
 * The three grades for a photo: `sample` its encoded sRGB triplets (as
 * makeGrade takes), `sky` and `people` one matte weight 0–1 per sample pixel,
 * `boardSky` the board picture's own sky colours (skyColours), empty when it
 * shows none or there is no picture.
 */
export function makeRegionGrades(
  palette: PaletteSwatch[],
  params: Partial<GradeParams>,
  sample: ArrayLike<number>,
  sky: ArrayLike<number>,
  people: ArrayLike<number>,
  boardSky: PaletteSwatch[] = [],
): RegionGrades {
  const skyShare = mean(sky);
  const peopleShare = mean(people);
  const hasSky = skyShare >= MIN_REGION;
  // The rest's share-out is made from the colours outside the sky, so the
  // board's shares go to them; with little else, from the whole photo.
  const outside = hasSky ? pick(sample, sky, (v) => v < 0.5) : null;
  const restSample = outside && outside.length >= 3 * 64 ? outside : sample;
  const soft = !boardSky.length;
  const rest = makeGrade(palette, regionParams('rest', params, soft), restSample);
  const people0 = makeGrade(palette, regionParams('people', params, soft), restSample);
  const skySwatches = parseSwatches(swatchText(soft ? lightColours(palette) : boardSky));
  let skyGrade: Grade | null = null;
  if (hasSky && skySwatches.length) {
    const inside = pick(sample, sky, (v) => v >= 0.5);
    if (inside.length >= 3 * 16) skyGrade = makeGrade(skySwatches, regionParams('sky', params, soft), inside);
  }
  return { rest, people: people0, sky: skyGrade, skyShare, peopleShare, skySwatches, soft };
}
