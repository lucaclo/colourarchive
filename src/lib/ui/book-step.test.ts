import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edgeReach, overlap, reachesAny, REACH_SHARE, scaleAbout, STEP_SCALE, stepOrigin, visibleCrop } from './book-step.ts';
import { placements, TRIMS } from '../book-pages.ts';

/** A w × h RGBA buffer, clear but for the alpha `at` gives. */
const alphaBuffer = (w: number, h: number, at: (x: number, y: number) => number) => {
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px[(y * w + x) * 4 + 3] = at(x, y);
  return px;
};
const near = (got: number, want: number, eps = 1e-9) => assert.ok(Math.abs(got - want) < eps, `${got} ≈ ${want}`);
const WHOLE = { x0: 0, y0: 0, x1: 1, y1: 1 };
const NONE = { left: false, right: false, top: false, bottom: false };

test('what shows of a picture through a clip, as 0–1 of the picture', () => {
  // A 300 × 200 picture drawn from -50 to 250 across, cut to the 0–200 page: the middle two thirds.
  const c = visibleCrop({ x: -50, y: 0, w: 300, h: 200 }, { x: 0, y: 0, w: 200, h: 200 })!;
  near(c.x0, 1 / 6);
  near(c.x1, 5 / 6);
  near(c.y0, 0);
  near(c.y1, 1);
  assert.deepEqual(visibleCrop({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 10, h: 10 }), WHOLE, 'a bordered plate shows all of it');
  assert.equal(visibleCrop({ x: 0, y: 0, w: 10, h: 10 }, { x: 20, y: 0, w: 10, h: 10 }), null);
  assert.equal(overlap({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 5, h: 5 }), null, 'touching is not overlapping');
});

test('a subject touching the left edge of what shows reaches it', () => {
  // A figure in columns 0–3 of a 20 × 10 mask, rows 2–9: on the left and the bottom.
  const m = alphaBuffer(20, 10, (x, y) => (x <= 3 && y >= 2 ? 255 : 0));
  assert.deepEqual(edgeReach(m, 20, 10, WHOLE), { left: true, right: false, top: false, bottom: true });
  // Cropped to columns 2–19 the figure still touches the crop's left edge.
  assert.deepEqual(edgeReach(m, 20, 10, { x0: 0.1, y0: 0, x1: 1, y1: 1 }), { left: true, right: false, top: false, bottom: true });
});

test('a subject touching only an edge the crop cuts away doesn’t reach', () => {
  // A figure in columns 0–3, rows 3–6: only the picture's left edge.
  const m = alphaBuffer(20, 10, (x, y) => (x <= 3 && y >= 3 && y <= 6 ? 255 : 0));
  assert.equal(edgeReach(m, 20, 10, WHOLE).left, true);
  // The page shows columns 5–19: the figure is cut away with the edge it touched.
  assert.deepEqual(edgeReach(m, 20, 10, { x0: 0.25, y0: 0, x1: 1, y1: 1 }), NONE);
  // A subject wholly inside the frame reaches nothing.
  const inside = alphaBuffer(20, 10, (x, y) => (x >= 6 && x <= 12 && y >= 2 && y <= 7 ? 255 : 0));
  assert.equal(reachesAny(edgeReach(inside, 20, 10, WHOLE)), false);
});

test('the soft fringe and a stray pixel don’t count as reaching', () => {
  // Half-transparent all along the top: the fringe, not the subject.
  const fringe = alphaBuffer(100, 50, (_x, y) => (y === 0 ? 120 : 0));
  assert.equal(edgeReach(fringe, 100, 50, WHOLE).top, false);
  // One opaque pixel on a 100-pixel edge is 1%, under the 2% bar; three is 3%.
  const one = alphaBuffer(100, 50, (x, y) => (y === 0 && x === 40 ? 255 : 0));
  assert.equal(edgeReach(one, 100, 50, WHOLE).top, false);
  const three = alphaBuffer(100, 50, (x, y) => (y === 0 && x >= 40 && x <= 42 ? 255 : 0));
  assert.equal(edgeReach(three, 100, 50, WHOLE).top, true);
  assert.equal(REACH_SHARE, 0.02);
});

