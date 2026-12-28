import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gradeSrgb, linearToOklab, makeGrade, parseSwatches, srgbDecode, type Grade, type PaletteSwatch } from './grade';
import { blendRegions, lightColours, makeRegionGrades, MIN_REGION, regionParams, SKY_PARAMS, SKY_SOFT, skyColours, swatchText } from './region-grade';
import { tableParts } from './table';

// A sunset board: deep shadow, orange sky, a pale cream.
const SUNSET: PaletteSwatch[] = [
  { L: 0.22, C: 0.02, H: 40, share: 0.5 },
  { L: 0.65, C: 0.16, H: 50, share: 0.3 },
  { L: 0.88, C: 0.05, H: 80, share: 0.2 },
];

const lab = (c: number[]) => linearToOklab(srgbDecode(c[0]), srgbDecode(c[1]), srgbDecode(c[2]), new Float64Array(3));
const hue = (x: ArrayLike<number>) => ((Math.atan2(x[2], x[1]) * 180) / Math.PI + 360) % 360;
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** A photo: the top `skyRows` of 64 rows a blue sky (lighter toward the horizon), the rest a tan wall and a skin patch. */
function photo(skyRows: number) {
  const w = 64;
  const h = 64;
  const sample = new Float32Array(w * h * 3);
  const sky = new Float32Array(w * h);
  const people = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let c: number[];
      if (y < skyRows) {
        const t = y / Math.max(1, skyRows);
        c = [0.25 + 0.4 * t, 0.45 + 0.35 * t, 0.85 + 0.1 * t];
        sky[i] = 1;
      } else if (x > 40 && y > 44) {
        c = [0.85, 0.62, 0.5];
        people[i] = 1;
      } else {
        c = [0.72, 0.6, 0.45];
      }
      sample.set(c, i * 3);
    }
  }
  return { sample, sky, people };
}

