// Recolour (#227): one picture's colours on another photo.
//
// The grade is a function of colour alone, in OKLab, so it bakes into one 3D
// table that the preview shader, ffmpeg and a Lightroom fit all read the same
// way. It is made for one photo and one palette, as Huedini's is:
//   - the photo's colours are shared out over the swatches, each swatch
//     taking about its share of the photo (entropic optimal transport, by
//     colour and a little by lightness; a dark grey or a black counts more
//     by lightness, as it stands for the shadows), so a small swatch colours
//     a small part of the photo and a large one a large part;
//   - each colour then moves `mix` of the way toward the swatches it was
//     given, in a and b; toward a grey it goes all the way (a grey palette
//     gives black and white); a grey takes on some of the swatch's colour;
//   - a colour whose hue is far from the one it is given (a blue sky under
//     an amber board) goes on past grey toward it (hueCommit), where a plain
//     mix would stop at a muted grey;
//   - a colour given a pale, weaker nearby hue (a yellow sun's glow given a
//     pale teal), or in the highlights one a way round, loses chroma but
//     keeps its own hue, so it doesn't turn lime; a strong one is taken;
//   - chroma ends chromaGain times higher, never more than gainSlope × its
//     own + gainFloor (less near black and white); light colours move less,
//     so a sun or a white wall keeps most of its own;
//   - light, as Huedini's: lightness moves lightPull of the way toward the
//     swatches it is given, and a colour that gains chroma keeps the mean of
//     its encoded R, G and B (so a blue turned indigo darkens, a grey turned
//     amber lightens);
//   - light and shade (Luca, 23 Dec: "fails to adjust for lighting and
//     shade"): where a colour sits in the photo's own range of light is read
//     as the same place in the palette's light (a quantile match, its slope
//     held within zoneSlope so a palette with a gap draws no band), and a
//     colour of little chroma of its own takes the palette's colour at that
//     light, among the swatches it is given (a grey-blue sea takes the
//     palette's blue at its light, not a brown that sits there too). So
//     shade takes the palette's dark colours and light its light ones, and
//     lightness moves zoneTone of the way to that light;
//   - what falls outside sRGB loses chroma at the same lightness and hue.
// Without a photo the swatches are not balanced, and each colour goes to the
// swatches nearest it. The numbers in DEFAULT_PARAMS were fitted to Huedini's
// own output on 24 photo and palette pairs from its public promo videos
// (replica/huedini/recon.md, "Per photo"), then set by eye against its
// collage and Luca's boards; Luca tunes them by eye.

export interface PaletteSwatch {
  L: number;
  C: number;
  /** Degrees. */
  H: number;
  /** Share of the picture, 0–1. */
  share: number;
}

export type Role = 'dominant' | 'accent' | 'neutral';
export interface RoledSwatch extends PaletteSwatch {
  role: Role;
}

/** Below this chroma a swatch has no hue. */
export const NEUTRAL_CHROMA = 0.02;

