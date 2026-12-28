import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  bakeLut, DEFAULT_SPACE, footageToSrgb, frameToSrgb8, gamma24Encode, KNEE, linearToSlog3, lutName, rollOff,
  slog3ToLinear, spaceFromSony, srgbToTimeline, TO_REC709, type FootageSpace,
} from './footage';
import { gradeSrgb, linearToOklab, makeGrade, srgbDecode, type PaletteSwatch } from './grade';
import { fromCube, lookup, toCube } from './table';

const CINE: FootageSpace = { footage: 'slog3', gamut: 'cine' };
const SG3: FootageSpace = { footage: 'slog3', gamut: 'sgamut3' };
const REC709: FootageSpace = { footage: 'rec709', gamut: 'cine' };

const TEAL_ORANGE: PaletteSwatch[] = [
  { L: 0.55, C: 0.09, H: 200, share: 0.35 },
  { L: 0.7, C: 0.13, H: 55, share: 0.25 },
  { L: 0.3, C: 0.01, H: 0, share: 0.25 },
  { L: 0.5, C: 0.18, H: 25, share: 0.05 },
  { L: 0.9, C: 0.03, H: 85, share: 0.1 },
];

/** Gamma 2.4 Rec.709 (timeline) to OKLab, for ΔE between two LUT outputs. */
const lab709 = (c: ArrayLike<number>) =>
  linearToOklab(Math.max(0, c[0]) ** 2.4, Math.max(0, c[1]) ** 2.4, Math.max(0, c[2]) ** 2.4, new Float64Array(3));
const dE = (x: ArrayLike<number>, y: ArrayLike<number>) => {
  const a = lab709(x), b = lab709(y);
  return 100 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
};
function colours(n: number, seed = 11): number[][] {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return Array.from({ length: n }, () => [rnd(), rnd(), rnd()]);
}
const pct = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(q * xs.length))];

describe('recolour footage: S-Log3', () => {
  // Sony's published 10-bit code values: 0% black 95, 18% grey 420, 90% white 598.
  for (const [light, code] of [[0, 95], [0.18, 420], [0.9, 598]] as const) {
    it(`puts ${light * 100}% reflection at code ${code}`, () => {
      assert.ok(Math.abs(linearToSlog3(light) * 1023 - code) <= 1, `${linearToSlog3(light) * 1023}`);
      assert.ok(Math.abs(slog3ToLinear(code / 1023) - light) < 0.005, `${slog3ToLinear(code / 1023)}`);
    });
  }

  it('decodes what it encodes, across the curve and its toe', () => {
    for (const v of [-0.005, 0, 0.005, 0.01125, 0.05, 0.18, 1, 5, 30]) {
      assert.ok(Math.abs(slog3ToLinear(linearToSlog3(v)) - v) < 1e-9 * Math.max(1, v), String(v));
    }
  });

  it('is continuous where the toe meets the log', () => {
    const at = 171.2102946929 / 1023;
    assert.ok(Math.abs(slog3ToLinear(at - 1e-9) - slog3ToLinear(at + 1e-9)) < 1e-6);
  });
});

describe('recolour footage: gamuts', () => {
  for (const [name, m] of Object.entries(TO_REC709)) {
    it(`${name} maps white to white`, () => {
      for (let r = 0; r < 3; r++) assert.ok(Math.abs(m[r * 3] + m[r * 3 + 1] + m[r * 3 + 2] - 1) < 1e-9);
    });
  }

  it('matches Sony’s published S-Gamut3.Cine to Rec.709 matrix', () => {
    const sony = [
      1.6269474097, -0.5401385389, -0.0868088709,
      -0.1785155271, 1.4179409275, -0.2394254004,
      -0.044436115, -0.1959199662, 1.2403560812,
    ];
    TO_REC709.cine.forEach((v, i) => assert.ok(Math.abs(v - sony[i]) < 1e-8, `${i}: ${v}`));
  });
});

