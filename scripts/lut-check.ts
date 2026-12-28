// LUT check (#228): does a Recolour LUT do outside the app what the app says
// it does?
//
//   npm run lut:check                                  what each command does,
//                                                      and the steps in Resolve
//   npm run lut:check -- chart [--out <dir>]
//   npm run lut:check -- lut <slog3-cine|slog3-sgamut3|rec709> [--size 33|65] [--strength 0.75] [--out file.cube]
//   npm run lut:check -- compare <lut.cube> <render.tif>
//   npm run lut:check -- ffmpeg <lut.cube> [--chart file]
//   npm run lut:check -- cst <slog3-cine|slog3-sgamut3> <render.tif>
//
// The chart is a 1920×1080 16-bit TIFF of 16 px patches in the LUT's input
// space: every 17³ lattice colour, 1,000 random ones, 1,500 colours as an
// S-Log3 camera records a real scene, a 64-step grey ramp, the rest grey. The
// list is a pure function (`patches`), so compare and cst make it again rather
// than read a sidecar. Each patch's centre 8×8 is measured in the render.
//
// compare also reads the LUT trilinearly, as Resolve does unless its project
// says Tetrahedral, and says which of the two readings the render fits.
//
// ΔE is OKLab × 100, both sides decoded from gamma 2.4 to linear Rec.709 first:
// what a LUT gives out is in Resolve's timeline encoding (footage.ts).
//
// Paths are read from the folder npm was run in (INIT_CWD), not the repo's.
//
// A hidden option makes a stand-in for Resolve's Color Space Transform, to
// test `cst` itself: `chart --fake-cst <slog3-cine|slog3-sgamut3> [--video-levels]`
// writes lut-chart-cst.tif (or lut-chart-cst-video.tif), the chart through the
// exact conversion with no shoulder, clipped, as Resolve's with tone mapping None.

import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  bakeLut, DEFAULT_LUT_SIZE, footageToSrgb, gamma24Decode, gamma24Encode, KNEE, linearToSlog3, LUT_SIZES, lutName,
  slog3ToLinear, srgbToTimeline, TO_REC709, type FootageSpace,
} from '../src/lib/recolour/footage';
import { linearToOklab, makeGrade, srgbDecode, type PaletteSwatch } from '../src/lib/recolour/grade';
import { fromCube, lookup, toCube } from '../src/lib/recolour/table';
import { readTiff16, writeTiff16 } from '../src/lib/recolour/tiff16';
import { ffmpeg, hasFfmpeg } from '../src/lib/motion/ffmpeg';

type Triple = [number, number, number];

const WIDTH = 1920;
const HEIGHT = 1080;
const PATCH = 16;
const COLS = WIDTH / PATCH;
/** Whole rows of patches; the 8 px left at the bottom are grey. */
const ROWS = Math.floor(HEIGHT / PATCH);
const LATTICE = 17;
const RANDOM = 1000;
const CAMERA = 1500;
const RAMP = 64;
const GREY = 0.5;
const SEED = 228;
const CHART = 'lut-chart.tif';

/** compare: the LUT through Resolve or ffmpeg against the app's reading of it. */
const LUT_P95 = 0.5;
/** cst: Resolve's own transform against the app's plain conversion. */
const CST_P95 = 1;

/** The palette footage.test.ts bakes its LUTs from. */
const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

const SPACES: Record<string, FootageSpace> = {
  'slog3-cine': { footage: 'slog3', gamut: 'cine' },
  'slog3-sgamut3': { footage: 'slog3', gamut: 'sgamut3' },
  rec709: { footage: 'rec709', gamut: 'cine' },
};

// ─── Arguments ─────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const VALUED = new Set(['--out', '--size', '--strength', '--chart', '--fake-cst']);
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const positional = args.filter((a, i) => !a.startsWith('--') && !VALUED.has(args[i - 1]));
const here = (p: string) => path.resolve(process.env.INIT_CWD || process.cwd(), p);

/** A refusal with a plain message, thrown so that temp folders are still cleared. */
class Stop extends Error {}
function fail(why: string): never {
  throw new Stop(why);
}

function spaceOf(name: string | undefined, slog3Only = false): FootageSpace {
  const space = name ? SPACES[name] : undefined;
  if (!space || (slog3Only && space.footage !== 'slog3')) {
    fail(`Footage: ${slog3Only ? 'slog3-cine or slog3-sgamut3' : 'slog3-cine, slog3-sgamut3 or rec709'} (got ${name ?? 'nothing'})`);
  }
  return space;
}