export interface GradeParams {
  /** How far a colour moves toward the swatches it is given, 0–1. */
  mix: number;
  /** Weight of a lightness difference against a colour difference when sharing out. */
  lightWeight: number;
  /** Over this lightness gap a grey swatch gives the palette's cast instead of its grey (0: never). */
  castReach: number;
  /** How softly colours are shared out (an OKLab distance). */
  softness: number;
  /** How strictly each swatch takes only its share of the photo, 0–1. */
  balance: number;
  /** Chroma of the colour it is given under which a colour goes all the way. */
  drainAt: number;
  /** A colour ends with at most gainSlope × its own chroma + gainFloor. */
  gainSlope: number;
  gainFloor: number;
  /** Exponent on 4L(1 − L), which fades gainFloor toward black and white. */
  floorEnvelope: number;
  /** Above this lightness a colour moves less, so a sun or a white wall keeps its own. */
  highlightFrom: number;
  /** How much less it moves at white, 0–1. */
  highlightKeep: number;
  /** How far past the mix a colour goes toward a far hue it is given, 0–1. */
  hueCommit: number;
  /** How far apart the hues must be for that (0 the same hue, 1 opposite). */
  commitFrom: number;
  commitTo: number;
  /** A swatch, or the colour given, counts as having colour between these chromas. */
  colourFrom: number;
  colourTo: number;
  /** The colour's own chroma must reach these to go on past grey (noise in near-greys doesn't). */
  ownFrom: number;
  ownTo: number;
  /** A colour given a pale (under colourTo) nearby hue, under weakFrom–weakTo × its own chroma, keeps up to weakKeep of its own hue. */
  weakKeep: number;
  weakFrom: number;
  weakTo: number;
  /** Below this chroma a colour has no hue of its own to keep. */
  greyAt: number;
  /** Chroma after the move, times this (before the cap). */
  chromaGain: number;
  /** How far its lightness moves toward the swatches it is given. */
  lightPull: number;
  /** The pull fades out this close to black and to white. */
  lightEnds: number;
  /** How much of the mean of its encoded R, G and B a colour keeps as it gains chroma. */
  lightKeep: number;
  /** The chroma gain over which that is kept in full; a colour that loses chroma keeps its lightness. */
  lightGainAt: number;
  /** How far a colour of little chroma of its own goes to the palette's colour at its light, 0–1. */
  zoneMix: number;
  /** Its own chroma over which that fades out: a colour with a hue of its own keeps the share-out's. */
  zoneFrom: number;
  zoneTo: number;
  /** How far its lightness moves to its light in the palette, 0–1. */
  zoneTone: number;
  /** How widely the palette's colour at a light gathers swatches near that light (OKLab L). */
  zoneSigma: number;
  /** How much the swatches a colour is given count in that (a power on its share-out; 0: by light alone). */
  zoneColour: number;
  /**
   * How far a colour with a hue of its own is lit by the palette's colour at its
   * light, as a light (von Kries in OKLab's LMS) rather than a paint, 0–1: a red
   * in a warm light warms, in a cool shade cools, and stays red.
   */
  zoneRelight: number;
  /**
   * Over these lightnesses a colour with a hue of its own keeps its own: the relight fades out,
   * it takes up to `zoneKeep` less of the palette's colour, and keeps its lightness (the tone),
   * so a sun, a lamp or a glint draws no halo. Moving them moves all three.
   */
  litFrom: number;
  litTo: number;
  /** Over those, a colour with a hue of its own takes up to this much less of the palette's colour at its light. */
  zoneKeep: number;
  /** The most a relit colour's hue may turn, in degrees: it takes the light's warmth, a red stays red. */
  litTurn: number;
  /** The most a relight may raise (or, as 1 / (1 + it), lower) a colour's chroma: a light, not a saturation. 0 turns hue only. */
  litGain: number;
  /** The steepest the light map may be (and 1 / it the flattest): a clip limit, as contrast equalisation's. */
  zoneSlope: number;
  /** Of the photo's and the palette's spread of light, this much is even, so neither has an empty gap. */
  zoneFloor: number;
  /** How widely a swatch's light spreads in the palette's, and a colour's in the photo's. */
  zonePalette: number;
  zonePhoto: number;
}

export const DEFAULT_PARAMS: GradeParams = {
  mix: 0.58,
  lightWeight: 0.25,
  castReach: 0.2,
  softness: 0.1,
  balance: 0.47,
  drainAt: 0.02,
  gainSlope: 2.4,
  gainFloor: 0.09,
  floorEnvelope: 0.5,
  highlightFrom: 0.8,
  highlightKeep: 0.5,
  hueCommit: 0.6,
  commitFrom: 0.45,
  commitTo: 0.9,
  colourFrom: 0.025,
  colourTo: 0.06,
  ownFrom: 0.03,
  ownTo: 0.08,
  weakKeep: 1,
  weakFrom: 0.4,
  weakTo: 1.2,
  greyAt: 0.03,
  chromaGain: 1.15,
  lightPull: 0.19,
  lightEnds: 0.15,
  lightKeep: 1,
  lightGainAt: 0.01,
  zoneMix: 0.85,
  zoneFrom: 0.04,
  zoneTo: 0.14,
  zoneTone: 0.3,
  zoneSigma: 0.12,
  zoneColour: 1,
  zoneRelight: 0,
  litFrom: 0.65,
  litTo: 0.9,
  zoneKeep: 0.5,
  litTurn: 25,
  litGain: 0,
  zoneSlope: 2.5,
  zoneFloor: 0.1,
  zonePalette: 0.05,
  zonePhoto: 0.02,
};

/**
 * Roles from the bar: a swatch under NEUTRAL_CHROMA is neutral; the two
 * largest-share colourful swatches are Dominant, the other colourful ones Accent.
 */
export function roles(swatches: PaletteSwatch[]): RoledSwatch[] {
  const colourful = swatches
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => s.C >= NEUTRAL_CHROMA && s.share > 0)
    .sort((x, y) => y.s.share - x.s.share || x.i - y.i);
  const dominant = new Set(colourful.slice(0, 2).map(({ i }) => i));
  return swatches.map((s, i) => ({
    ...s,
    role: s.C < NEUTRAL_CHROMA || !(s.share > 0) ? 'neutral' : dominant.has(i) ? 'dominant' : 'accent',
  }));
}

