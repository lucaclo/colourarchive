import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alphaCentroid, BREATHE_SCALE, breatheOrigin, coverMaskAttr, coverPoint, cssUrl, maskState, wantsMask } from './cover-still.ts';

test('the page’s data-cover-mask: absent unchecked, empty none, else the PNG', () => {
  assert.equal(coverMaskAttr(undefined), undefined);
  assert.equal(coverMaskAttr(null), '');
  assert.equal(coverMaskAttr({ png: '/img/a-cover-mask.png' }), '/img/a-cover-mask.png');
  for (const mask of [undefined, null, { png: '/img/a-cover-mask.png' }]) {
    const back = maskState(coverMaskAttr(mask));
    assert.equal(back.kind, mask === undefined ? 'unchecked' : mask === null ? 'none' : 'mask');
  }
  assert.deepEqual(maskState('/img/a-cover-mask.png'), { kind: 'mask', png: '/img/a-cover-mask.png' });
});

test('only a still not checked yet, on the Mac, asks for a mask', () => {
  assert.equal(wantsMask({}, true), true);
  assert.equal(wantsMask({}, false), false, 'the published site makes none');
  assert.equal(wantsMask({ coverMask: '' }, true), false, 'checked: nothing worth cutting');
  assert.equal(wantsMask({ coverMask: '/img/a-cover-mask.png' }, true), false, 'has one');
  assert.equal(wantsMask({ loops: '640:/img/a-loop-640.mp4' }, true), false, 'a moving photo has its cover video');
});

test('the mask URL is quoted for CSS', () => {
  assert.equal(cssUrl('/img/a-cover-mask.png'), 'url("/img/a-cover-mask.png")');
  assert.equal(cssUrl('/img/a"b\\c.png'), 'url("/img/a\\"b\\\\c.png")');
});

/** A w × h RGBA buffer, clear but for the alpha `at` gives. */
const alphaBuffer = (w: number, h: number, at: (x: number, y: number) => number) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[(y * w + x) * 4 + 3] = at(x, y);
  return px;
};
const near = (got: number, want: number, eps = 1e-9) => assert.ok(Math.abs(got - want) < eps, `${got} ≈ ${want}`);

test('the subject’s centre is the alpha-weighted centroid of its mask', () => {
  // A 2 × 2 block at columns 6–7, rows 2–3 of a 10 × 8 mask: centre (7, 3) in pixels.
  const block = alphaBuffer(10, 8, (x, y) => (x >= 6 && x <= 7 && y >= 2 && y <= 3 ? 255 : 0));
  const c = alphaCentroid(block, 10, 8)!;
  near(c.x, 0.7);
  near(c.y, 0.375);
  // Half-alpha pixels weigh half: one full at x=0, two halves at x=3 → (0.5·1 + 3.5·1) / 2.
  const weighted = alphaBuffer(4, 1, (x) => (x === 0 ? 255 : x === 3 ? 255 : 0));
  weighted[3 * 4 + 3] = 128;
  const w = alphaCentroid(weighted, 4, 1)!;
  near(w.x, (0.5 * 255 + 3.5 * 128) / (255 + 128) / 4);
  assert.equal(alphaCentroid(alphaBuffer(5, 5, () => 0), 5, 5), null, 'nothing lifted: no centre');
});

test('a point of the photo lands where object-fit: cover draws it', () => {
  // A 3:2 photo in a square box: a sixth of the width cropped off each side, none of the height.
  near(coverPoint({ x: 0.5, y: 0.5 }, 3000, 2000, 1000, 1000).x, 0.5);
  near(coverPoint({ x: 0.5, y: 0.25 }, 3000, 2000, 1000, 1000).y, 0.25);
  // Shown: x from 500 to 2500 of 3000. The point at 1000 px is a quarter of the way in.
  near(coverPoint({ x: 1000 / 3000, y: 0.5 }, 3000, 2000, 1000, 1000).x, 0.25);
  // A tall phone box crops the sides harder: 390 × 844 from 3000 × 2000 shows 924 px of width.
  const shown = 2000 * (390 / 844);
  near(coverPoint({ x: (1500 + shown / 2) / 3000, y: 0.5 }, 3000, 2000, 390, 844).x, 1);
  // A portrait photo in a wide box crops top and bottom.
  near(coverPoint({ x: 0.5, y: 0.5 - 0.25 * (900 / 1440) * (2 / 3) }, 2000, 3000, 1440, 900).y, 0.25);
  // A subject cut off by the crop falls outside the box.
  assert.ok(coverPoint({ x: 0.05, y: 0.5 }, 3000, 2000, 390, 844).x < 0);
});

test('the push-in’s origin never lets the photo show an edge', () => {
  // Scaled by s about o, the box [0, 1] becomes [o − s·o, o + s·(1 − o)]: it must still cover [0, 1].
  const covers = (o: number) => o - BREATHE_SCALE * o <= 1e-12 && o + BREATHE_SCALE * (1 - o) >= 1 - 1e-12;
  for (const p of [{ x: -0.3, y: 1.4 }, { x: 0, y: 1 }, { x: 0.02, y: 0.98 }, { x: 1.0001, y: -0.0001 }, { x: 0.5, y: 0.5 }, { x: -5, y: 5 }]) {
    const o = breatheOrigin(p);
    assert.ok(covers(o.x) && covers(o.y), `origin ${JSON.stringify(o)} from ${JSON.stringify(p)} keeps the box covered`);
  }
  assert.deepEqual(breatheOrigin({ x: 0.31, y: 0.62 }), { x: 0.31, y: 0.62 }, 'inside: the subject itself');
  assert.deepEqual(breatheOrigin({ x: -0.2, y: 1.3 }), { x: 0, y: 1 }, 'outside: the nearest edge');
  assert.ok(!covers(-0.1) && !covers(1.1), 'an origin outside the box would show an edge');
});
