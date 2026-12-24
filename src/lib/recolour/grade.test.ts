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
    const bare = chroma(graded(makeGrade(PAL), 0.6, 0.12, 55));
    const own = chroma(graded(makeGrade(PAL, {}, photo), 0.6, 0.12, 55));
    assert.ok(own < bare - 0.015, `orange keeps ${own}, ${bare} without the photo`);
  });

  it('carries a photo’s grade in its bias and light map, so the server makes the same one', () => {
    const own = makeGrade(PAL, {}, photo);
    assert.deepEqual([...makeGrade(PAL, {}, photo).bias], [...own.bias], 'the same photo, the same grade');
    assert.deepEqual([...makeGrade(PAL, {}, photo).light], [...own.light]);
    const sent = makeGrade(PAL);
    sent.bias.set(own.bias);
    sent.light.set(own.light);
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
    const g = makeGrade(SPLIT, { zoneRelight: 0.5 }, greys);
    const off = makeGrade(SPLIT, {}, greys);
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
      gradeSrgb(makeGrade(SPLIT, prm, greys), c[0], c[1], c[2], 1, out);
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
      gradeSrgb(makeGrade(SPLIT, { zoneMix: 0 }, greys), pale[0], pale[1], pale[2], 1, out);
      const base = lab(out[0], out[1], out[2]);
      gradeSrgb(makeGrade(SPLIT, prm, greys), pale[0], pale[1], pale[2], 1, out);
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