export interface Grade {
  swatches: RoledSwatch[];
  params: GradeParams;
  /** Swatches in OKLab: L, a, b, then log share, four numbers each. */
  sw: Float64Array;
  /** Per swatch: balance × its transport potential ÷ softness², plus its log share. */
  bias: Float64Array;
  /** Per swatch: how much it is a grey, 0–1. */
  grey: Float64Array;
  /** The palette's cast: its Dominant swatch with the largest share, in a and b (0, 0 with none). */
  cast: [number, number];
  /**
   * Light: for lightness k / (LIGHT_POINTS − 1), the lightness at the same
   * place in the palette's light (read between points). Made from the photo,
   * so the sheet sends it with `bias`; without a photo its light counts as even.
   */
  light: Float64Array;
}

/** How many points the light map keeps. */
export const LIGHT_POINTS = 65;

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

const RAD = Math.PI / 180;
/** The most photo colours the sharing-out looks at. */
const SAMPLE = 2048;
const ITERATIONS = 120;

function swatchesLab(roled: RoledSwatch[]): Float64Array {
  const live = roled.filter((s) => s.share > 0);
  const total = live.reduce((t, s) => t + s.share, 0);
  const sw = new Float64Array(live.length * 4);
  live.forEach((s, j) => {
    // A neutral swatch is grey: a palette of greys gives black and white.
    const C = s.role === 'neutral' ? 0 : s.C;
    sw[j * 4] = s.L;
    sw[j * 4 + 1] = C * Math.cos(s.H * RAD);
    sw[j * 4 + 2] = C * Math.sin(s.H * RAD);
    sw[j * 4 + 3] = Math.log(s.share / total);
  });
  return sw;
}

/**
 * The grade for a palette, made for one photo when `photo` is given: encoded
 * sRGB triplets (0–1) of a small copy of it, in any order.
 */
export function makeGrade(swatches: PaletteSwatch[], params: Partial<GradeParams> = {}, photo?: ArrayLike<number>): Grade {
  let lab: Float64Array | undefined;
  if (photo && photo.length >= 3) {
    const n = Math.floor(photo.length / 3);
    const step = Math.max(1, n / SAMPLE);
    const m = Math.min(n, SAMPLE);
    lab = new Float64Array(m * 3);
    const o = new Float64Array(3);
    for (let k = 0; k < m; k++) {
      const i = Math.floor(k * step) * 3;
      linearToOklab(srgbDecode(photo[i]), srgbDecode(photo[i + 1]), srgbDecode(photo[i + 2]), o);
      lab.set(o, k * 3);
    }
  }
  return makeGradeLab(swatches, params, lab);
}

/** As makeGrade, with the photo's colours already in OKLab (L, a, b triplets). */
export function makeGradeLab(swatches: PaletteSwatch[], params: Partial<GradeParams> = {}, lab?: Float64Array): Grade {
  const p = { ...DEFAULT_PARAMS, ...params };
  const roled = roles(swatches);
  const sw = swatchesLab(roled);
  const K = sw.length / 4;
  const bias = new Float64Array(K);
  for (let j = 0; j < K; j++) bias[j] = sw[j * 4 + 3];
  // A swatch without colour stands for a lightness, a dark one for the shadows.
  const grey = new Float64Array(K);
  for (let j = 0; j < K; j++) grey[j] = 1 - smoothstep(p.colourFrom, p.colourTo, Math.hypot(sw[j * 4 + 1], sw[j * 4 + 2]));
  // The first Dominant is the largest colourful swatch (roles), its index among the live ones.
  const live = roled.filter((s) => s.share > 0);
  const first = live.reduce((best, s, j) => (s.role === 'dominant' && (best < 0 || s.share > live[best].share) ? j : best), -1);
  const cast: [number, number] = first >= 0 ? [sw[first * 4 + 1], sw[first * 4 + 2]] : [0, 0];
  const N = lab ? Math.floor(lab.length / 3) : 0;
  if (N > 0 && K > 1 && p.balance > 0) {
    // Entropic optimal transport, in the log domain: f over the photo's
    // colours (each 1/N), g over the swatches (each its share).
    const eps = p.softness * p.softness;
    const cost = new Float64Array(N * K);
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < K; j++) {
        const dl = p.lightWeight * (lab![i * 3] - sw[j * 4]);
        const da = lab![i * 3 + 1] - sw[j * 4 + 1];
        const db = lab![i * 3 + 2] - sw[j * 4 + 2];
        cost[i * K + j] = (dl * dl + da * da + db * db) / eps;
      }
    }
    const f = new Float64Array(N);
    const g = new Float64Array(K);
    const logN = Math.log(N);
    for (let it = 0; it < ITERATIONS; it++) {
      for (let i = 0; i < N; i++) {
        let mx = -Infinity;
        for (let j = 0; j < K; j++) mx = Math.max(mx, g[j] - cost[i * K + j] + sw[j * 4 + 3]);
        let s = 0;
        for (let j = 0; j < K; j++) s += Math.exp(g[j] - cost[i * K + j] + sw[j * 4 + 3] - mx);
        f[i] = -(mx + Math.log(s));
      }
      for (let j = 0; j < K; j++) {
        let mx = -Infinity;
        for (let i = 0; i < N; i++) mx = Math.max(mx, f[i] - cost[i * K + j]);
        let s = 0;
        for (let i = 0; i < N; i++) s += Math.exp(f[i] - cost[i * K + j] - mx);
        g[j] = -(mx + Math.log(s) - logN);
      }
    }
    let mean = 0;
    for (let j = 0; j < K; j++) mean += g[j] / K;
    for (let j = 0; j < K; j++) bias[j] += p.balance * (g[j] - mean);
  }
  return { swatches: roled, params: p, sw, bias, grey, cast, light: lightMap(sw, lab, p) };
}


