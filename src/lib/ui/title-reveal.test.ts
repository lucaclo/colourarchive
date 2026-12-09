import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FEATHER, INSET, REVEAL_MS, RISE_MS, riseStagger, slidePlan } from './title-reveal.ts';

/** An RGBA mask, w × h, its alpha on where `on`. */
function mask(w: number, h: number, on: (x: number, y: number) => boolean): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4 + 3] = on(x, y) ? 255 : 0;
  return d;
}

// A 200 × 100 mask drawn in a 200 × 100 cover (no crop); the title on rows 40–60, columns 50–150.
const band = { y0: 40, y1: 60 };
const text = { x0: 50, x1: 150 };

test('a subject right of the title: it slides left, starting hidden at a line inside the subject', () => {
  const plan = slidePlan(mask(200, 100, (x) => x >= 120), 200, 100, 200, 100, band, text);
  assert.deepEqual(plan, { dir: -1, clip: 120 + INSET + FEATHER, from: 120 + INSET + FEATHER - 50 });
});

test('a subject left of the title: it slides right', () => {
  const plan = slidePlan(mask(200, 100, (x) => x < 70), 200, 100, 200, 100, band, text);
  assert.deepEqual(plan, { dir: 1, clip: 70 - INSET - FEATHER, from: 70 - INSET - FEATHER - 150 });
});

test('a subject that misses the title\'s rows, or only part of them, gives no slide', () => {
  assert.equal(slidePlan(mask(200, 100, (x, y) => x >= 120 && y < 30), 200, 100, 200, 100, band, text), null, 'above it');
  assert.equal(slidePlan(mask(200, 100, (x, y) => x >= 120 && y < 50), 200, 100, 200, 100, band, text), null, 'half of it');
  assert.equal(slidePlan(mask(200, 100, () => false), 200, 100, 200, 100, band, text), null, 'nothing');
});

test('a sliver narrower than the run it needs gives no slide', () => {
  assert.equal(slidePlan(mask(200, 100, (x) => x >= 120 && x < 130), 200, 100, 200, 100, band, text), null);
});

test('the crop counts: a wide mask in a tall cover shows its middle', () => {
  // 400 × 100 in 200 × 100: columns 100–300 of the mask are shown. Subject from mask x 260 → cover x 160.
  const plan = slidePlan(mask(400, 100, (x) => x >= 260), 400, 100, 200, 100, band, text);
  assert.equal(plan?.dir, -1);
  assert.equal(plan?.clip, 160 + INSET + FEATHER);
});

test('rise: the last letter lands at the reveal\'s end, never slower than 70 ms a letter', () => {
  assert.equal(riseStagger(1), 0);
  assert.ok(Math.abs(RISE_MS + 19 * riseStagger(20) - REVEAL_MS) < 1e-9);
  assert.equal(riseStagger(3), 70);
});
