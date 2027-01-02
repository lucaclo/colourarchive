import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DETENT_MIN, scrubTo, ticksOn, TICK_ON } from './haptics';

// A London August day, in minutes: sunrise, golden hour's start and end, noon,
// golden hour's start and end, sunset.
const SUNRISE = 333;
const MOMENTS = [SUNRISE, 381, 786, 1190, 1238];
const at = (minute: number, held: number | null = null) => ({ minute, held });

test('dragging across sunrise ticks', () => {
  assert.equal(scrubTo(at(300), 360, MOMENTS).tick, true);
});
test('reaching golden hour ticks, and the bar holds on it', () => {
  const r = scrubTo(at(390), 383, MOMENTS);
  assert.equal(r.tick, true);
  assert.equal(r.minute, 381);
  assert.equal(r.held, 381);
});
test('within the detent the bar stays on the moment and ticks once', () => {
  let s = scrubTo(at(320), SUNRISE - DETENT_MIN, MOMENTS);
  assert.deepEqual([s.minute, s.tick], [SUNRISE, true]);
  s = scrubTo(s, SUNRISE + 3, MOMENTS);
  assert.deepEqual([s.minute, s.tick], [SUNRISE, false]);
  s = scrubTo(s, SUNRISE + DETENT_MIN + 1, MOMENTS);
  assert.deepEqual([s.minute, s.held, s.tick], [SUNRISE + DETENT_MIN + 1, null, false]);
});
test('moving through daylight between moments is silent', () => {
  assert.equal(scrubTo(at(500), 700, MOMENTS).tick, false);
});
test('a scroll is never a tick; the listed events are', () => {
  assert.equal(ticksOn('scroll'), false);
  assert.equal(ticksOn('navigation'), false);
  for (const e of ['segment', 'detent', 'moment', 'out', 'switch', 'undo']) assert.equal(ticksOn(e), true, e);
  assert.equal(TICK_ON.length, 6);
});
