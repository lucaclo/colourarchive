import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  gradeSrgb, hexToOklch, linearToOklab, makeGrade, oklabToLinear, parseSwatches, roles, srgbDecode, srgbEncode,
  type Grade, type PaletteSwatch,
} from './grade';

// Teal and orange with a grey, a small red and a cream: the kind of bar a
// board picture gives.
const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];
const ALL_GREY: PaletteSwatch[] = [
  { L: 0.2, C: 0.005, H: 10, share: 0.5 },
  { L: 0.8, C: 0.012, H: 200, share: 0.5 },
];

const lab = (r: number, g: number, b: number) => linearToOklab(srgbDecode(r), srgbDecode(g), srgbDecode(b), new Float64Array(3));
const dE = (x: Float64Array, y: Float64Array) => 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
/** An in-gamut encoded sRGB colour from OKLCH, or null. */
const fromLch = (L: number, C: number, H: number): number[] | null => {
  const lin = oklabToLinear(L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180), new Float64Array(3));
  return [...lin].every((v) => v >= 0 && v <= 1) ? [...lin].map(srgbEncode) : null;
};
const hueOf = (x: Float64Array) => ((Math.atan2(x[2], x[1]) * 180) / Math.PI + 360) % 360;
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('recolour: roles', () => {
  it('makes the two largest colourful swatches Dominant, the rest Accent, greys neutral', () => {
    assert.deepEqual(roles(TEAL_ORANGE).map((s) => s.role), ['dominant', 'dominant', 'neutral', 'accent', 'accent']);
  });
  it('counts a swatch under chroma 0.02 as neutral, whatever its share', () => {
    const r = roles([{ L: 0.5, C: 0.019, H: 30, share: 0.9 }, { L: 0.5, C: 0.1, H: 200, share: 0.1 }]);
    assert.deepEqual(r.map((s) => s.role), ['neutral', 'dominant']);
  });
});