// ─── Light and shade ─────────────────────────────────────────────────────

const LIGHT_STEPS = 512;
/**
 * The spread of light of a set of lightnesses (a sum of bells, `floor` of it
 * even), as a table of its running total, 0–1. Each bell is folded back at 0
 * and 1, so a blown sky or a black swatch counts in full.
 */
function lightSpread(centres: ArrayLike<number>, weights: ArrayLike<number> | null, spread: number, floor: number): Float64Array {
  const pdf = new Float64Array(LIGHT_STEPS + 1);
  let tot = 0;
  for (let j = 0; j < centres.length; j++) tot += weights ? weights[j] : 1;
  for (let k = 0; k <= LIGHT_STEPS; k++) {
    const L = k / LIGHT_STEPS;
    let s = 0;
    for (let j = 0; j < centres.length; j++) {
      const w = (weights ? weights[j] : 1) / tot;
      for (const c of [centres[j], -centres[j], 2 - centres[j]]) {
        const d = (L - c) / spread;
        if (d * d < 40) s += w * Math.exp(-0.5 * d * d);
      }
    }
    pdf[k] = s;
  }
  let mean = 0;
  for (let k = 0; k <= LIGHT_STEPS; k++) mean += pdf[k] / (LIGHT_STEPS + 1);
  const cdf = new Float64Array(LIGHT_STEPS + 1);
  let acc = 0;
  for (let k = 0; k <= LIGHT_STEPS; k++) {
    acc += (1 - floor) * pdf[k] + floor * Math.max(mean, 1e-9);
    cdf[k] = acc;
  }
  for (let k = 0; k <= LIGHT_STEPS; k++) cdf[k] /= acc;
  return cdf;
}
function spreadAt(t: Float64Array, L: number): number {
  const x = Math.min(LIGHT_STEPS, Math.max(0, L * LIGHT_STEPS));
  const k = Math.min(LIGHT_STEPS - 1, Math.floor(x));
  return t[k] + (t[k + 1] - t[k]) * (x - k);
}
function spreadInverse(t: Float64Array, q: number): number {
  let lo = 0;
  let hi = LIGHT_STEPS;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t[m] < q) lo = m;
    else hi = m;
  }
  const f = (q - t[lo]) / Math.max(1e-12, t[hi] - t[lo]);
  return (lo + Math.min(1, Math.max(0, f))) / LIGHT_STEPS;
}

/**
 * The light map: a lightness to the palette's at the same place in its spread
 * of light, its slope held within 1/zoneSlope … zoneSlope (what was clipped
 * spread evenly, so 0 and 1 stay put). Without a photo its light counts as even.
 */