test('through a full-bleed page’s real crop', () => {
  // A 3:1 picture bleeding on a landscape page: its sides are cut away.
  const trim = TRIMS['blurb-land'];
  const [pl] = placements({ kind: 'photo', chapterKey: 'c', treatment: 'bleed', photos: [{ id: 'a', width: 3000, height: 1000 }] }, trim, 'right');
  const crop = visibleCrop(pl.box, overlap(pl.clip, { x: 0, y: 0, w: trim.widthMM, h: trim.heightMM })!)!;
  assert.ok(crop.x0 > 0.1 && crop.x1 < 0.9, 'the sides go');
  // A figure on the picture's own left edge is off the page; one at the crop's edge is on it.
  const m = alphaBuffer(300, 100, (x) => (x < 10 ? 255 : 0));
  assert.equal(edgeReach(m, 300, 100, crop).left, false);
  const atCrop = alphaBuffer(300, 100, (x) => (x >= Math.floor(crop.x0 * 300) && x < Math.floor(crop.x0 * 300) + 10 ? 255 : 0));
  assert.equal(edgeReach(atCrop, 300, 100, crop).left, true);
});

test('scaled 3% about a point, the point stays put', () => {
  assert.equal(STEP_SCALE, 1.03);
  const box = { x: 100, y: 50, w: 200, h: 100 };
  const at = { x: 0.25, y: 0.8 };
  const s = scaleAbout(box, at, STEP_SCALE);
  near(s.w, 206);
  near(s.h, 103);
  // The centre stays put.
  near(s.x + at.x * s.w, box.x + at.x * box.w);
  near(s.y + at.y * s.h, box.y + at.y * box.h);
  // So it spills past every edge, most on the side away from the centre.
  assert.ok(s.x < box.x && s.x + s.w > box.x + box.w && s.y < box.y && s.y + s.h > box.y + box.h);
  near(box.x - s.x, 0.25 * 200 * 0.03);
  near(s.x + s.w - (box.x + box.w), 0.75 * 200 * 0.03);
});

test('the step grows away from the reached edge: it moves 3% of the plate, the opposite edge stays', () => {
  const box = { x: 100, y: 50, w: 200, h: 100 };
  const centre = { x: 0.4, y: 0.7 };
  const edges = (on: Partial<typeof NONE>) => ({ ...NONE, ...on });

  // Reaching the bottom: grown from the top edge, at the subject's centre across.
  const bottom = stepOrigin(edges({ bottom: true }), centre, WHOLE);
  assert.deepEqual(bottom, { x: 0.4, y: 0 });
  const b = scaleAbout(box, bottom, STEP_SCALE);
  near(b.y, box.y, 1e-9); // the top stays put
  near(b.y + b.h - (box.y + box.h), 0.03 * box.h); // the bottom moves 3% of the plate

  // Reaching the bottom and the left: grown from the top-right corner.
  const corner = stepOrigin(edges({ bottom: true, left: true }), centre, WHOLE);
  assert.deepEqual(corner, { x: 1, y: 0 });
  const c = scaleAbout(box, corner, STEP_SCALE);
  near(c.x + c.w, box.x + box.w); // the right stays put
  near(c.y, box.y); // and the top
  near(box.x - c.x, 0.03 * box.w); // the left moves 3% of the width
  near(c.y + c.h - (box.y + box.h), 0.03 * box.h); // the bottom 3% of the height

  // Reaching both sides: the centre on that axis. The centre is kept inside the crop.
  assert.equal(stepOrigin(edges({ left: true, right: true }), centre, WHOLE).x, 0.4);
  const crop = { x0: 0.5, y0: 0.1, x1: 0.9, y1: 0.8 };
  assert.deepEqual(stepOrigin(edges({ right: true }), { x: 0.2, y: 0.95 }, crop), { x: 0.5, y: 0.8 });
  assert.deepEqual(stepOrigin(edges({ top: true }), { x: 0.95, y: 0.5 }, crop), { x: 0.9, y: 0.8 });
});