describe('recolour: the grade', () => {
  const g = makeGrade(TEAL_ORANGE);
  const out = new Float64Array(3);

  it('changes nothing at strength 0', () => {
    for (let i = 0; i < 500; i++) {
      const c = [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256].map((v) => v / 255);
      gradeSrgb(g, c[0], c[1], c[2], 0, out);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(out[k] - c[k]) < 1e-9, `${c} → ${[...out]}`);
    }
  });

  it('keeps black, white and the order of a grey ramp', () => {
    let last = -1;
    for (let i = 0; i <= 255; i++) {
      const v = i / 255;
      gradeSrgb(g, v, v, v, 1, out);
      const L = lab(out[0], out[1], out[2])[0];
      assert.ok(L >= last - 1e-4, `grey ${i} went darker than grey ${i - 1}`);
      last = L;
    }
    gradeSrgb(g, 0, 0, 0, 1, out);
    assert.ok(lab(out[0], out[1], out[2])[0] < 0.005, 'black');
    gradeSrgb(g, 1, 1, 1, 1, out);
    assert.ok(lab(out[0], out[1], out[2])[0] > 0.995, 'white');
  });

  it('changes lightness as Huedini does, within bounds, and keeps it when asked', () => {
    const kept = makeGrade(TEAL_ORANGE, { lightPull: 0, lightKeep: 0 });
    let n = 0;
    for (let H = 0; H < 360; H += 3) {
      for (const [L, C] of [[0.35, 0.06], [0.55, 0.1], [0.75, 0.12]]) {
        const c = fromLch(L, C, H);
        if (!c) continue;
        n++;
        gradeSrgb(g, c[0], c[1], c[2], 1, out);
        assert.ok(Math.abs(lab(out[0], out[1], out[2])[0] - L) < 0.12, `L ${L} C ${C} H ${H}`);
        gradeSrgb(kept, c[0], c[1], c[2], 1, out);
        assert.ok(Math.abs(lab(out[0], out[1], out[2])[0] - L) * 100 < 1, `kept: L ${L} C ${C} H ${H}`);
      }
    }
    assert.ok(n > 250);
  });

  const ring = (fn: (c: number[]) => void) => {
    for (let i = 0; i < 2000; i++) fn([(i * 37) % 256, (i * 91) % 256, (i * 53) % 256].map((v) => v / 255));
  };
  const graded = (gr: Grade, L: number, C: number, H: number) => {
    const c = fromLch(L, C, H)!;
    gradeSrgb(gr, c[0], c[1], c[2], 1, out);
    return lab(out[0], out[1], out[2]);
  };
  const chroma = (x: Float64Array) => Math.hypot(x[1], x[2]);

  it('gives black and white for an all-grey palette', () => {
    const grey = makeGrade(ALL_GREY);
    ring((c) => {
      gradeSrgb(grey, c[0], c[1], c[2], 1, out);
      assert.ok(chroma(lab(out[0], out[1], out[2])) < 0.002, `${c}`);
    });
  });

  it('keeps black and white clean', () => {
    for (const v of [0, 1]) {
      gradeSrgb(g, v, v, v, 1, out);
      assert.ok(chroma(lab(out[0], out[1], out[2])) < 0.002, `${v}`);
    }
  });

  it('pulls a hue near a swatch toward it, near its chroma', () => {
    const o = graded(g, 0.6, 0.09, 180);
    assert.ok(hueGap(hueOf(o), 200) < 15, `hue ${hueOf(o)}`);
    assert.ok(Math.abs(chroma(o) - 0.09) < 0.02);
  });

  it('moves a colour the palette lacks part of the way to the palette', () => {
    const o = graded(g, 0.75, 0.12, 140); // green, where the palette has none
    assert.ok(hueGap(hueOf(o), 140) > 12, `green stays at ${hueOf(o)}`);
    assert.ok(chroma(o) < 0.1, `green keeps chroma ${chroma(o)}`);
  });

  const WARM: PaletteSwatch[] = [
    { L: 0.5, C: 0.12, H: 55, share: 0.5 },
    { L: 0.35, C: 0.07, H: 50, share: 0.3 },
    { L: 0.75, C: 0.1, H: 70, share: 0.2 },
  ];
  it('turns a blue sky to a warm palette’s colour, not to grey', () => {
    const o = graded(makeGrade(WARM), 0.55, 0.09, 240);
    assert.ok(hueGap(hueOf(o), 55) < 25, `sky at hue ${hueOf(o)}`);
    assert.ok(chroma(o) > 0.04, `sky muted to ${chroma(o)}`);
  });

  // An amber board: three ambers, a dark brown and a black (Huedini's Amber preset is like it).
  const AMBER: PaletteSwatch[] = ['#5d3215', '#271c0f', '#9d551d', '#0a0a0a', '#773702', '#ee982f'].map((h) => ({ ...hexToOklch(h), share: 1 / 6 }));
  it('lets a black give the palette’s cast to a sky far lighter than it', () => {
    const o = graded(makeGrade(AMBER), 0.5, 0.088, 236);
    assert.ok(hueGap(hueOf(o), 55) < 25, `sky at hue ${hueOf(o)}`);
    assert.ok(chroma(o) > 0.03, `sky muted to ${chroma(o)}`);
    // Near its own lightness a black still greys: a dark blue shadow goes neutral.
    const shadow = graded(makeGrade(AMBER), 0.16, 0.03, 250);
    assert.ok(chroma(shadow) < 0.02, `shadow kept ${chroma(shadow)}`);
  });

  it('darkens a blue turned indigo', () => {
    const INDIGO: PaletteSwatch[] = ['#050724', '#131457', '#6051a7', '#292692', '#9d91df', '#995223'].map((h) => ({ ...hexToOklch(h), share: 1 / 6 }));
    const o = graded(makeGrade(INDIGO), 0.55, 0.09, 240);
    assert.ok(chroma(o) > 0.1, `chroma ${chroma(o)}`);
    assert.ok(o[0] < 0.55 - 0.02, `L ${o[0]}`);
  });

  // The dark teal-and-red board that left a lime ring round a sunset's sun.
  const TEAL_RED: PaletteSwatch[] = [
    { L: 0.141, C: 0.011, H: 47, share: 0.516 }, { L: 0.497, C: 0.034, H: 175, share: 0.154 }, { L: 0.309, C: 0.025, H: 196, share: 0.115 },
    { L: 0.283, C: 0.051, H: 37, share: 0.1 }, { L: 0.747, C: 0.025, H: 162, share: 0.07 }, { L: 0.444, C: 0.142, H: 29, share: 0.045 },
  ];
  it('keeps a yellow sun’s glow yellow under a teal palette, not lime', () => {
    const tr = makeGrade(TEAL_RED);
    for (const [L, C, H] of [[0.96, 0.05, 105], [0.93, 0.1, 100], [0.88, 0.13, 92], [0.84, 0.13, 85]]) {
      const o = graded(tr, L, C, H);
      // Yellow runs to about hue 110 in OKLCH; past 115 it reads as lime.
      assert.ok(hueGap(hueOf(o), H) < 10 && hueOf(o) < 112, `L ${L} h ${H} turned to ${hueOf(o)}`);
    }
  });

  it('tints a grey with the palette’s colour', () => {
    const o = graded(makeGrade(WARM), 0.6, 0, 0);
    assert.ok(chroma(o) > 0.03, `${chroma(o)}`);
    assert.ok(hueGap(hueOf(o), 55) < 15, `hue ${hueOf(o)}`);
  });

  // A palette that is nearly all teal, on a photo that is half orange.
  const PAL: PaletteSwatch[] = [{ L: 0.55, C: 0.08, H: 195, share: 0.98 }, { L: 0.6, C: 0.14, H: 50, share: 0.02 }];
  const photo = new Float32Array(2000 * 3);
  for (let i = 0; i < 2000; i++) {
    const c = i % 2 ? fromLch(0.6 + 0.1 * Math.sin(i), 0.12, 55)! : fromLch(0.45 + 0.1 * Math.cos(i), 0.02, 230)!;
    photo.set(c, i * 3);
  }
  it('lets a small swatch take only its share of the photo', () => {
    const bare = chroma(graded(makeGrade(PAL), 0.6, 0.12, 55));
    const own = chroma(graded(makeGrade(PAL, {}, photo), 0.6, 0.12, 55));
    assert.ok(own < bare - 0.015, `orange keeps ${own}, ${bare} without the photo`);
  });

  it('carries a photo’s grade in its bias, so the server makes the same one', () => {
    const own = makeGrade(PAL, {}, photo);
    assert.deepEqual([...makeGrade(PAL, {}, photo).bias], [...own.bias], 'the same photo, the same grade');
    const sent = makeGrade(PAL);
    sent.bias.set(own.bias);
    const a = new Float64Array(3);
    ring((c) => {
      gradeSrgb(own, c[0], c[1], c[2], 1, a);
      gradeSrgb(sent, c[0], c[1], c[2], 1, out);
      for (let k = 0; k < 3; k++) assert.equal(out[k], a[k]);
    });
  });

  it('moves a light colour less, so a sun keeps its own', () => {
    const one = makeGrade([{ L: 0.6, C: 0.1, H: 200, share: 1 }]);
    const moved = (L: number) => {
      const c = fromLch(L, 0.04, 90)!;
      const a = lab(c[0], c[1], c[2]);
      gradeSrgb(one, c[0], c[1], c[2], 1, out);
      const o = lab(out[0], out[1], out[2]);
      return Math.hypot(o[1] - a[1], o[2] - a[2]);
    };
    assert.ok(moved(0.95) < 0.7 * moved(0.6), `${moved(0.95)} vs ${moved(0.6)}`);
  });

  it('raises chroma at most 2.4 times, plus a little for greys', () => {
    const vivid = makeGrade([{ L: 0.6, C: 0.25, H: 30, share: 1 }]);
    const p = vivid.params;
    ring((c) => {
      const a = lab(c[0], c[1], c[2]);
      gradeSrgb(vivid, c[0], c[1], c[2], 1, out);
      const cap = p.gainSlope * chroma(a) + p.gainFloor * Math.sqrt(Math.max(0, 4 * a[0] * (1 - a[0])));
      const C = chroma(lab(out[0], out[1], out[2]));
      assert.ok(C <= cap + 0.002, `${c}: ${C} over ${cap}`);
    });
    // A grey would go most of the way to the swatch (C 0.145); the cap holds it at 0.088.
    const grey = graded(vivid, 0.6, 0, 0);
    assert.ok(Math.abs(chroma(grey) - p.gainFloor * Math.sqrt(4 * 0.6 * 0.4)) < 0.003, `${chroma(grey)}`);
  });

  it('blends with no change in OKLab at half strength', () => {
    const c = fromLch(0.6, 0.12, 140)!;
    const full = new Float64Array(3);
    gradeSrgb(g, c[0], c[1], c[2], 1, full);
    gradeSrgb(g, c[0], c[1], c[2], 0.5, out);
    const a = lab(c[0], c[1], c[2]), f = lab(full[0], full[1], full[2]), h = lab(out[0], out[1], out[2]);
    const mid = new Float64Array([(a[0] + f[0]) / 2, (a[1] + f[1]) / 2, (a[2] + f[2]) / 2]);
    assert.ok(dE(h, mid) < 0.5);
  });

  it('stays inside sRGB', () => {
    for (let i = 0; i < 2000; i++) {
      const c = [(i * 37) % 256, (i * 91) % 256, (i * 53) % 256].map((v) => v / 255);
      gradeSrgb(g, c[0], c[1], c[2], 1, out);
      for (const v of out) assert.ok(v >= 0 && v <= 1 && Number.isFinite(v));
    }
  });
});

describe('recolour: the bar’s swatches', () => {
  it('reads the Archive’s data-swatches and leaves out what isn’t a swatch', () => {
    const s = parseSwatches('#1f6f8b:0.4,#e0a060:0.3,nope:1,#123456:0,#808080:0.3');
    assert.equal(s.length, 3);
    assert.ok(Math.abs(s[2].C) < 0.001, 'grey');
    assert.equal(s[0].share, 0.4);
  });
  it('turns hex into OKLCH', () => {
    const w = hexToOklch('#ffffff');
    assert.ok(Math.abs(w.L - 1) < 1e-3 && w.C < 1e-3);
    const r = hexToOklch('#ff0000');
    assert.ok(Math.abs(r.L - 0.628) < 0.002 && Math.abs(r.C - 0.2577) < 0.002 && Math.abs(r.H - 29.23) < 0.2);
  });
});
