import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  gradeSrgb, hexToOklch, LIGHT_POINTS, lightAt, linearToOklab, makeGrade, oklabToLinear, parseSwatches, roles, srgbDecode, srgbEncode,
  type Grade, type PaletteSwatch,
} from './grade';
import { bakeTable, lookup } from './table';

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
    const kept = makeGrade(TEAL_ORANGE, { lightPull: 0, lightKeep: 0, zoneTone: 0 });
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
    // (An orange sits in skin's hues: the share-out alone, without the skin keeper.)
    const bare = chroma(graded(makeGrade(PAL, { skinKeep: 0 }), 0.6, 0.12, 55));
    const own = chroma(graded(makeGrade(PAL, { skinKeep: 0 }, photo), 0.6, 0.12, 55));
    assert.ok(own < bare - 0.015, `orange keeps ${own}, ${bare} without the photo`);
  });

  it('carries a photo’s grade in its bias, light map and group centres, so the server makes the same one', () => {
    const own = makeGrade(PAL, {}, photo);
    assert.deepEqual([...makeGrade(PAL, {}, photo).bias], [...own.bias], 'the same photo, the same grade');
    assert.deepEqual([...makeGrade(PAL, {}, photo).light], [...own.light]);
    const sent = makeGrade(PAL);
    sent.bias.set(own.bias);
    sent.light.set(own.light);
    sent.centres = Float64Array.from(own.centres);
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

describe('recolour: light and shade', () => {
  const out = new Float64Array(3);
  const hueOfOut = () => hueOf(lab(out[0], out[1], out[2]));
  /** A photo of these OKLCH colours, each with a little spread of light, as encoded sRGB. */
  const photoOf = (parts: [number, number, number, number][]) => {
    const px: number[] = [];
    let s = 5;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (const [L, C, H, n] of parts) for (let i = 0; i < n; i++) { const c = fromLch(Math.min(0.98, Math.max(0.02, L + (rnd() - 0.5) * 0.06)), C, H); if (c) px.push(...c); }
    return Float32Array.from(px);
  };
  // Dark blue and light orange: shade should take the blue, light the orange.
  const SPLIT: PaletteSwatch[] = [{ L: 0.3, C: 0.08, H: 255, share: 0.5 }, { L: 0.8, C: 0.1, H: 60, share: 0.5 }];
  const greys = photoOf([[0.25, 0, 0, 300], [0.45, 0, 0, 300], [0.65, 0, 0, 300], [0.85, 0, 0, 300]]);

  it('gives the shade the palette’s dark colours and the light its light ones', () => {
    const g = makeGrade(SPLIT, {}, greys);
    const shade = fromLch(0.28, 0.005, 90)!;
    gradeSrgb(g, shade[0], shade[1], shade[2], 1, out);
    assert.ok(hueGap(hueOfOut(), 255) < 30, `shade went to ${hueOfOut()}`);
    const light = fromLch(0.82, 0.005, 90)!;
    gradeSrgb(g, light[0], light[1], light[2], 1, out);
    assert.ok(hueGap(hueOfOut(), 60) < 30, `light went to ${hueOfOut()}`);
    // Shade and light end further apart than the share-out alone puts them.
    const apart = (gr: Grade) => {
      gradeSrgb(gr, shade[0], shade[1], shade[2], 1, out);
      const s = lab(out[0], out[1], out[2]);
      gradeSrgb(gr, light[0], light[1], light[2], 1, out);
      const l = lab(out[0], out[1], out[2]);
      return Math.hypot(s[1] - l[1], s[2] - l[2]);
    };
    const flat = apart(makeGrade(SPLIT, { zoneMix: 0, zoneTone: 0 }, greys));
    assert.ok(apart(g) > 1.3 * flat, `${apart(g)} vs ${flat} without the light layer`);
  });

  it('keeps a hazy grey-blue sea out of the brown that sits at its light too', () => {
    // A blue-and-brown board's bar, on a hazy bay: sea, islands, pale sky.
    const pal: PaletteSwatch[] = [
      { L: 0.22, C: 0.03, H: 35, share: 0.27 }, { L: 0.66, C: 0.06, H: 255, share: 0.21 }, { L: 0.51, C: 0.06, H: 262, share: 0.16 },
      { L: 0.56, C: 0.04, H: 71, share: 0.14 }, { L: 0.78, C: 0.02, H: 234, share: 0.14 }, { L: 0.4, C: 0.02, H: 53, share: 0.08 },
    ];
    const bay = photoOf([[0.6, 0.03, 190, 600], [0.3, 0.03, 150, 150], [0.85, 0.02, 100, 250]]);
    const brown = () => { const x = lab(out[0], out[1], out[2]); return x[1] * Math.cos(Math.PI / 3) + x[2] * Math.sin(Math.PI / 3); };
    const g = makeGrade(pal, {}, bay);
    // By light alone and unclipped (the first prototype), the darker water went brown.
    const byLight = makeGrade(pal, { zoneColour: 0, zoneSlope: 100, zoneFloor: 0 }, bay);
    for (const L of [0.5, 0.55]) {
      const sea = fromLch(L, 0.03, 190)!;
      gradeSrgb(byLight, sea[0], sea[1], sea[2], 1, out);
      assert.ok(brown() > 0.012, `by light alone, L ${L}: ${brown()}`);
      gradeSrgb(g, sea[0], sea[1], sea[2], 1, out);
      assert.ok(brown() < 0.008, `sea at L ${L} turned brown: ${brown()}`);
    }
    for (const L of [0.6, 0.65, 0.7]) {
      const sea = fromLch(L, 0.03, 190)!;
      gradeSrgb(g, sea[0], sea[1], sea[2], 1, out);
      assert.ok(hueGap(hueOfOut(), 255) < 30 && brown() < 0, `sea at L ${L} went to ${hueOfOut()}`);
    }
  });

  it('holds the light map within its slope, so a palette with a gap in its light draws no band', () => {
    // Nearly all near-black with one light swatch, on a snowy photo.
    const pal: PaletteSwatch[] = [{ L: 0.11, C: 0.01, H: 89, share: 0.58 }, { L: 0.3, C: 0.02, H: 137, share: 0.3 }, { L: 0.77, C: 0.12, H: 57, share: 0.12 }];
    const snow = photoOf([[0.9, 0.02, 230, 700], [0.6, 0.03, 230, 300], [0.3, 0.02, 150, 100]]);
    const g = makeGrade(pal, {}, snow);
    const lim = g.params.zoneSlope;
    assert.equal(g.light.length, LIGHT_POINTS);
    assert.deepEqual([g.light[0], g.light[LIGHT_POINTS - 1]], [0, 1]);
    for (let k = 1; k < LIGHT_POINTS; k++) {
      const slope = (g.light[k] - g.light[k - 1]) * (LIGHT_POINTS - 1);
      assert.ok(slope <= lim + 1e-6 && slope >= 1 / lim - 1e-6, `slope ${slope} at ${k}`);
    }
    // And the 33-point table holds the grade between its points.
    const t = bakeTable(g, 1);
    const a = new Float64Array(3);
    let worst = 0;
    for (let i = 0; i < 3000; i++) {
      const c = [(i * 37 % 256) / 255, (i * 91 % 256) / 255, (i * 53 % 256) / 255];
      gradeSrgb(g, c[0], c[1], c[2], 1, a);
      lookup(t, c[0], c[1], c[2], out);
      worst = Math.max(worst, dE(lab(a[0], a[1], a[2]), lab(out[0], out[1], out[2])));
    }
    assert.ok(worst < 2.5, `worst ${worst}`);
  });

  it('keeps a grey ramp’s lightness in order', () => {
    for (const [pal, photo] of [[SPLIT, greys], [TEAL_ORANGE, undefined]] as const) {
      const g = makeGrade(pal, {}, photo);
      let last = -1;
      for (let v = 0; v <= 255; v++) {
        gradeSrgb(g, v / 255, v / 255, v / 255, 1, out);
        const L = lab(out[0], out[1], out[2])[0];
        assert.ok(L >= last - 1e-4, `step ${v}: ${L} after ${last}`);
        last = L;
      }
    }
  });

  it('lights a colour of its own, when asked, without turning it', () => {
    // A red near skin's hues: the light alone, without the skin and separation keepers.
    const g = makeGrade(SPLIT, { zoneRelight: 0.5, skinKeep: 0, sepKeep: 0 }, greys);
    const off = makeGrade(SPLIT, { zoneRelight: 0, skinKeep: 0, sepKeep: 0 }, greys);
    const warmth = (gr: Grade, L: number) => {
      const c = fromLch(L, 0.15, 30)!;
      gradeSrgb(gr, c[0], c[1], c[2], 1, out);
      const x = lab(out[0], out[1], out[2]);
      assert.ok(hueGap(hueOf(x), 30) < 25, `a red at L ${L} turned to ${hueOf(x)}`);
      return x[2];
    };
    // Off, a red in the light and in the shade come out alike; lit, the light one is warmer.
    assert.ok(warmth(g, 0.75) - warmth(g, 0.4) > warmth(off, 0.75) - warmth(off, 0.4) + 0.005);
  });

  it('relights within its limits: a turn of at most litTurn, the way the light turns it, chroma kept', () => {
    const at = (prm: Record<string, number>, c: number[]) => {
      gradeSrgb(makeGrade(SPLIT, { zoneRelight: 0, skinKeep: 0, sepKeep: 0, ...prm }, greys), c[0], c[1], c[2], 1, out);
      return lab(out[0], out[1], out[2]);
    };
    const turn = (x: Float64Array, y: Float64Array) => ((hueOf(x) - hueOf(y) + 540) % 360) - 180;
    // A red the light would turn 38°: held to 25, or to 5 when asked, and turned the same way.
    const red = fromLch(0.5, 0.08, 20)!;
    const off = at({}, red);
    const free = turn(at({ zoneRelight: 1, litTurn: 180 }, red), off);
    const held = turn(at({ zoneRelight: 1 }, red), off);
    assert.ok(Math.abs(free) > 30, `the light turns it ${free}°`);
    assert.ok(Math.abs(held) <= 25.5 && Math.sign(held) === Math.sign(free), `held to ${held}°`);
    assert.ok(Math.abs(turn(at({ zoneRelight: 1, litTurn: 5 }, red), off)) <= 5.5);
    // litGain 0 keeps chroma; given room, the light changes it.
    const green = fromLch(0.5, 0.08, 150)!;
    const C = (x: Float64Array) => Math.hypot(x[1], x[2]);
    assert.ok(Math.abs(C(at({ zoneRelight: 1 }, green)) - C(at({}, green))) < 0.001);
    assert.ok(Math.abs(C(at({ zoneRelight: 1, litGain: 0.5 }, green)) - C(at({}, green))) > 0.01);
    // Above litTo a colourful highlight (a sun's glow) isn't relit at all.
    const glow = fromLch(0.93, 0.06, 80)!;
    assert.ok(dE(at({ zoneRelight: 1 }, glow), at({}, glow)) < 0.01);
  });

  it('relights as shipped, with the skin and separation keepers on', () => {
    // A green the light turns: with the defaults it still turns the light's way, held to litTurn.
    const green = fromLch(0.5, 0.08, 150)!;
    const at = (prm: Record<string, number>) => {
      gradeSrgb(makeGrade(SPLIT, prm, greys), green[0], green[1], green[2], 1, out);
      return lab(out[0], out[1], out[2]);
    };
    const turn = (x: Float64Array, y: Float64Array) => ((hueOf(x) - hueOf(y) + 540) % 360) - 180;
    const shipped = turn(at({}), at({ zoneRelight: 0 }));
    const alone = turn(at({ skinKeep: 0, sepKeep: 0 }), at({ zoneRelight: 0, skinKeep: 0, sepKeep: 0 }));
    assert.ok(Math.abs(alone) > 3, `the light alone turns it ${alone}°`);
    assert.ok(Math.sign(shipped) === Math.sign(alone) && Math.abs(shipped) >= 0.5 * Math.abs(alone) && Math.abs(shipped) <= 25.5, `shipped ${shipped}°, alone ${alone}°`);
  });

  it('relights smoothly where the light is opposite a colour (no side swap at half a turn)', () => {
    // A blue under SPLIT's orange light: turned through grey, the side of the turn used to swap
    // between neighbouring levels (3.4 ΔE in a twentieth of a level).
    const g = makeGrade(SPLIT, { zoneRelight: 0.8 }, greys);
    let prev: Float64Array | null = null;
    let worst = 0;
    for (let v = 185; v <= 205; v += 0.05) {
      gradeSrgb(g, 72 / 255, 156 / 255, v / 255, 1, out);
      const x = lab(out[0], out[1], out[2]);
      if (prev) worst = Math.max(worst, dE(x, prev));
      prev = x;
    }
    assert.ok(worst < 0.2, `a step of ${worst} ΔE`);
  });

  it('keeps a colourful highlight’s light and most of its colour, where a pale one moves', () => {
    // Tone: under a dark palette a grey at L 0.9 darkens toward the map; a yellow glow there keeps more of its light.
    const DARK: PaletteSwatch[] = [{ L: 0.2, C: 0.05, H: 30, share: 0.5 }, { L: 0.45, C: 0.06, H: 200, share: 0.5 }];
    const toneMove = (c: number[]) => {
      gradeSrgb(makeGrade(DARK, {}, greys), c[0], c[1], c[2], 1, out);
      const on = lab(out[0], out[1], out[2]);
      gradeSrgb(makeGrade(DARK, { zoneTone: 0 }, greys), c[0], c[1], c[2], 1, out);
      return on[0] - lab(out[0], out[1], out[2])[0];
    };
    const grey = toneMove(fromLch(0.9, 0, 0)!), glow = toneMove(fromLch(0.9, 0.1, 90)!);
    assert.ok(grey < -0.012 && Math.abs(glow) < 0.6 * Math.abs(grey), `grey ${grey}, glow ${glow}`);
    // zoneKeep: high up, a pale colour of its own takes about half the palette's colour at its light.
    const pale = fromLch(0.88, 0.035, 200)!;
    const move = (prm: Record<string, number>) => {
      // (The light layer alone: separation would hand back part of any move.)
      gradeSrgb(makeGrade(SPLIT, { zoneMix: 0, sepKeep: 0 }, greys), pale[0], pale[1], pale[2], 1, out);
      const base = lab(out[0], out[1], out[2]);
      gradeSrgb(makeGrade(SPLIT, { sepKeep: 0, ...prm }, greys), pale[0], pale[1], pale[2], 1, out);
      const x = lab(out[0], out[1], out[2]);
      return Math.hypot(x[1] - base[1], x[2] - base[2]);
    };
    assert.ok(move({}) < 0.7 * move({ zoneKeep: 0 }), `${move({})} vs ${move({ zoneKeep: 0 })}`);
  });

  it('counts the light as even without a photo, and leaves black and white where they are', () => {
    const g = makeGrade(SPLIT);
    for (let k = 1; k < LIGHT_POINTS; k++) assert.ok(g.light[k] >= g.light[k - 1]);
    assert.ok(Math.abs(lightAt(g, 0)) < 1e-9 && Math.abs(lightAt(g, 1) - 1) < 1e-9);
    // As a photo of every light evenly; unlike a dark one.
    const even = makeGrade(SPLIT, {}, photoOf(Array.from({ length: 49 }, (_, i) => [0.02 + 0.02 * i, 0, 0, 40] as [number, number, number, number])));
    const dark = makeGrade(SPLIT, {}, photoOf([[0.2, 0, 0, 1000]]));
    let near = 0, far = 0;
    for (let k = 0; k < LIGHT_POINTS; k++) { near = Math.max(near, Math.abs(g.light[k] - even.light[k])); far = Math.max(far, Math.abs(g.light[k] - dark.light[k])); }
    assert.ok(near < 0.04 && far > 0.1, `even ${near}, dark ${far}`);
    for (const v of [0, 1]) {
      gradeSrgb(g, v, v, v, 1, out);
      assert.ok(out.every((x) => Math.abs(x - v) < 0.004), `${v} → ${[...out]}`);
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

describe('recolour: skin (#231 1.1)', () => {
  const out = new Float64Array(3);
  // Teal and green, as the two boards that turned most skin teal in the audit.
  const TEAL: PaletteSwatch[] = [
    { L: 0.45, C: 0.08, H: 195, share: 0.4 },
    { L: 0.65, C: 0.1, H: 160, share: 0.3 },
    { L: 0.25, C: 0.04, H: 210, share: 0.2 },
    { L: 0.85, C: 0.04, H: 180, share: 0.1 },
  ];
  const WARM: PaletteSwatch[] = [{ L: 0.6, C: 0.18, H: 50, share: 0.6 }, { L: 0.35, C: 0.1, H: 40, share: 0.4 }];
  /** Skin from light to deep: OKLCh L 0.45–0.8, C 0.06–0.11, h 40–60. */
  const skin: number[][] = [];
  for (let L = 0.45; L <= 0.81; L += 0.07) for (const C of [0.06, 0.085, 0.11]) for (const H of [40, 50, 60]) {
    const c = fromLch(L, C, H);
    if (c) skin.push(c);
  }
  const photo = Float32Array.from(skin.flat());
  const graded = (g: Grade, c: number[]) => {
    gradeSrgb(g, c[0], c[1], c[2], 1, out);
    return lab(out[0], out[1], out[2]);
  };
  const C = (x: Float64Array) => Math.hypot(x[1], x[2]);

  it('keeps skin within 8° of its own hue and 70% of its chroma under a teal board', () => {
    const g = makeGrade(TEAL, {}, photo);
    const off = makeGrade(TEAL, { skinKeep: 0 }, photo);
    let turned = 0;
    for (const c of skin) {
      const x = lab(c[0], c[1], c[2]);
      const y = graded(g, c);
      assert.ok(hueGap(hueOf(y), hueOf(x)) <= 8.5, `${hueOf(x).toFixed(0)}° went to ${hueOf(y).toFixed(0)}°`);
      assert.ok(C(y) >= 0.69 * C(x), `chroma ${C(x).toFixed(3)} fell to ${C(y).toFixed(3)}`);
      if (hueGap(hueOf(graded(off, c)), hueOf(x)) > 30) turned++;
    }
    assert.ok(turned > skin.length / 2, `without the keeper only ${turned} of ${skin.length} turn`);
  });

  it('lets skin take the board’s light', () => {
    const g = makeGrade(TEAL, {}, photo);
    const off = makeGrade(TEAL, { skinKeep: 0 }, photo);
    for (const c of skin) assert.ok(Math.abs(graded(g, c)[0] - graded(off, c)[0]) < 0.003, `${c}`);
  });

  it('gains at most 1.3 × its own chroma + 0.02 under a warm board', () => {
    const c = fromLch(0.6, 0.05, 50)!;
    const g = makeGrade(WARM, {}, photo);
    assert.ok(C(graded(g, c)) <= 1.3 * 0.05 + 0.02 + 0.002, `rose to ${C(graded(g, c))}`);
    assert.ok(C(graded(makeGrade(WARM, { skinKeep: 0 }, photo), c)) > 0.09, 'without the keeper it rises further');
  });

  it('recolours an orange stronger than skin', () => {
    // #ff4d00: OKLCh 0.67, 0.224, 37°, past skin's chroma: a jacket in the photo beside the skin.
    const c = [1, 0x4d / 255, 0];
    const x = lab(c[0], c[1], c[2]);
    const withJacket = Float32Array.from([...skin.flat(), ...Array.from({ length: skin.length }, () => c).flat()]);
    const y = graded(makeGrade(TEAL, {}, withJacket), c);
    assert.ok(hueGap(hueOf(y), hueOf(x)) > 30, `held at ${hueOf(y).toFixed(0)}°`);
  });

  it('draws no step at the edges of skin’s hues and chroma', () => {
    const g = makeGrade(TEAL, {}, photo);
    let worst = 0;
    let at = '';
    // Each sweep moves a twelfth of an 8-bit level or less a step; 2.5 ΔE a level is 0.21 a step.
    const sweep = (from: number[], to: number[], n: number) => {
      let prev: Float64Array | null = null;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const c = fromLch(from[0] + t * (to[0] - from[0]), from[1] + t * (to[1] - from[1]), from[2] + t * (to[2] - from[2]));
        if (!c) { prev = null; continue; }
        const y = graded(g, c);
        if (prev && dE(y, prev) > worst) { worst = dE(y, prev); at = `${from}→${to} at ${t.toFixed(3)}`; }
        prev = y;
      }
    };
    sweep([0.6, 0.08, 0], [0.6, 0.08, 130], 520);
    sweep([0.6, 0.004, 50], [0.6, 0.24, 50], 960);
    sweep([0.12, 0.06, 50], [0.98, 0.06, 50], 1720);
    assert.ok(worst < 0.21, `a step of ${worst.toFixed(3)} (${at})`);
  });
});

describe('recolour: separation (#231 1.2)', () => {
  const out = new Float64Array(3);
  const enc = (L: number, C: number, H: number) => {
    const lin = oklabToLinear(L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180), new Float64Array(3));
    return [...lin].map((v) => srgbEncode(Math.min(1, Math.max(0, v))));
  };
  const graded = (g: Grade, c: number[]) => {
    gradeSrgb(g, c[0], c[1], c[2], 1, out);
    return lab(out[0], out[1], out[2]);
  };
  const gapAb = (x: Float64Array, y: Float64Array) => Math.hypot(x[1] - y[1], x[2] - y[2]);
  // Dark blue and light orange; a photo of greys and two near-greys at one light, a green and a purple.
  const SPLIT: PaletteSwatch[] = [{ L: 0.3, C: 0.08, H: 255, share: 0.5 }, { L: 0.8, C: 0.1, H: 60, share: 0.5 }];
  const green = enc(0.55, 0.035, 140);
  const purple = enc(0.55, 0.035, 320);
  const photo = Float32Array.from([
    ...[0.25, 0.45, 0.65, 0.85].flatMap((L) => Array.from({ length: 100 }, () => enc(L, 0, 0)).flat()),
    ...Array.from({ length: 150 }, () => green).flat(),
    ...Array.from({ length: 150 }, () => purple).flat(),
  ]);

  it('keeps apart two colours the light would merge', () => {
    const before = gapAb(lab(green[0], green[1], green[2]), lab(purple[0], purple[1], purple[2]));
    const kept = makeGrade(SPLIT, {}, photo);
    const off = makeGrade(SPLIT, { sepKeep: 0 }, photo);
    assert.ok(gapAb(graded(off, green), graded(off, purple)) < 0.5 * before, 'without it, the light merges them');
    const after = gapAb(graded(kept, green), graded(kept, purple));
    assert.ok(after > 0.75 * before, `${after.toFixed(3)} of ${before.toFixed(3)} kept`);
  });

  it('changes nothing without a photo', () => {
    const a = makeGrade(SPLIT);
    const b = makeGrade(SPLIT, { sepKeep: 0 });
    assert.equal(a.centres.length, 0);
    for (const c of [green, purple, enc(0.4, 0.1, 30), enc(0.7, 0.05, 250)]) assert.deepEqual([...graded(a, c)], [...graded(b, c)]);
  });

  it('gives black and white for an all-grey palette, with a photo too', () => {
    const g = makeGrade(ALL_GREY, {}, photo);
    for (const c of [green, purple, enc(0.5, 0.12, 30), enc(0.6, 0.1, 250)]) {
      const y = graded(g, c);
      assert.ok(Math.hypot(y[1], y[2]) < 0.002, `${c}`);
    }
  });

  it('keeps a one-hue board’s hue: a sepia board stays sepia', () => {
    const SEPIA: PaletteSwatch[] = [
      { L: 0.25, C: 0.04, H: 60, share: 0.25 }, { L: 0.45, C: 0.06, H: 65, share: 0.3 },
      { L: 0.65, C: 0.07, H: 70, share: 0.25 }, { L: 0.85, C: 0.05, H: 75, share: 0.2 },
    ];
    const px: number[][] = [];
    let s = 3;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 2000; i++) px.push(enc(0.3 + 0.5 * rnd(), 0.03 + 0.12 * rnd(), 360 * rnd()));
    const g = makeGrade(SEPIA, {}, Float32Array.from(px.flat()));
    assert.ok(g.hueRoom < 0.01, `room ${g.hueRoom}`);
    let far = 0;
    let n = 0;
    for (const c of px.slice(0, 600)) {
      const y = graded(g, c);
      if (Math.hypot(y[1], y[2]) < 0.02) continue;
      n++;
      if (hueGap(hueOf(y), 67) > 60) far++;
    }
    assert.ok(far <= 0.01 * n, `${far} of ${n} more than 60° off the board`);
    // A board round the circle has room for the photo's hues.
    assert.ok(makeGrade(SPLIT).hueRoom > 0.9);
  });

  it('changes slowly where its groups meet, so the table holds it', () => {
    const px: number[] = [];
    let s = 7;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 1500; i++) px.push(...enc(0.2 + 0.7 * rnd(), 0.15 * rnd(), 360 * rnd()));
    const g = makeGrade(TEAL_ORANGE, {}, Float32Array.from(px));
    const t = bakeTable(g, 1);
    let worst = 0;
    const o = new Float64Array(3);
    for (let i = 0; i < 20000; i++) {
      const c = [rnd(), rnd(), rnd()];
      lookup(t, c[0], c[1], c[2], o);
      worst = Math.max(worst, dE(graded(g, c), lab(o[0], o[1], o[2])));
    }
    // With groups as sharp as the share-out (sepTemper 1) this reads 2.5; without separation 5.1.
    assert.ok(worst < 2, `the table strays ${worst.toFixed(2)}`);
  });
});

describe('recolour: a sharper share-out for quiet colours (#231)', () => {
  // The setting the Compare round tries against today's (quietSoftness = softness).
  const QUIET = { quietSoftness: 0.04 };
  const out = new Float64Array(3);
  const enc = (L: number, C: number, H: number) => {
    const lin = oklabToLinear(L, C * Math.cos((H * Math.PI) / 180), C * Math.sin((H * Math.PI) / 180), new Float64Array(3));
    return [...lin].map((v) => srgbEncode(Math.min(1, Math.max(0, v))));
  };
  const graded = (g: Grade, c: number[]) => {
    gradeSrgb(g, c[0], c[1], c[2], 1, out);
    return lab(out[0], out[1], out[2]);
  };
  const gapAb = (x: Float64Array, y: Float64Array) => Math.hypot(x[1] - y[1], x[2] - y[2]);
  const randomPhoto = () => {
    const px: number[] = [];
    let s = 7;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let i = 0; i < 1500; i++) px.push(...enc(0.2 + 0.7 * rnd(), 0.15 * rnd(), 360 * rnd()));
    return Float32Array.from(px);
  };

  it('lets the parts of a quiet photo take their own swatches, not one blend', () => {
    // A blue-grey sky over a brown-grey ground, both quiet, under teal and orange.
    const sky = enc(0.62, 0.03, 240);
    const ground = enc(0.5, 0.03, 70);
    const photo = Float32Array.from([
      ...Array.from({ length: 300 }, () => sky).flat(),
      ...Array.from({ length: 300 }, () => ground).flat(),
      ...[0.2, 0.4, 0.8].flatMap((L) => Array.from({ length: 50 }, () => enc(L, 0.005, 100)).flat()),
    ]);
    const before = gapAb(lab(sky[0], sky[1], sky[2]), lab(ground[0], ground[1], ground[2]));
    const soft = makeGrade(TEAL_ORANGE, {}, photo);
    const sharp = makeGrade(TEAL_ORANGE, QUIET, photo);
    assert.ok(gapAb(graded(soft, sky), graded(soft, ground)) < before, 'today one blend draws them together');
    const apart = gapAb(graded(sharp, sky), graded(sharp, ground));
    assert.ok(apart > 1.3 * before, `${(apart / before).toFixed(2)} of their gap`);
    const s = graded(sharp, sky);
    assert.ok(hueGap(hueOf(s), 200) < 25 && Math.hypot(s[1], s[2]) > 0.06, `the sky takes the teal: h ${hueOf(s).toFixed(0)}`);
  });

  it('draws no step between quiet 8-bit neighbours', () => {
    const g = makeGrade(TEAL_ORANGE, QUIET, randomPhoto());
    const o1 = new Float64Array(3);
    const o2 = new Float64Array(3);
    let worst = 0;
    for (let r = 40; r < 230; r += 1) {
      for (let dg = -10; dg <= 10; dg += 2) {
        for (let db = -10; db <= 10; db += 2) {
          for (let ch = 0; ch < 3; ch++) {
            const c = [r, r + dg, r + db];
            const d = [...c];
            d[ch]++;
            gradeSrgb(g, c[0] / 255, c[1] / 255, c[2] / 255, 1, o1);
            gradeSrgb(g, d[0] / 255, d[1] / 255, d[2] / 255, 1, o2);
            worst = Math.max(worst, dE(lab(o1[0], o1[1], o1[2]), lab(o2[0], o2[1], o2[2])));
          }
        }
      }
    }
    // 0.97 here; at quietSoftness 0.01 it reads 8.1.
    assert.ok(worst < 2, `worst step ${worst.toFixed(2)}`);
  });

  it('stays smooth enough for the table to hold it', () => {
    const g = makeGrade(TEAL_ORANGE, QUIET, randomPhoto());
    const t = bakeTable(g, 1);
    let s = 9;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const o = new Float64Array(3);
    let worst = 0;
    for (let i = 0; i < 20000; i++) {
      const c = [rnd(), rnd(), rnd()];
      lookup(t, c[0], c[1], c[2], o);
      worst = Math.max(worst, dE(graded(g, c), lab(o[0], o[1], o[2])));
    }
    // 1.19 here; at quietSoftness 0.01 it reads 4.5.
    assert.ok(worst < 2, `the table strays ${worst.toFixed(2)}`);
  });
});

describe('recolour: the Light switch (ownLight)', () => {
  const photo = () => {
    let s = 3;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    return Float32Array.from({ length: 4096 * 3 }, () => rnd());
  };
  it('keeps the photo’s own lightness and still changes its colours', () => {
    const own = makeGrade(TEAL_ORANGE, { ownLight: 1 }, photo());
    const board = makeGrade(TEAL_ORANGE, {}, photo());
    const o = new Float64Array(3);
    let worstL = 0;
    let moved = 0;
    let boardMovesL = 0;
    const cols = [[0.85, 0.55, 0.3], [0.2, 0.35, 0.6], [0.5, 0.5, 0.5], [0.15, 0.12, 0.1], [0.9, 0.9, 0.85], [0.3, 0.6, 0.25]];
    for (const c of cols) {
      const before = lab(c[0], c[1], c[2]);
      gradeSrgb(own, c[0], c[1], c[2], 1, o);
      const after = lab(o[0], o[1], o[2]);
      worstL = Math.max(worstL, 100 * Math.abs(after[0] - before[0]));
      moved = Math.max(moved, 100 * Math.hypot(after[1] - before[1], after[2] - before[2]));
      gradeSrgb(board, c[0], c[1], c[2], 1, o);
      boardMovesL = Math.max(boardMovesL, 100 * Math.abs(lab(o[0], o[1], o[2])[0] - before[0]));
    }
    // Only the gamut fit may move lightness, and it keeps lightness: well under one level.
    assert.ok(worstL < 0.5, `lightness moved ${worstL.toFixed(2)}`);
    assert.ok(moved > 3, `colours changed ${moved.toFixed(2)}`);
    assert.ok(boardMovesL > 2, `with the switch on the board's light moves it (${boardMovesL.toFixed(2)})`);
  });
  it('shares out as the board’s light does: the same bias, so the sheet’s numbers stay good', () => {
    const own = makeGrade(TEAL_ORANGE, { ownLight: 1 }, photo());
    const board = makeGrade(TEAL_ORANGE, {}, photo());
    assert.deepEqual([...own.bias], [...board.bias]);
    assert.deepEqual([...own.light], [...board.light]);
  });
  it('stays smooth enough for the table to hold it', () => {
    const g = makeGrade(TEAL_ORANGE, { ownLight: 1 }, photo());
    const t = bakeTable(g, 1);
    let s = 11;
    const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
    const o = new Float64Array(3);
    const og = new Float64Array(3);
    let worst = 0;
    for (let i = 0; i < 20000; i++) {
      const c = [rnd(), rnd(), rnd()];
      lookup(t, c[0], c[1], c[2], o);
      gradeSrgb(g, c[0], c[1], c[2], 1, og);
      worst = Math.max(worst, dE(lab(og[0], og[1], og[2]), lab(o[0], o[1], o[2])));
    }
    assert.ok(worst < 2.5, `the table strays ${worst.toFixed(2)}`);
  });
});
