import { test } from 'node:test';
import assert from 'node:assert/strict';
import { heldAt, speed, swipedAway, SWIPE_PX, SWIPE_V } from './swipe-away';

test('let go past 24 px down, it goes', () => assert.equal(swipedAway(SWIPE_PX + 1, 0), true));
test('let go short of 24 px, slowly, it stays', () => assert.equal(swipedAway(SWIPE_PX - 4, SWIPE_V / 2), false));
test('a quick flick goes even when short', () => assert.equal(swipedAway(10, SWIPE_V + 0.05), true));
test('a quick tap is not a flick', () => assert.equal(swipedAway(3, 1), false));
test('pushed up, it stays', () => assert.equal(swipedAway(-40, -1), false));
test('it follows a finger down, and gives a fifth going up', () => {
  assert.equal(heldAt(30), 30);
  assert.equal(heldAt(-30), -6);
});
test('speed is read over the last 80 ms', () => {
  const s = [{ t: 0, y: 0 }, { t: 100, y: 0 }, { t: 150, y: 10 }, { t: 180, y: 30 }];
  assert.equal(speed(s), 30 / 80);
  assert.equal(speed([{ t: 0, y: 0 }]), 0);
});