describe('recolour footage: the shoulder', () => {
  it('leaves light up to the knee alone and never reaches white', () => {
    assert.equal(rollOff(0.5), 0.5);
    assert.equal(rollOff(KNEE), KNEE);
    assert.ok(Math.abs(rollOff(1) - 0.9) < 1e-12);
    assert.ok(rollOff(slog3ToLinear(1)) < 1 && rollOff(slog3ToLinear(1)) > 0.99);
  });

  it('rises all the way, with no step at the knee', () => {
    let last = -1;
    for (let v = 0; v <= 40; v += 0.01) {
      const y = rollOff(v);
      assert.ok(y > last);
      last = y;
    }
    const slope = (rollOff(KNEE + 1e-6) - rollOff(KNEE)) / 1e-6;
    assert.ok(Math.abs(slope - 1) < 1e-4);
  });
});

describe('recolour footage: the LUT', () => {
  it('Rec.709 at strength 0 changes nothing', () => {
    const t = bakeLut(makeGrade(TEAL_ORANGE), 0, REC709, 33);
    const n = 32;
    let i = 0;
    for (let b = 0; b <= n; b++) for (let g = 0; g <= n; g++) for (let r = 0; r <= n; r++) {
      assert.ok(Math.abs(t.data[i++] - r / n) < 1e-5);
      assert.ok(Math.abs(t.data[i++] - g / n) < 1e-5);
      assert.ok(Math.abs(t.data[i++] - b / n) < 1e-5);
    }
  });

  // Resolve's Color Space Transform, S-Gamut3(.Cine)/S-Log3 to Rec.709/Gamma 2.4,
  // tone mapping None: Sony's curve, the matrix, clip, the 2.4 power.
  const cst = (space: FootageSpace, r: number, g: number, b: number) => {
    const m = TO_REC709[space.gamut];
    const l = [slog3ToLinear(r), slog3ToLinear(g), slog3ToLinear(b)];
    return [0, 1, 2].map((c) => m[c * 3] * l[0] + m[c * 3 + 1] * l[1] + m[c * 3 + 2] * l[2]);
  };
  for (const space of [CINE, SG3]) {
    it(`S-Log3 (${space.gamut}) at strength 0 is the plain transform below the knee`, () => {
      const t = bakeLut(null, 0, space, 33);
      const n = 32;
      let checked = 0;
      for (let b = 0; b <= n; b++) for (let g = 0; g <= n; g++) for (let r = 0; r <= n; r++) {
        const lin = cst(space, r / n, g / n, b / n);
        if (lin.some((v) => v < 0 || v > KNEE)) continue;
        const i = ((b * 33 + g) * 33 + r) * 3;
        for (let c = 0; c < 3; c++) assert.ok(Math.abs(t.data[i + c] - gamma24Encode(lin[c])) < 1e-5);
        checked++;
      }
      assert.ok(checked > 500, `${checked}`);
      // The same with a grade at strength 0.
      const g0 = bakeLut(makeGrade(TEAL_ORANGE), 0, space, 33);
      for (let i = 0; i < t.data.length; i++) assert.equal(g0.data[i], t.data[i]);
    });
  }

  it('holds the conversion and the grade between its points (S-Log3, 33 and 65)', () => {
    const grade = makeGrade(TEAL_ORANGE);
    const exact = (r: number, g: number, b: number) => {
      const s = footageToSrgb(CINE, r, g, b, new Float64Array(3));
      const o = gradeSrgb(grade, s[0], s[1], s[2], 0.75, new Float64Array(3));
      return srgbToTimeline(o[0], o[1], o[2], new Float64Array(3));
    };
    // What a camera records: colours inside Rec.709, from two stops under to
    // two over, as S-Gamut3.Cine and S-Log3 (uniform random codes are mostly
    // colours no scene has). Here 33 points p95 1.1, 65 points 0.44; on Luca’s two clips 1.2 and 0.3.
    const back = (() => {
      const [a, b, c, d, e, f, g, h, i] = TO_REC709.cine;
      const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C;
      return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
    })();
    const pts = colours(1500).map(([r, g, b], k) => {
      const lin = [r, g, b].map((v) => srgbDecode(v) * 2 ** ((k % 9) / 2 - 2));
      return [0, 1, 2].map((c) => linearToSlog3(back[c * 3] * lin[0] + back[c * 3 + 1] * lin[1] + back[c * 3 + 2] * lin[2]));
    });
    for (const [size, p95] of [[33, 1.5], [65, 0.6]] as const) {
      const t = bakeLut(grade, 0.75, CINE, size);
      const errs = pts.map(([r, g, b]) => dE(lookup(t, r, g, b), exact(r, g, b)));
      assert.ok(pct(errs, 0.95) < p95, `${size}: p95 ${pct(errs, 0.95).toFixed(3)}`);
    }
  });

  it('writes a .cube that parses back to the same table, its TITLE and size first', () => {
    const t = bakeLut(makeGrade(TEAL_ORANGE), 1, DEFAULT_SPACE, 65);
    const text = toCube(t, lutName('DSC06160.jpg', DEFAULT_SPACE, 65));
    assert.match(text, /^TITLE "DSC06160 recoloured · S-Log3 Cine · 65"\nLUT_3D_SIZE 65\n/);
    const back = fromCube(text);
    assert.equal(back.size, 65);
    for (let i = 0; i < t.data.length; i++) assert.ok(Math.abs(back.data[i] - t.data[i]) < 1e-6);
  });
});

