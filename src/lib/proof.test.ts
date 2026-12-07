import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { deltaE2000, evalLut16, hueFamily, labToSrgb, parseLut16, proofPixels, srgbToLab, type Lab, type ProofLut } from './proof';
import { pageKey, photoRects } from './book-proof';
import { TRIMS, type Page } from './book-pages';

// Blurb's profile can't live in the repo, so these use a stand-in "paper":
// its black is L* 9.4 (Blurb’s measures 9.37) and it holds chroma to 25.
const GRID = 33;
function paperLut(): ProofLut {
  const n = GRID ** 3, lab = new Float32Array(n * 3), rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = [Math.floor(i / (GRID * GRID)), Math.floor(i / GRID) % GRID, i % GRID].map((v) => Math.round((v * 255) / (GRID - 1)));
    const [L, a, b] = srgbToLab(c[0], c[1], c[2]);
    const C = Math.hypot(a, b), k = C > 25 ? 25 / C : 1;
    const out: Lab = [9.4 + L * (1 - 9.4 / 100), a * k, b * k];
    lab.set(out, i * 3);
    rgb.set(labToSrgb(out), i * 3);
  }
  return { lab, rgb, blackL: 9.4 };
}
const lut = paperLut();
const page = (w: number, h: number, colour: (x: number, y: number) => number[]) => {
  const b = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) b.set(colour(x, y), (y * w + x) * 3);
  return b;
};

describe('proof marks (#170)', () => {
  it('marks a page of saturated cyan, and names the colour', () => {
    const r = proofPixels(page(40, 30, () => [0, 255, 255]), 3, lut);
    assert.deepEqual(r.marks.map((m) => m.reason), ['Cyans shift on paper']);
  });

  it('leaves a mid-grey page alone', () => {
    const r = proofPixels(page(40, 30, () => [128, 128, 128]), 3, lut);
    assert.deepEqual(r.marks, []);
  });

  it('marks a page of deep shadows, but not a flat black one', () => {
    const deep = proofPixels(page(60, 30, (x) => { const v = Math.round((x / 60) * 30); return [v, v, v]; }), 3, lut);
    assert.deepEqual(deep.marks.map((m) => m.reason), ['Shadows close up on paper']);
    const black = proofPixels(page(40, 30, () => [0, 0, 0]), 3, lut);
    assert.deepEqual(black.marks, [], 'a flat black has no detail to lose');
  });

  it('judges a page by its photographs, not the paper around them', () => {
    // A cyan photo in the middle third of a white page.
    const px = page(60, 30, (x) => (x >= 20 && x < 40 ? [0, 255, 255] : [255, 255, 255]));
    assert.deepEqual(proofPixels(px, 3, lut, { width: 60, rects: [{ x: 20, y: 0, w: 20, h: 30 }] }).marks.map((m) => m.reason), ['Cyans shift on paper']);
    assert.equal(proofPixels(px, 3, lut).stats.moved.toFixed(2), '0.33', 'over the whole page, a third moved');
  });

  it('gives back the page as printed, the same size', () => {
    const r = proofPixels(page(4, 2, () => [0, 0, 0]), 3, lut);
    assert.equal(r.rgb.length, 4 * 2 * 3);
    assert.ok(r.rgb[0] > 0, 'black lifts to the paper’s black');
  });
});

describe('colour maths (#170)', () => {
  it('matches Sharma’s CIEDE2000 test data', () => {
    const pairs: [Lab, Lab, number][] = [
      [[50, 2.6772, -79.7751], [50, 0, -82.7485], 2.0425],
      [[50, 2.5, 0], [73, 25, -18], 27.1492],
      [[2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514], 0.9082],
      [[60.2574, -34.0099, 36.2677], [60.4626, -34.1751, 39.4387], 1.2644],
    ];
    for (const [a, b, want] of pairs) assert.equal(deltaE2000(a, b).toFixed(4), want.toFixed(4));
  });

  it('goes sRGB to Lab and back', () => {
    for (const c of [[70, 130, 200], [255, 255, 255], [0, 0, 0], [200, 30, 40]]) {
      assert.deepEqual(labToSrgb(srgbToLab(c[0], c[1], c[2])), c);
    }
  });

  it('names hue families from Lab', () => {
    assert.equal(hueFamily(srgbToLab(0, 0, 255)), 'Blues');
    assert.equal(hueFamily(srgbToLab(255, 0, 0)), 'Reds');
    assert.equal(hueFamily(srgbToLab(0, 255, 255)), 'Cyans');
    assert.equal(hueFamily(srgbToLab(128, 128, 128)), 'Colours');
  });

  it('reads and evaluates an ICC lut16 table', () => {
    // One input, one output, a 2-point grid, identity tables, CLUT 0.2 → 0.8.
    const b = Buffer.alloc(52 + 2 * 2 + 2 * 2 + 2 * 2);
    b.write('mft2', 0, 'latin1');
    b[8] = 1; b[9] = 1; b[10] = 2;
    b.writeUInt16BE(2, 48); b.writeUInt16BE(2, 50);
    [0, 65535, Math.round(0.2 * 65535), Math.round(0.8 * 65535), 0, 65535].forEach((v, i) => b.writeUInt16BE(v, 52 + i * 2));
    const l = parseLut16(b);
    const out = new Float64Array(1);
    evalLut16(l, [0.5], out);
    assert.ok(Math.abs(out[0] - 0.5) < 1e-4, `${out[0]}`);
    evalLut16(l, [0], out);
    assert.ok(Math.abs(out[0] - 0.2) < 1e-4);
  });
});

describe('the proof cache key (#170)', () => {
  const plan = { trimId: 'blurb-land' as const, inkFor: new Map(), fileFor: new Map([['a', 'a.jpg'], ['b', 'b.jpg']]), colophon: [], notes: {} };
  type PhotoPage = Extract<Page, { kind: 'photo' }>;
  const p = { kind: 'photo', chapterKey: 'blue', photos: [{ id: 'a', width: 3000, height: 2000 }], treatment: 'border' } as PhotoPage;

  it('is the same for an unchanged page, and changes with the page, its side or the profile', () => {
    assert.equal(pageKey(p, 3, plan, 'x'), pageKey(p, 3, plan, 'x'));
    assert.notEqual(pageKey(p, 3, plan, 'x'), pageKey(p, 4, plan, 'x'), 'the other side of the spread');
    assert.notEqual(pageKey(p, 3, plan, 'x'), pageKey(p, 3, plan, 'y'), 'another profile');
    assert.notEqual(pageKey(p, 3, plan, 'x'), pageKey({ ...p, treatment: 'bleed' }, 3, plan, 'x'));
    assert.notEqual(pageKey(p, 3, plan, 'x'), pageKey(p, 3, { ...plan, notes: { a: 'A note' } }, 'x'), 'a new note prints');
  });

  it('finds the photograph inside the paper', () => {
    const rects = photoRects(p, TRIMS['blurb-land'], 3, 1000)!;
    assert.equal(rects.length, 1);
    const [r] = rects;
    assert.ok(r.x > 0 && r.y > 0 && r.x + r.w < 1000, 'a bordered photo sits inside the page');
  });
});