// ─── The chart ─────────────────────────────────────────────────────────────

/** mulberry32: the same random colours every run. */
function random(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Linear Rec.709 to linear S-Gamut3.Cine: TO_REC709.cine inverted. */
const FROM_REC709_CINE = (() => {
  const [a, b, c, d, e, f, g, h, i] = TO_REC709.cine;
  const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
})();

/**
 * What an S-Log3 camera records from a real scene, as footage.test.ts makes
 * them: colours inside Rec.709, from two stops under to two over, as
 * S-Gamut3.Cine and S-Log3. Uniform codes are mostly colours no scene has.
 */
function cameraColours(): Triple[] {
  const rnd = random(SEED + 1);
  const m = FROM_REC709_CINE;
  return Array.from({ length: CAMERA }, (_, k): Triple => {
    const stops = 2 ** ((k % 9) / 2 - 2);
    const lin = [rnd(), rnd(), rnd()].map((v) => srgbDecode(v) * stops);
    return [0, 1, 2].map((c) => Math.min(1, Math.max(0, linearToSlog3(m[c * 3] * lin[0] + m[c * 3 + 1] * lin[1] + m[c * 3 + 2] * lin[2])))) as Triple;
  });
}

/**
 * The test colours, in chart order: the lattice (red fastest, i/16), the
 * random ones, the camera colours, then a neutral ramp from 0 to 1.
 */
function patches(): Triple[] {
  const out: Triple[] = [];
  const n = LATTICE - 1;
  for (let b = 0; b < LATTICE; b++) for (let g = 0; g < LATTICE; g++) for (let r = 0; r < LATTICE; r++) out.push([r / n, g / n, b / n]);
  const rnd = random(SEED);
  for (let i = 0; i < RANDOM; i++) out.push([rnd(), rnd(), rnd()]);
  out.push(...cameraColours());
  for (let i = 0; i < RAMP; i++) out.push([i / (RAMP - 1), i / (RAMP - 1), i / (RAMP - 1)]);
  if (out.length > COLS * ROWS) throw new Error(`${out.length} patches don’t fit ${COLS} × ${ROWS}`);
  return out;
}

/** "17³ lattice, 1,000 random, 1,500 camera colours, a 64-step grey ramp" */
const contents = `${LATTICE}³ lattice, ${RANDOM.toLocaleString('en-GB')} random, ${CAMERA.toLocaleString('en-GB')} camera colours, a ${RAMP}-step grey ramp`;

const code = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 65535);
/** A colour as the 16-bit chart holds it, so as the LUT reads it. */
const quantised = (c: Triple): Triple => [code(c[0]) / 65535, code(c[1]) / 65535, code(c[2]) / 65535];

/** The chart's pixels, each patch (and the grey) through `shade` first. */
function chartPixels(shade: (c: Triple) => Triple = (c) => c): Uint16Array {
  const colours = patches().map((c) => shade(quantised(c)).map(code));
  const grey = shade(quantised([GREY, GREY, GREY])).map(code);
  const px = new Uint16Array(WIDTH * HEIGHT * 3);
  for (let y = 0; y < HEIGHT; y++) {
    const row = Math.floor(y / PATCH);
    for (let x = 0; x < WIDTH; x++) {
      const k = row * COLS + Math.floor(x / PATCH);
      const c = row < ROWS && k < colours.length ? colours[k] : grey;
      px.set(c, (y * WIDTH + x) * 3);
    }
  }
  return px;
}

async function writeChart(file: string, shade?: (c: Triple) => Triple): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, writeTiff16(WIDTH, HEIGHT, chartPixels(shade)));
}

/** Each patch's centre 8×8 in a render, as 0–1. */
async function measure(file: string): Promise<Triple[]> {
  const { width, height, rgb } = await readTiff16(file);
  if (width !== WIDTH || height !== HEIGHT) fail(`${path.basename(file)} is ${width}×${height}; the chart is ${WIDTH}×${HEIGHT}.`);
  return patches().map((_, k) => {
    const x0 = (k % COLS) * PATCH + 4;
    const y0 = Math.floor(k / COLS) * PATCH + 4;
    const sum: Triple = [0, 0, 0];
    for (let y = y0; y < y0 + 8; y++) for (let x = x0; x < x0 + 8; x++) for (let c = 0; c < 3; c++) sum[c] += rgb[(y * WIDTH + x) * 3 + c];
    return sum.map((s) => s / 64 / 65535) as Triple;
  });
}

// ─── ΔE and the report ─────────────────────────────────────────────────────