describe('recolour footage: a frame', () => {
  for (const space of [CINE, REC709]) {
    it(`shows each pixel as the LUT reads it (${space.footage})`, () => {
      const px = colours(4000, 3).flat().map((v) => Math.round(v * 65535));
      const frame = frameToSrgb8(space, Uint16Array.from(px));
      const one = new Float64Array(3);
      for (let i = 0; i < px.length; i += 3) {
        footageToSrgb(space, px[i] / 65535, px[i + 1] / 65535, px[i + 2] / 65535, one);
        for (let c = 0; c < 3; c++) assert.ok(Math.abs(frame[i + c] - Math.round(Math.min(1, one[c]) * 255)) <= 1);
      }
    });
  }

  it('shows grey card grey at about Rec.709’s 18%', () => {
    const grey = Math.round(linearToSlog3(0.18) * 65535);
    const [r, g, b] = frameToSrgb8(CINE, Uint16Array.from([grey, grey, grey]));
    assert.ok(Math.abs(r - g) <= 1 && Math.abs(g - b) <= 1);
    assert.ok(Math.abs(srgbDecode(r / 255) - 0.18) < 0.005);
  });
});

describe('recolour footage: names', () => {
  it('names the file by the photo, the footage and the size', () => {
    assert.equal(lutName('C0009.MP4', CINE, 33), 'C0009 recoloured · S-Log3 Cine · 33');
    assert.equal(lutName('Kyoto', SG3, 65), 'Kyoto recoloured · S-Log3 S-Gamut3 · 65');
    assert.equal(lutName('a/b:c.jpg', REC709, 33), 'b c recoloured · Rec709 · 33');
    assert.equal(lutName('', REC709, 33), 'Photo recoloured · Rec709 · 33');
    // As Save names it: no content hash, no width, the extension only if it is one.
    assert.equal(lutName('DSC06160.b4490759aa4afe19.jpg', CINE, 65), 'DSC06160 recoloured · S-Log3 Cine · 65');
    assert.equal(lutName('008f7d3eff93aa1f-1280.avif', CINE, 65), 'Photo recoloured · S-Log3 Cine · 65');
    assert.equal(lutName('Rome 2024.12', CINE, 65), 'Rome 2024.12 recoloured · S-Log3 Cine · 65');
    // Nothing that would break the TITLE's line.
    assert.equal(lutName('two\nlines\t.mov', CINE, 33), 'twolines recoloured · S-Log3 Cine · 33');
  });

  it('reads S-Log3 and its gamut from Sony’s words', () => {
    assert.deepEqual(spaceFromSony('s-log3-cine', 's-gamut3-cine'), CINE);
    assert.deepEqual(spaceFromSony('s-log3', 's-gamut3'), SG3);
    assert.deepEqual(spaceFromSony('S-Log3', null), CINE);
    assert.equal(spaceFromSony('s-cinetone', 'rec709'), null);
    assert.equal(spaceFromSony(null, null), null);
  });
});