function lightMap(sw: Float64Array, lab: Float64Array | undefined, p: GradeParams): Float64Array {
  const K = sw.length / 4;
  const out = new Float64Array(LIGHT_POINTS);
  if (K === 0) {
    for (let k = 0; k < LIGHT_POINTS; k++) out[k] = k / (LIGHT_POINTS - 1);
    return out;
  }
  const N = lab ? Math.floor(lab.length / 3) : 0;
  let photo: Float64Array;
  if (N > 0) {
    const Ls = new Float64Array(N);
    for (let i = 0; i < N; i++) Ls[i] = lab![i * 3];
    photo = lightSpread(Ls, null, p.zonePhoto, p.zoneFloor);
  } else {
    photo = new Float64Array(LIGHT_STEPS + 1);
    for (let k = 0; k <= LIGHT_STEPS; k++) photo[k] = k / LIGHT_STEPS;
  }
  const Lj = new Float64Array(K);
  const wj = new Float64Array(K);
  for (let j = 0; j < K; j++) {
    Lj[j] = sw[j * 4];
    wj[j] = Math.exp(sw[j * 4 + 3]);
  }
  const palette = lightSpread(Lj, wj, p.zonePalette, p.zoneFloor);
  const slope = new Float64Array(LIGHT_STEPS);
  const lim = Math.max(1, p.zoneSlope);
  const clip = (v: number) => Math.min(lim, Math.max(1 / lim, v));
  let prev = 0;
  for (let k = 0; k < LIGHT_STEPS; k++) {
    const next = spreadInverse(palette, spreadAt(photo, (k + 1) / LIGHT_STEPS));
    slope[k] = clip((next - prev) * LIGHT_STEPS);
    prev = next;
  }
  for (let r = 0; r < 8; r++) {
    let sum = 0;
    for (let k = 0; k < LIGHT_STEPS; k++) sum += slope[k];
    const add = (LIGHT_STEPS - sum) / LIGHT_STEPS;
    for (let k = 0; k < LIGHT_STEPS; k++) slope[k] = clip(slope[k] + add);
  }
  let sum = 0;
  for (let k = 0; k < LIGHT_STEPS; k++) sum += slope[k];
  const per = (LIGHT_STEPS / (LIGHT_POINTS - 1));
  let acc = 0;
  out[0] = 0;
  for (let k = 0; k < LIGHT_STEPS; k++) {
    acc += slope[k] / sum;
    if ((k + 1) % per === 0) out[(k + 1) / per] = acc;
  }
  out[LIGHT_POINTS - 1] = 1;
  return out;
}

/** Where lightness `L` sits in the palette's light (the grade's light map, read between points). */
export function lightAt(g: Grade, L: number): number {
  const n = g.light.length - 1;
  const x = Math.min(n, Math.max(0, L * n));
  const k = Math.min(n - 1, Math.floor(x));
  return g.light[k] + (g.light[k + 1] - g.light[k]) * (x - k);
}