describe('recolour regions: the board’s sky colours', () => {
  it('clusters the picture’s sky pixels, shares summing to 1', () => {
    const { sample, sky } = photo(32);
    const sw = skyColours(sample, sky, 3);
    assert.ok(sw.length >= 1 && sw.length <= 3);
    assert.ok(Math.abs(sw.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
    // All blue: OKLCh hue round 250.
    for (const s of sw) assert.ok(hueGap(s.H, 255) < 25, `hue ${s.H.toFixed(0)}`);
  });
  it('finds none when the sky covers too little of the picture', () => {
    const { sample, sky } = photo(1);
    assert.equal(skyColours(sample, sky).length, 0);
  });
  it('weights a board without a sky toward its light colours', () => {
    const lc = lightColours(SUNSET);
    const shadow = lc.find((s) => s.L < 0.3)?.share ?? 0;
    assert.ok(shadow < 0.2, `shadow keeps ${shadow.toFixed(2)}`);
    assert.ok(Math.abs(lc.reduce((a, s) => a + s.share, 0) - 1) < 1e-9);
  });
});

describe('recolour regions: three grades', () => {
  it('leaves a photo with too little sky to the rest’s grade', () => {
    const { sample, sky, people } = photo(1);
    const r = makeRegionGrades(SUNSET, {}, sample, sky, people);
    assert.ok(r.skyShare < MIN_REGION);
    assert.equal(r.sky, null);
  });
  it('keeps skin only in the people grade', () => {
    const { sample, sky, people } = photo(24);
    const r = makeRegionGrades(SUNSET, {}, sample, sky, people);
    assert.equal(r.rest.params.skinKeep, 0);
    assert.equal(r.people.params.skinKeep, 1);
  });
  it('turns a blue sky to the board’s own sky colour, past grey', () => {
    const { sample, sky, people } = photo(24);
    const board = [{ L: 0.7, C: 0.14, H: 55, share: 1 }];
    const r = makeRegionGrades(SUNSET, {}, sample, sky, people, board);
    assert.ok(r.sky);
    const o = new Float64Array(3);
    gradeSrgb(r.sky, 0.4, 0.6, 0.9, 1, o);
    const out = lab([...o]);
    const C = Math.hypot(out[1], out[2]);
    assert.ok(C > 0.04, `chroma ${C.toFixed(3)}: not drained to grey`);
    assert.ok(hueGap(hue(out), 55) < 35, `hue ${hue(out).toFixed(0)}: the board's orange`);
  });
  it('keeps most of a sky’s own colour under a board that shows no sky', () => {
    const { sample, sky, people } = photo(24);
    const green: PaletteSwatch[] = [
      { L: 0.35, C: 0.08, H: 140, share: 0.6 },
      { L: 0.8, C: 0.09, H: 120, share: 0.4 },
    ];
    const r = makeRegionGrades(green, {}, sample, sky, people, []);
    assert.ok(r.sky);
    const o = new Float64Array(3);
    gradeSrgb(r.sky, 0.4, 0.6, 0.9, 1, o);
    const out = lab([...o]);
    assert.ok(hueGap(hue(out), hue(lab([0.4, 0.6, 0.9]))) < 60, `hue ${hue(out).toFixed(0)} stays near the sky's own`);
  });
});

/** The same grade to the bit: its numbers and its table's parts. */
function sameGrade(a: Grade, b: Grade, what: string) {
  for (const k of ['bias', 'light', 'centres', 'sw'] as const) assert.deepEqual(Array.from(a[k]), Array.from(b[k]), `${what}: ${k}`);
  assert.deepEqual(a.params, b.params, `${what}: params`);
  assert.ok(Buffer.from(tableParts(a, 9).buffer).equals(Buffer.from(tableParts(b, 9).buffer)), `${what}: parts`);
}

describe('recolour regions: the params each grade is made with', () => {
  it('turns the skin keeper off for the rest and on for the people, the request’s own params kept', () => {
    assert.deepEqual(regionParams('rest', { ownLight: 1 }, false), { ownLight: 1, skinKeep: 0 });
    assert.deepEqual(regionParams('rest', { skinKeep: 0.5 }, true), { skinKeep: 0 });
    assert.deepEqual(regionParams('people', { ownLight: 1 }, false), { ownLight: 1, skinKeep: 1 });
    assert.deepEqual(regionParams('people', { skinKeep: 0.5 }, false), { skinKeep: 0.5 });
  });
  it('commits the sky to the board’s own sky, or leans softly toward its light colours', () => {
    assert.deepEqual(regionParams('sky', { ownLight: 1 }, false), { ownLight: 1, ...SKY_PARAMS });
    assert.deepEqual(regionParams('sky', { ownLight: 1 }, true), { ownLight: 1, ...SKY_SOFT });
  });
  it('makes the very grades it made before them', () => {
    const { sample, sky, people } = photo(24);
    const board = [{ L: 0.7, C: 0.14, H: 55, share: 1 }];
    for (const [boardSky, own] of [[[], SKY_SOFT], [board, SKY_PARAMS]] as const) {
      const r = makeRegionGrades(SUNSET, { ownLight: 1 }, sample, sky, people, [...boardSky]);
      const outside = sample.filter((_, i) => sky[Math.floor(i / 3)] < 0.5);
      const inside = sample.filter((_, i) => sky[Math.floor(i / 3)] >= 0.5);
      sameGrade(r.rest, makeGrade(SUNSET, { ownLight: 1, skinKeep: 0 }, outside), 'rest');
      sameGrade(r.people, makeGrade(SUNSET, { ownLight: 1, skinKeep: 1 }, outside), 'people');
      assert.ok(r.sky);
      sameGrade(r.sky, makeGrade(r.skySwatches, { ownLight: 1, ...own }, inside), 'sky');
      assert.equal(r.soft, !boardSky.length);
    }
  });
});

describe('recolour regions: the sky’s swatches as the Image request carries them', () => {
  it('are the text the bar writes, read back the same', () => {
    const { sample, sky, people } = photo(24);
    const board = skyColours(photo(32).sample, photo(32).sky);
    for (const boardSky of [board, []]) {
      const r = makeRegionGrades(SUNSET, {}, sample, sky, people, boardSky);
      const text = swatchText(r.skySwatches);
      assert.match(text, /^#[0-9a-f]{6}:[\d.e-]+(,#[0-9a-f]{6}:[\d.e-]+)*$/);
      assert.deepEqual(parseSwatches(text), r.skySwatches, 'read back exactly');
      assert.ok(r.sky);
      // So the Mac's sky, made from the text, is the preview's.
      sameGrade(makeGrade(parseSwatches(text), regionParams('sky', {}, r.soft), sample.filter((_, i) => sky[Math.floor(i / 3)] >= 0.5)), r.sky, 'sky from the text');
    }
  });
});

describe('recolour regions: the blend', () => {
  const rest = [0.2, 0.4, 0.6], people = [0.9, 0.1, 0.5], sky = [0.3, 0.7, 1];
  const near = (a: ArrayLike<number>, b: number[], what: string) => b.forEach((v, c) => assert.ok(Math.abs(a[c] - v) < 1e-12, `${what}: ${Array.from(a)} for ${b}`));
  it('is the rest with no matte, people where the people matte is full, sky where the sky matte is', () => {
    near(blendRegions(rest, people, sky, 0, 0), rest, 'none');
    near(blendRegions(rest, people, sky, 0, 1), people, 'people');
    near(blendRegions(rest, people, sky, 1, 0), sky, 'sky');
    near(blendRegions(rest, people, sky, 1, 1), sky, 'sky over people');
  });
  it('lays people over the rest, then the sky over that', () => {
    const p = 0.25, s = 0.6;
    const under = rest.map((v, c) => v * (1 - p) + people[c] * p);
    near(blendRegions(rest, people, sky, s, p), under.map((v, c) => v * (1 - s) + sky[c] * s), 'both');
  });
  it('with no sky grade, leaves the sky matte out', () => {
    near(blendRegions(rest, people, null, 0.8, 0.5), rest.map((v, c) => (v + people[c]) / 2), 'no sky');
  });
});
