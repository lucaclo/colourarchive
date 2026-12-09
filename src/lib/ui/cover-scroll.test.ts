import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scrollTime, seekQueue } from './cover-scroll.ts';

test('one screen of scroll is the whole video: the middle of each frame, clamped at both ends', () => {
  const at = (y: number) => scrollTime(y, 800, 4, 60); // 240 frames
  assert.equal(at(0), 0.5 / 60, 'the first frame before any scroll');
  assert.equal(at(-120), at(0), 'pulled past the top (rubber band): still the first');
  assert.equal(at(400), 120.5 / 60, 'half a screen: half way');
  assert.equal(at(800), 239.5 / 60, 'a screen: the last frame');
  assert.equal(at(5000), at(800), 'past the first screen: still the last');
  assert.ok(at(800) < 4, 'never past the end');
  // Forward on the way down, back on the way up, by the same frames.
  const down = [0, 50, 100, 300, 600, 799].map(at);
  for (let i = 1; i < down.length; i++) assert.ok(down[i] > down[i - 1], `forward at ${i}`);
  assert.deepEqual([799, 600, 300, 100, 50, 0].map(at), down.toReversed(), 'back the same way');
  // Frames inside one frame's scroll land on the same time: no extra seeks.
  assert.equal(at(401), at(400));
});

test('without a rate, a plain share of the duration; nothing to play is 0', () => {
  assert.equal(scrollTime(200, 800, 4, 0), 1);
  assert.equal(scrollTime(2000, 800, 4, 0), 4);
  assert.equal(scrollTime(200, 800, NaN, 60), 0, 'not loaded yet');
  assert.equal(scrollTime(200, 0, 4, 60), 0);
});

test('the seek queue: one in flight, the latest asked for goes next, the rest are dropped', () => {
  const sought: number[] = [];
  const q = seekQueue((t) => sought.push(t));
  assert.equal(q.idle, true);
  q.want(1);
  assert.deepEqual(sought, [1], 'at once when nothing is in flight');
  assert.equal(q.idle, false);
  assert.equal(q.waiting, false);
  q.want(2);
  q.want(3);
  q.want(4);
  assert.deepEqual(sought, [1], 'none while one is in flight');
  assert.equal(q.waiting, true, 'one waiting');
  q.done();
  assert.equal(q.waiting, false);
  assert.deepEqual(sought, [1, 4], 'then only the latest');
  assert.equal(q.idle, false);
  q.done();
  assert.equal(q.idle, true);
  q.want(4);
  assert.deepEqual(sought, [1, 4], 'already there: no seek');
  q.want(1);
  q.done();
  q.done(); // a stray seeked
  q.want(2);
  assert.deepEqual(sought, [1, 4, 1, 2]);
});