const lin3 = new Float64Array(3);
/** The mean of a colour's encoded sRGB, each clamped to 0–1. */
function meanLevel(L: number, a: number, b: number): number {
  oklabToLinear(L, a, b, lin3);
  let s = 0;
  for (let c = 0; c < 3; c++) s += srgbEncode(Math.min(1, Math.max(0, lin3[c])));
  return s / 3;
}
/** The lightness at which (a, b) has that mean (it rises with lightness). */
function levelFor(target: number, a: number, b: number): number {
  let lo = 0;
  let hi = 1;
  // 12 halvings: L to 1/4096, under a tenth of an 8-bit level.
  for (let i = 0; i < 12; i++) {
    const m = (lo + hi) / 2;
    if (meanLevel(m, a, b) < target) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/** Per swatch, how much of it a colour is given (scratch for gradeOklabRaw). */
let given = new Float64Array(16);
/**
 * The full grade on one OKLab colour (strength 1), before the gamut is
 * enforced. Writes L, a, b into `out`.
 */
export function gradeOklabRaw(g: Grade, L: number, a: number, b: number, out: Float64Array): Float64Array {
  const p = g.params;
  const K = g.bias.length;
  if (given.length < K) given = new Float64Array(K);
  out[0] = L;
  if (K === 0) {
    out[1] = a;
    out[2] = b;
    return out;
  }
  // The swatches it is given, and how much of each.
  const eps = p.softness * p.softness;
  let mx = -Infinity;
  for (let j = 0; j < K; j++) {
    const dl = p.lightWeight * (L - g.sw[j * 4]);
    const da = a - g.sw[j * 4 + 1];
    const db = b - g.sw[j * 4 + 2];
    mx = Math.max(mx, g.bias[j] - (dl * dl + da * da + db * db) / eps);
  }
  let W = 0;
  let A = 0;
  let B = 0;
  let Lw = 0;
  for (let j = 0; j < K; j++) {
    const dl = p.lightWeight * (L - g.sw[j * 4]);
    const da = a - g.sw[j * 4 + 1];
    const db = b - g.sw[j * 4 + 2];
    const w = Math.exp(g.bias[j] - (dl * dl + da * da + db * db) / eps - mx);
    given[j] = w;
    W += w;
    let sa = g.sw[j * 4 + 1];
    let sb = g.sw[j * 4 + 2];
    // A grey stands for the photo's greys at its own lightness: a colour far
    // lighter or darker than it (a sky given the black) takes the palette's
    // cast from it instead of its grey.
    if (g.grey[j] > 0 && p.castReach > 0) {
      const t = (L - g.sw[j * 4]) / p.castReach;
      const k = g.grey[j] * (1 - Math.exp(-t * t));
      sa += k * (g.cast[0] - sa);
      sb += k * (g.cast[1] - sb);
    }
    A += w * sa;
    B += w * sb;
    Lw += w * g.sw[j * 4];
  }
  A /= W;
  B /= W;
  Lw /= W;
  const C = Math.hypot(a, b);
  const Ct = Math.hypot(A, B);
  // Light colours move less; toward a grey they still go all the way.
  const mix = p.highlightKeep > 0 ? p.mix * (1 - p.highlightKeep * smoothstep(p.highlightFrom, 1, L)) : p.mix;
  let m = p.drainAt > 0 ? mix + (1 - mix) * (1 - smoothstep(0, p.drainAt, Ct)) : mix;
  // A hue far from the one it is given: the line between them passes near
  // grey, so go on toward the given colour instead of stopping muted.
  const apart = C > 1e-9 && Ct > 1e-9 ? (1 - (a * A + b * B) / (C * Ct)) / 2 : 0;
  const far = p.hueCommit > 0
    ? p.hueCommit * smoothstep(p.commitFrom, p.commitTo, apart) * smoothstep(p.colourFrom, p.colourTo, Ct) * smoothstep(p.ownFrom, p.ownTo, C)
    : 0;
  m += (1 - m) * far;
  let a2 = a + m * (A - a);
  let b2 = b + m * (B - b);
  // Given a pale nearby hue weaker than its own: lose chroma, keep its own
  // hue (no lime round a yellow sun given a pale teal). A far hue goes on,
  // above; a strong one (green given teal) is taken, but not in the highlights.
  if (p.weakKeep > 0 && C > 1e-9) {
    const near = 1 - smoothstep(p.commitFrom, p.commitTo, apart);
    const weak = (1 - smoothstep(p.colourFrom, p.colourTo, Ct)) * (1 - smoothstep(p.weakFrom, p.weakTo, Ct / C));
    // In the highlights, given a hue a way round from its own (yellow given
    // teal, not gold given orange), whatever its strength: a sun's glow and
    // core keep their own.
    const glow = smoothstep(p.highlightFrom, 1, L) * smoothstep(0.08, 0.2, apart);
    const keep = p.weakKeep * near * Math.max(weak, glow) * smoothstep(0, p.greyAt, C);
    if (keep > 0) {
      const k = Math.hypot(a2, b2) / C;
      a2 += keep * (k * a - a2);
      b2 += keep * (k * b - b2);
    }
  }
  a2 *= p.chromaGain;
  b2 *= p.chromaGain;
  const C2 = Math.hypot(a2, b2);
  const cap = p.gainSlope * C + p.gainFloor * (p.floorEnvelope > 0 ? Math.max(0, 4 * L * (1 - L)) ** p.floorEnvelope : 1);
  if (C2 > cap) {
    a2 *= cap / C2;
    b2 *= cap / C2;
  }
  // Light: toward the swatches' lightness (black and white stay put), and
  // the mean of R, G and B kept as it gains colour.
  let L2 = L + p.lightPull * smoothstep(0, p.lightEnds, L) * smoothstep(0, p.lightEnds, 1 - L) * (Lw - L);
  if (p.lightKeep > 0) {
    const gain = p.lightGainAt > 0 ? smoothstep(0, p.lightGainAt, Math.hypot(a2, b2) - C) : 1;
    if (gain > 0) L2 += gain * p.lightKeep * (levelFor(meanLevel(L, a, b), a2, b2) - L);
  }
  // Light and shade: a colour of little chroma of its own takes the palette's
  // colour at its light, among the swatches it is given; its lightness moves
  // zoneTone of the way there. Black and white stay put.
  if (p.zoneMix > 0 || p.zoneTone > 0) {
    const a1 = a2;
    const b1 = b2;
    const Lz = lightAt(g, L);
    let wa = 0;
    let wb = 0;
    let wt = 0;
    for (let j = 0; j < K; j++) {
      const d = (Lz - g.sw[j * 4]) / p.zoneSigma;
      const w = (p.zoneColour === 1 ? given[j] : given[j] ** p.zoneColour) * Math.exp(-0.5 * d * d);
      wa += w * g.sw[j * 4 + 1];
      wb += w * g.sw[j * 4 + 2];
      wt += w;
    }
    const ends = smoothstep(0, 0.08, L) * smoothstep(0, 0.06, 1 - L);
    if (wt > 1e-300) {
      const ra = wa / wt;
      const rb = wb / wt;
      // As the share-out, for a colour with a hue of its own: in the
      // highlights it moves less, and keeps its hue from one a way round (a
      // sun's glow doesn't turn lime under a teal board's light swatch). A
      // white without one (snow, cloud) takes the light's colour.
      const high = smoothstep(p.highlightFrom, 1, L);
      const Cr = Math.hypot(ra, rb);
      const apartZ = C > 1e-9 && Cr > 1e-9 ? (1 - (a * ra + b * rb) / (C * Cr)) / 2 : 0;
      const glow = high * smoothstep(0.08, 0.2, apartZ) * (1 - smoothstep(p.commitFrom, p.commitTo, apartZ)) * smoothstep(0, p.greyAt, C);
      const own = smoothstep(0, p.greyAt, C);
      const k = p.zoneMix * (1 - smoothstep(p.zoneFrom, p.zoneTo, C)) * (1 - p.zoneKeep * smoothstep(p.litFrom, p.litTo, L) * own) * (1 - p.weakKeep * glow);
      a2 += k * (ra - a2);
      b2 += k * (rb - b2);
      // (Fading in from Lz 0.001 to 0.02: no step where the gains' divisor runs out.)
      const lit = p.zoneRelight * smoothstep(p.zoneFrom, p.zoneTo, C) * (1 - smoothstep(p.litFrom, p.litTo, L)) * (1 - p.weakKeep * glow) * smoothstep(1e-3, 0.02, Lz);
      if (lit > 0) {
        const pa = a2;
        const pb = b2;
        // The light's colour as gains on L, M and S (cube-rooted): white at Lz
        // goes to the palette's colour there. Lightness stays the layer's.
        const gl = Math.max(1e-3, (Lz + 0.3963377774 * ra + 0.2158037573 * rb) / Lz) ** lit;
        const gm = Math.max(1e-3, (Lz - 0.1055613458 * ra - 0.0638541728 * rb) / Lz) ** lit;
        const gs = Math.max(1e-3, (Lz - 0.0894841775 * ra - 1.291485548 * rb) / Lz) ** lit;
        const Lh = Math.min(1, Math.max(0, L2));
        const l_ = (Lh + 0.3963377774 * a2 + 0.2158037573 * b2) * gl;
        const m_ = (Lh - 0.1055613458 * a2 - 0.0638541728 * b2) * gm;
        const s_ = (Lh - 0.0894841775 * a2 - 1.291485548 * b2) * gs;
        a2 = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
        b2 = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
        // Its hue turns at most litTurn and its chroma changes at most litGain:
        // the light warms or cools it and keeps what it is (no halo of colour
        // round a sun, where the relight fades out).
        const Cp = Math.hypot(pa, pb);
        const Cn = Math.min(Cp * (1 + p.litGain), Math.max(Cp / (1 + p.litGain), Math.hypot(a2, b2)));
        if (Cp > 1e-6 && Cn > 1e-6) {
          const was = Math.hypot(a2, b2);
          if (was > 1e-9) {
            a2 *= Cn / was;
            b2 *= Cn / was;
          } else {
            a2 = (pa * Cn) / Cp;
            b2 = (pb * Cn) / Cp;
          }
          // A light opposite a colour's hue would turn it through grey, where the
          // turn's side is a coin toss (+25° one level, −25° the next): the turn
          // allowed falls to none as the light's turn nears half way round, and a
          // colour whose relit chroma collapses keeps its colour as it was.
          const turn = Math.atan2(pa * b2 - pb * a2, pa * a2 + pb * b2);
          const t = Math.sign(turn) * Math.min(Math.abs(turn), p.litTurn * RAD) * (1 - smoothstep(Math.PI / 2, Math.PI, Math.abs(turn)));
          const keep = smoothstep(0.3, 0.7, was / Cp);
          a2 = pa + keep * ((Cn / Cp) * (pa * Math.cos(t) - pb * Math.sin(t)) - pa);
          b2 = pb + keep * ((Cn / Cp) * (pa * Math.sin(t) + pb * Math.cos(t)) - pb);
        }
      }
    }
    // A light source keeps its own light: a colourful highlight (a sun's glow,
    // a lamp) darkened toward the palette loses its colour and leaves a pale
    // ring round the sun. Snow and cloud, without colour, still move.
    L2 += p.zoneTone * ends * (1 - smoothstep(p.litFrom, p.litTo, L) * smoothstep(p.zoneFrom, p.zoneTo, C)) * (Lz - L);
    const C3 = Math.hypot(a2, b2);
    if (C3 > cap) {
      a2 *= cap / C3;
      b2 *= cap / C3;
    }
    // Near black and white only the layer's own change fades: what the
    // share-out gave stays (a sun's pale glow keeps its colour).
    a2 = a1 + ends * (a2 - a1);
    b2 = b1 + ends * (b2 - b1);
  }
  out[0] = Math.min(1, Math.max(0, L2));
  out[1] = a2;
  out[2] = b2;
  return out;
}

// ─── OKLab ↔ linear sRGB ↔ encoded sRGB ──────────────────────────────────

export const srgbDecode = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const srgbEncode = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);

export function linearToOklab(r: number, g: number, b: number, out: Float64Array): Float64Array {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return out;
}

export function oklabToLinear(L: number, a: number, b: number, out: Float64Array): Float64Array {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return out;
}

const EPS = 1e-6;
const inGamut = (rgb: Float64Array) =>
  rgb[0] >= -EPS && rgb[0] <= 1 + EPS && rgb[1] >= -EPS && rgb[1] <= 1 + EPS && rgb[2] >= -EPS && rgb[2] <= 1 + EPS;

/**
 * Into sRGB by losing chroma at the same lightness and hue. Writes the linear
 * sRGB result into `rgb` and returns the chroma scale used (1 when it fit).
 */
export function fitGamut(L: number, a: number, b: number, rgb: Float64Array): number {
  oklabToLinear(L, a, b, rgb);
  if (inGamut(rgb)) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    oklabToLinear(L, a * mid, b * mid, rgb);
    if (inGamut(rgb)) lo = mid;
    else hi = mid;
  }
  oklabToLinear(L, a * lo, b * lo, rgb);
  for (let c = 0; c < 3; c++) rgb[c] = Math.min(1, Math.max(0, rgb[c]));
  return lo;
}