const lab = (c: Triple) => linearToOklab(gamma24Decode(c[0]), gamma24Decode(c[1]), gamma24Decode(c[2]), new Float64Array(3));
function deltaE(x: Triple, y: Triple): number {
  const a = lab(x), b = lab(y);
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

interface Row {
  input: Triple;
  expected: Triple;
  got: Triple;
  dE: number;
}
interface Stats {
  n: number;
  mean: number;
  p95: number;
  max: number;
}

function stats(rows: Row[]): Stats {
  const sorted = rows.map((r) => r.dE).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { n, mean: NaN, p95: NaN, max: NaN };
  return { n, mean: sorted.reduce((s, x) => s + x, 0) / n, p95: sorted[Math.min(n - 1, Math.floor(0.95 * n))], max: sorted[n - 1] };
}

const three = (c: Triple) => c.map((v) => v.toFixed(4)).join(' ');
const line = (s: Stats) => `n ${s.n}  mean ${s.mean.toFixed(3)}  p95 ${s.p95.toFixed(3)}  max ${s.max.toFixed(3)}`;

function worst(rows: Row[], label = 'worst'): void {
  console.log(`  ${label} (input → expected → got):`);
  for (const r of [...rows].sort((a, b) => b.dE - a.dE).slice(0, 5)) {
    console.log(`    ${three(r.input)} → ${three(r.expected)} → ${three(r.got)}  ΔE ${r.dE.toFixed(3)}`);
  }
}

// ─── Commands ──────────────────────────────────────────────────────────────

async function chart(): Promise<void> {
  const dir = here(opt('out') ?? '.');
  const fake = opt('fake-cst');
  if (fake) {
    const video = args.includes('--video-levels');
    const file = path.join(dir, video ? 'lut-chart-cst-video.tif' : 'lut-chart-cst.tif');
    await writeChart(file, fakeCst(spaceOf(fake, true), video));
    console.log(`Wrote ${file}: the chart through a stand-in Color Space Transform, read at ${video ? 'video' : 'data'} levels`);
    return;
  }
  const file = path.join(dir, CHART);
  await writeChart(file);
  console.log(`Wrote ${file}: ${WIDTH}×${HEIGHT}, 16-bit, ${patches().length} patches (${contents}), the rest ${GREY} grey`);
}

async function lut(): Promise<void> {
  const space = spaceOf(positional[1]);
  const size = Number(opt('size') ?? DEFAULT_LUT_SIZE);
  if (!(LUT_SIZES as readonly number[]).includes(size)) fail(`Size: ${LUT_SIZES.join(' or ')} (got ${opt('size')})`);
  const strength = Number(opt('strength') ?? 0.75);
  if (!(strength >= 0 && strength <= 1)) fail(`Strength: 0 to 1 (got ${opt('strength')})`);
  const name = lutName('lut-check', space, size);
  const file = here(opt('out') ?? `${name}.cube`);
  await fs.writeFile(file, toCube(bakeLut(makeGrade(TEAL_ORANGE), strength, space, size), name));
  console.log(`Wrote ${file}: ${name}, strength ${strength}`);
}

/** A render of the chart through `lutFile` against the app's own reading of it. True when it passes. */
async function compare(lutFile: string, renderFile: string): Promise<boolean> {
  const table = fromCube(await fs.readFile(lutFile, 'utf8'));
  const got = await measure(renderFile);
  const rows = patches().map((c, k): Row => {
    const input = quantised(c);
    const expected = Array.from(lookup(table, input[0], input[1], input[2])) as Triple;
    return { input, expected, got: got[k], dE: deltaE(expected, got[k]) };
  });
  const s = stats(rows);
  // Resolve reads a 3D LUT trilinearly unless its project says Tetrahedral, as
  // the app, ffmpeg and this check do: score the render both ways, to say which.
  const tri = stats(patches().map((c, k): Row => {
    const input = quantised(c);
    const expected = trilinear(table, input);
    return { input, expected, got: got[k], dE: deltaE(expected, got[k]) };
  }));
  console.log(`${path.basename(lutFile)} (${table.size}) against ${path.basename(renderFile)}`);
  console.log(`  ΔE ${line(s)}`);
  console.log(`  read trilinearly  ΔE ${line(tri)}`);
  console.log(tri.p95 < s.p95
    ? '  Trilinear fits better: Resolve read the LUT trilinearly. Set Project Settings › Color Management › 3D Lookup Table Interpolation to Tetrahedral, and render again.'
    : '  Tetrahedral fits better: Resolve reads the LUT as the app does.');
  worst(rows);
  const pass = s.p95 < LUT_P95;
  console.log(pass ? `PASS  p95 ${s.p95.toFixed(3)} < ${LUT_P95}` : `FAIL  p95 ${s.p95.toFixed(3)}, not under ${LUT_P95}`);
  return pass;
}

/** A 3D table read trilinearly, as Resolve does by default. */
function trilinear(t: { size: number; data: Float32Array }, c: Triple): Triple {
  const n = t.size - 1;
  const f = c.map((v) => Math.min(n, Math.max(0, v * n)));
  const k = f.map((x) => Math.min(n - 1, Math.floor(x)));
  const w = f.map((x, j) => x - k[j]);
  const out: Triple = [0, 0, 0];
  for (let q = 0; q < 8; q++) {
    const d = [q & 1, (q >> 1) & 1, (q >> 2) & 1];
    const wt = d.reduce((m, dd, j) => m * (dd ? w[j] : 1 - w[j]), 1);
    const at = (((k[2] + d[2]) * t.size + k[1] + d[1]) * t.size + k[0] + d[0]) * 3;
    for (let ch = 0; ch < 3; ch++) out[ch] += wt * t.data[at + ch];
  }
  return out;
}

/** Characters ffmpeg's filter string would read as its own. */
const FILTER_SPECIAL = /[:'\\,;[\]=]/;

async function viaFfmpeg(lutFile: string): Promise<boolean> {
  if (!(await hasFfmpeg())) fail('ffmpeg not found (brew install ffmpeg, or set FFMPEG_PATH)');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lut-check-'));
  try {
    // The LUT under a plain name: its own has spaces and a ·, and the filter
    // string reads : , ' and \ as its own.
    const cube = path.join(dir, 'lut.cube');
    if (FILTER_SPECIAL.test(cube)) fail(`ffmpeg’s filter can’t name this temp path: ${cube}`);
    await fs.copyFile(lutFile, cube);
    const given = opt('chart');
    const chartFile = given ? here(given) : path.join(dir, CHART);
    if (!given) await writeChart(chartFile);
    const render = path.join(dir, 'render.tif');
    await ffmpeg([
      '-i', chartFile,
      '-vf', `format=rgb48le,lut3d=file=${cube}:interp=tetrahedral`,
      '-c:v', 'tiff', '-pix_fmt', 'rgb48le', '-frames:v', '1', '-update', '1', render,
    ]);
    return await compare(lutFile, render);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

// Resolve's Color Space Transform, S-Gamut3(.Cine)/S-Log3 to Rec.709/Gamma 2.4,
// tone mapping and gamut mapping None: Sony's curve, the matrix, then the 2.4
// power, clipped. Two ways it might read the chart's value v: as Sony's code
// / 1023 itself, as the LUT does ("data levels"), or as a legal-range signal,
// code / 1023 = (64 + 876 v) / 1023 ("video levels").
const atVideoLevels = (v: number) => (64 + 876 * v) / 1023;

function linear709(space: FootageSpace, x: Triple): Triple {
  const m = TO_REC709[space.gamut];
  const l = x.map(slog3ToLinear);
  return [0, 1, 2].map((c) => m[c * 3] * l[0] + m[c * 3 + 1] * l[1] + m[c * 3 + 2] * l[2]) as Triple;
}

/** A stand-in for Resolve's transform, for testing `cst`. */
function fakeCst(space: FootageSpace, video: boolean): (c: Triple) => Triple {
  return (c) => linear709(space, video ? (c.map(atVideoLevels) as Triple) : c).map(gamma24Encode) as Triple;
}

async function cst(space: FootageSpace, renderFile: string): Promise<boolean> {
  const got = await measure(renderFile);
  const shown = new Float64Array(3);
  const timeline = new Float64Array(3);
  // Only where ours is the plain transform: above KNEE ours rolls off where
  // None clips, by design.
  const rowsAt = (read: (v: number) => number): Row[] => {
    const rows: Row[] = [];
    patches().forEach((c, k) => {
      const input = quantised(c);
      const x = input.map(read) as Triple;
      if (linear709(space, x).some((v) => v < 0 || v > KNEE)) return;
      footageToSrgb(space, x[0], x[1], x[2], shown);
      const expected = Array.from(srgbToTimeline(shown[0], shown[1], shown[2], timeline)) as Triple;
      rows.push({ input, expected, got: got[k], dE: deltaE(expected, got[k]) });
    });
    return rows;
  };
  const data = rowsAt((v) => v);
  const video = rowsAt(atVideoLevels);
  const d = stats(data), v = stats(video);
  console.log(`Color Space Transform, ${space.gamut === 'cine' ? 'S-Gamut3.Cine' : 'S-Gamut3'} / S-Log3 → Rec.709 / Gamma 2.4, against ${path.basename(renderFile)}`);
  console.log(`  patches up to the knee (linear Rec.709 0–${KNEE})`);
  console.log(`  data levels   ΔE ${line(d)}`);
  console.log(`  video levels  ΔE ${line(v)}`);
  const dataFits = !(v.p95 < d.p95);
  console.log(dataFits
    ? '  Data levels fit better: the LUT reads S-Log3 the way Resolve does.'
    : '  Video levels fit better: the LUT should read S-Log3 at video levels, (64 + 876 v) / 1023.');
  worst(data, 'worst at data levels');
  const pass = d.p95 < CST_P95;
  console.log(pass ? `PASS  data-levels p95 ${d.p95.toFixed(3)} < ${CST_P95}` : `FAIL  data-levels p95 ${d.p95.toFixed(3)}, not under ${CST_P95}`);
  return pass;
}

function help(): void {
  console.log(`npm run lut:check -- <command>

  chart [--out <dir>]
      Writes <dir>/${CHART}: ${WIDTH}×${HEIGHT}, 16-bit, ${PATCH} px patches.
      ${contents}, the rest ${GREY} grey.
  lut <slog3-cine|slog3-sgamut3|rec709> [--size 33|65] [--strength 0.75] [--out file.cube]
      Writes a Recolour LUT to test, from a teal and orange palette. Size ${DEFAULT_LUT_SIZE} unless given.
  compare <lut.cube> <render.tif>
      The chart through the LUT, as rendered, against the app's own reading of the
      LUT. PASS when p95 ΔE < ${LUT_P95}.
  ffmpeg <lut.cube> [--chart file]
      The chart through the LUT with ffmpeg (no Resolve needed), then compare.
  cst <slog3-cine|slog3-sgamut3> <render.tif>
      The chart through Resolve's Color Space Transform against the app's plain
      conversion, up to the knee, read at data levels and at video levels. PASS
      when the data-levels p95 ΔE < ${CST_P95}.

ΔE is OKLab × 100 on linear Rec.709. Paths are read from the folder npm runs in.

The renders, in DaVinci Resolve:
  1. A new project. Project Settings › Master Settings: timeline resolution ${WIDTH}×${HEIGHT}.
  2. Project Settings › Color Management: color science DaVinci YRGB, timeline color space Rec.709 Gamma 2.4.
  3. Project Settings › Color Management › 3D lookup table interpolation: Tetrahedral.
  4. For a LUT: Project Settings › Color Management › Open LUT Folder, copy the .cube in, Update Lists.
  5. Put ${CHART} on a timeline. Clip Attributes › Data Levels: Full.
  6. On the Color page, one node with either the LUT, or a Color Space Transform: input
     S-Gamut3.Cine (or S-Gamut3) / S-Log3, output Rec.709 / Gamma 2.4, tone mapping None,
     gamut mapping None, Forward and Inverse OOTF off.
  7. Deliver › Custom: TIFF, RGB 16-bit, ${WIDTH}×${HEIGHT}; Advanced Settings › Data Levels: Full. Render one frame.
  8. The LUT:  npm run lut:check -- compare <the .cube> <the export>
     The transform:  npm run lut:check -- cst slog3-cine <the export>`);
}

async function main(): Promise<void> {
  const [command, a, b] = positional;
  switch (command) {
    case 'chart':
      return chart();
    case 'lut':
      return lut();
    case 'compare':
      if (!a || !b) fail('compare <lut.cube> <render.tif>');
      process.exitCode = (await compare(here(a), here(b))) ? 0 : 1;
      return;
    case 'ffmpeg':
      if (!a) fail('ffmpeg <lut.cube> [--chart file]');
      process.exitCode = (await viaFfmpeg(here(a))) ? 0 : 1;
      return;
    case 'cst':
      if (!b) fail('cst <slog3-cine|slog3-sgamut3> <render.tif>');
      process.exitCode = (await cst(spaceOf(a, true), here(b))) ? 0 : 1;
      return;
    case undefined:
    case 'help':
      return help();
    default:
      help();
      fail(`\nNo command ${command}`);
  }
}

main().catch((err) => {
  console.error(err instanceof Stop ? err.message : err);
  process.exit(1);
});
