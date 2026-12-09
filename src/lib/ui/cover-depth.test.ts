import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clampShift, MAX_SHIFT, MOVING_SHIFT, scrollShift, smearSteps, smooth, TILT_RANGE, TILT_TAU, tiltTarget, unshift } from './cover-depth.ts';

const near = (got: number, want: number, eps = 1e-9) => assert.ok(Math.abs(got - want) < eps, `${got} ≈ ${want}`);

test('scrolling the cover away lifts the layer up to 8 px more than the page', () => {
  assert.deepEqual(scrollShift(0, 900), { x: 0, y: 0 });
  assert.deepEqual(scrollShift(450, 900), { x: 0, y: -4 });
  assert.deepEqual(scrollShift(900, 900), { x: 0, y: -8 });
  assert.deepEqual(scrollShift(3000, 900), { x: 0, y: -8 }, 'gone: held at the most');
  assert.deepEqual(scrollShift(-50, 900), { x: 0, y: 0 }, 'pulled down past the top');
  assert.deepEqual(scrollShift(10, 0), { x: 0, y: 0 });
  // A moving cover goes half as far.
  assert.deepEqual(scrollShift(450, 900, MOVING_SHIFT), { x: 0, y: -2 });
  assert.deepEqual(scrollShift(900, 900, MOVING_SHIFT), { x: 0, y: -4 });
});

test('tilt moves it from where it started, TILT_RANGE degrees for the full shift, no further', () => {
  const rest = { beta: 50, gamma: -5 };
  assert.deepEqual(tiltTarget(rest, rest), { x: 0, y: 0 });
  const right = tiltTarget(rest, { beta: 50, gamma: -5 + TILT_RANGE / 2 });
  near(right.x, MAX_SHIFT / 2);
  near(right.y, 0);
  const back = tiltTarget(rest, { beta: 50 + 15, gamma: -5 });
  near(back.y, 6, 1e-9);
  // Far over: clamped to 8 px, the direction kept.
  const far = tiltTarget(rest, { beta: 50 + 60, gamma: -5 + 60 });
  near(Math.hypot(far.x, far.y), MAX_SHIFT);
  near(far.x, far.y);
  // A moving cover: 4 px at most.
  near(Math.hypot(...Object.values(tiltTarget(rest, { beta: 110, gamma: 55 }, 0, MOVING_SHIFT)) as [number, number]), MOVING_SHIFT);
  // A landscape screen turns the axes.
  const turned = tiltTarget(rest, { beta: 50, gamma: -5 + 10 }, 90);
  near(turned.x, 0);
  near(Math.abs(turned.y), 4);
  assert.deepEqual(clampShift({ x: 3, y: 4 }), { x: 3, y: 4 });
  assert.deepEqual(clampShift({ x: 3, y: 4 }, 2.5), { x: 1.5, y: 2 });
});

test('tilt is smoothed: it eases toward where it points, without overshoot', () => {
  const to = { x: 8, y: 0 };
  let at = { x: 0, y: 0 };
  at = smooth(at, to, TILT_TAU);
  near(at.x, 8 * (1 - Math.exp(-1)));
  for (let i = 0; i < 60; i++) at = smooth(at, to, 16);
  assert.ok(at.x > 7.9 && at.x <= 8, `${at.x}`);
  assert.deepEqual(smooth({ x: 2, y: 2 }, to, 0), { x: 2, y: 2 }, 'no time, no move');
});

test('the copies under a moved still sit at even steps of its shift', () => {
  assert.deepEqual(smearSteps({ x: 0, y: -8 }, 4), [{ x: 0, y: -1.6 }, { x: 0, y: -3.2 }, { x: 0, y: -4.8 }, { x: 0, y: -6.4 }].map((s) => ({ x: s.x, y: s.y })));
  const steps = smearSteps({ x: 5, y: 5 }, 6);
  assert.equal(steps.length, 6);
  near(steps[0].x, 5 / 7);
  near(steps[5].y, 30 / 7);
  // Never as far as the layer, never at rest: the layer and the photo cover those.
  for (const s of steps) assert.ok(s.x > 0 && s.x < 5);
  assert.deepEqual(smearSteps({ x: 1, y: 1 }, 0), []);
});

test('the title’s box is taken back to where the moved layer drew it', () => {
  assert.deepEqual(unshift({ x0: 400, y0: 380, x1: 1040, y1: 520 }, { x: 4, y: -8 }), { x0: 396, y0: 388, x1: 1036, y1: 528 });
  assert.deepEqual(unshift({ x0: 1, y0: 2, x1: 3, y1: 4 }, { x: 0, y: 0 }), { x0: 1, y0: 2, x1: 3, y1: 4 });
});