const lab0 = new Float64Array(3);
const lab1 = new Float64Array(3);
const lin = new Float64Array(3);

/** What `gradeParts` keeps for one colour: its OKLab, the graded colour in linear sRGB, and in OKLab. */
export const PARTS = 9;

/**
 * The grade's work on one encoded sRGB colour at full strength, written to
 * `out` at `at` (PARTS numbers), so that any strength after it is only a
 * blend (`partsAt`): the table keeps them for Strength's slider (table.ts).
 */
export function gradeParts(g: Grade, r: number, gr: number, b: number, out: Float64Array, at = 0): Float64Array {
  linearToOklab(srgbDecode(r), srgbDecode(gr), srgbDecode(b), lab0);
  gradeOklabRaw(g, lab0[0], lab0[1], lab0[2], lab1);
  fitGamut(lab1[0], lab1[1], lab1[2], lin);
  out.set(lab0, at);
  out.set(lin, at + 3);
  linearToOklab(lin[0], lin[1], lin[2], lab1);
  out.set(lab1, at + 6);
  return out;
}

/** The colour `gradeParts` kept, at `strength` (0–1), as encoded sRGB in `out`. */
export function partsAt(parts: Float64Array, at: number, strength: number, out: Float64Array): Float64Array {
  if (strength < 1) {
    const s = Math.max(0, strength);
    oklabToLinear(
      parts[at] + (parts[at + 6] - parts[at]) * s,
      parts[at + 1] + (parts[at + 7] - parts[at + 1]) * s,
      parts[at + 2] + (parts[at + 8] - parts[at + 2]) * s,
      lin,
    );
  } else {
    lin[0] = parts[at + 3];
    lin[1] = parts[at + 4];
    lin[2] = parts[at + 5];
  }
  for (let c = 0; c < 3; c++) out[c] = srgbEncode(Math.min(1, Math.max(0, lin[c])));
  return out;
}

