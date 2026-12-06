import test from 'node:test';
import assert from 'node:assert/strict';
import { bounds, closeUp, glide, held, page, pull, rubber, softScale, spring, trueScale, unheld, unrubber, velocity, wheelKind, zoomAbout } from './photo-view-math';

const near = (a: number, b: number, by = 0.001) => assert.ok(Math.abs(a - b) <= by, `${a} is not ${b}`);

test('an edge gives less the further it is pulled, and never more than the room', () => {
  assert.equal(rubber(0, 400), 0);
  const steps = [20, 100, 400, 4000].map((d) => rubber(d, 400));
  steps.forEach((v, i) => assert.ok(v > (steps[i - 1] ?? 0) && v < 400));
  assert.ok(rubber(20, 400) > 10 && rubber(400, 400) < 200);
  assert.equal(rubber(-20, 400), -rubber(20, 400));
  for (const d of [3, 50, -220]) near(unrubber(rubber(d, 400), 400), d);
});

test('a photo caught past its edge stays under the finger', () => {
  for (const v of [-480, -100, 0, 60, 300]) near(unheld(held(v, [-200, 40], 600), [-200, 40], 600), v);
});

test('a zoomed photo stops with its edges on the window’s', () => {
  const [lo, hi] = bounds({ centre: 500, size: 600, view: 1000 }, 3);
  assert.equal(500 + hi - 900, 0);          // its left edge on the window's left
  assert.equal(500 + lo + 900, 1000);       // its right edge on the right
});

test('a photo smaller than the window keeps its place, and all of it on screen', () => {
  assert.deepEqual(bounds({ centre: 470, size: 800, view: 900 }, 1), [0, 0].map((v) => v + 0));
  // Its centre sits low: grown to 860, the resting place moves up just enough.
  assert.deepEqual(bounds({ centre: 480, size: 800, view: 900 }, 860 / 800), [-10, -10]);
  // No jump as it passes the window's own size.
  const [a] = bounds({ centre: 480, size: 800, view: 900 }, 899.99 / 800);
  const [b] = bounds({ centre: 480, size: 800, view: 900 }, 900.01 / 800);
  near(a, b, 0.1);
});

test('zooming keeps the point under the cursor still', () => {
  const at = 700, centre = 500, x = 30, s = 1.4, next = 3.2;
  const under = (offset: number, scale: number) => (at - centre - offset) / scale;
  near(under(x, s), under(zoomAbout(at, centre, x, s, next), next));
});

test('pinching past the ends gives softly', () => {
  assert.equal(softScale(2, 1, 6), 2);
  assert.ok(softScale(0.5, 1, 6) > 0.7 && softScale(0.5, 1, 6) < 1);
  assert.ok(softScale(12, 1, 6) > 6 && softScale(12, 1, 6) < 9);
});

test('a sideways drag: a flick, a long slow drag, and a change of mind', () => {
  assert.equal(page(-48, -0.8, 390), 1);
  assert.equal(page(48, 0.8, 390), -1);
  assert.equal(page(-48, -0.05, 390), 0);
  assert.equal(page(-110, 0, 390), 1);        // a quarter of a phone
  assert.equal(page(-110, 0, 1180), 0);       // not of an iPad
  assert.equal(page(-200, 0.6, 1180), 0);     // thrown back
  // Caught while still arriving from the right, 700px away.
  assert.equal(page(-48, -0.8, 1180, 652), 1);   // a second flick is a second page
  assert.equal(page(60, 0.8, 1180, 760), -1);    // thrown back to the one before
  assert.equal(page(0, 0, 1180, 300), 0);        // let go near home: home
  assert.equal(page(0, 0, 1180, 700), -1);       // let go far from it: the nearer photo
});

test('a drag up or down', () => {
  assert.equal(pull(80, 0.9), 1);
  assert.equal(pull(80, 0.1), 0);
  assert.equal(pull(140, 0), 1);
  assert.equal(pull(-75, 0), -1);
  assert.equal(pull(140, -0.8), 0);
});

test('speed is the last moment’s, and a finger held still has none', () => {
  const run = [0, 16, 32, 48].map((t) => ({ t, x: t * 2, y: 0 }));
  near(velocity(run, 50).x, 2);
  assert.deepEqual(velocity(run, 400), { x: 0, y: 0 });
  assert.deepEqual(velocity([], 0), { x: 0, y: 0 });
});

test('a spring starts where it is, at the speed it has, and settles without wobbling', () => {
  const m = spring(0, 100, 0.5);
  assert.equal(m(0).value, 0);
  near(m(0).speed, 0.5);
  let last = 0;
  for (let t = 0; t <= 900; t += 8) { const v = m(t).value; assert.ok(v >= last - 0.001 && v <= 100.5); last = v; }
  assert.deepEqual(m(1200), { value: 100, speed: 0, done: true });
});

test('a throw runs on, and an edge catches it', () => {
  const free = glide(0, 1, [-1000, 1000]);
  near(free(0).speed, 1);
  assert.ok(free(3000).done && free(3000).value > 300 && free(3000).value < 326);
  const caught = glide(0, 3, [-1000, 200]);
  assert.equal(caught(2500).value, 200);
  // Already past the edge, with no speed: home.
  assert.equal(glide(260, 0, [-1000, 200])(2500).value, 200);
});

test('which hand is on the wheel', () => {
  const e = { deltaX: 0, deltaY: 4, deltaMode: 0, ctrlKey: false };
  assert.equal(wheelKind({ ...e, ctrlKey: true }), 'pinch');
  assert.equal(wheelKind({ ...e, wheelDeltaY: -12 }), 'scroll');
  assert.equal(wheelKind({ ...e, deltaX: 9, deltaY: 1, wheelDeltaY: 120 }), 'scroll');
  assert.equal(wheelKind({ ...e, deltaY: 100, wheelDeltaY: -120 }), 'notch');
  assert.equal(wheelKind({ ...e, deltaY: 3, deltaMode: 1 }), 'notch');
});

test('100% is one file pixel to one screen pixel', () => {
  assert.equal(trueScale(6000, 1500, 2), 2);
  assert.equal(trueScale(0, 1500, 2), 0);
  assert.equal(closeUp(3.1), 3.1);
  assert.equal(closeUp(0.8), 2);
  assert.equal(closeUp(0), 2);
});
