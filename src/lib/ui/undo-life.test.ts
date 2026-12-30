import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Clock } from './undo-life';

/** A clock on a hand-turned time, with its one pending timer. */
function rig(ms: number) {
  let now = 0;
  let timer: { at: number; fn: () => void } | null = null;
  let ended = 0;
  const clock = new Clock(
    ms,
    () => { ended++; },
    () => now,
    (fn, wait) => { timer = { at: now + wait, fn }; return 1 as unknown as ReturnType<typeof setTimeout>; },
    () => { timer = null; },
  );
  const advance = (by: number) => {
    now += by;
    if (timer && timer.at <= now) { const t = timer; timer = null; t.fn(); }
  };
  return { clock, advance, ended: () => ended };
}

test('the window ends when its time is up', () => {
  const r = rig(6000);
  r.advance(5999);
  assert.equal(r.ended(), 0);
  r.advance(1);
  assert.equal(r.ended(), 1);
});
test('held, the clock stops, and goes on from where it was', () => {
  const r = rig(6000);
  r.advance(2000);
  r.clock.hold('hover');
  r.advance(60_000);
  assert.equal(r.ended(), 0, 'nothing ends while held');
  assert.equal(r.clock.remaining, 4000);
  r.clock.release('hover');
  r.advance(3999);
  assert.equal(r.ended(), 0);
  r.advance(1);
  assert.equal(r.ended(), 1);
});
test('two holds: it runs again only when both let go', () => {
  const r = rig(6000);
  r.clock.hold('hover');
  r.clock.hold('hidden');
  r.clock.release('hover');
  r.advance(10_000);
  assert.equal(r.ended(), 0);
  r.clock.release('hidden');
  r.advance(6000);
  assert.equal(r.ended(), 1);
});
test('stopped, it never ends', () => {
  const r = rig(6000);
  r.clock.stop();
  r.advance(10_000);
  assert.equal(r.ended(), 0);
});