const one = new Float64Array(PARTS);

/**
 * One encoded sRGB colour (0–1) through the grade at `strength` (0–1), back
 * to encoded sRGB in `out`. Strength blends with no change, in OKLab.
 */
export function gradeSrgb(g: Grade, r: number, gr: number, b: number, strength: number, out: Float64Array): Float64Array {
  if (!(strength > 0)) {
    out[0] = r;
    out[1] = gr;
    out[2] = b;
    return out;
  }
  return partsAt(gradeParts(g, r, gr, b, one), 0, strength, out);
}

// ─── The bar's swatches ───────────────────────────────────────────────────

/** "#rrggbb" to OKLCH. */
export function hexToOklch(hex: string): { L: number; C: number; H: number } {
  const n = parseInt(hex.replace('#', ''), 16);
  const out = linearToOklab(
    srgbDecode(((n >> 16) & 255) / 255),
    srgbDecode(((n >> 8) & 255) / 255),
    srgbDecode((n & 255) / 255),
    new Float64Array(3),
  );
  let H = Math.atan2(out[2], out[1]) / RAD;
  if (H < 0) H += 360;
  return { L: out[0], C: Math.hypot(out[1], out[2]), H };
}

/**
 * The bar's own `data-swatches` ("#rrggbb:share,…", as the Archive writes it)
 * to palette swatches. Anything malformed is left out.
 */
export function parseSwatches(text: string): PaletteSwatch[] {
  return text
    .split(',')
    .map((x) => x.trim().split(':'))
    .filter(([hex, share]) => /^#[0-9a-f]{6}$/i.test(hex ?? '') && Number(share) > 0)
    .slice(0, 12)
    .map(([hex, share]) => ({ ...hexToOklch(hex), share: Number(share) }));
}
