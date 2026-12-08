import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseRecipe, defaultRecipe, crossfadeFor, isToken, maxSpan, shownLength, MIN_LOOP, MAX_LOOP, SLOW } from './recipe.ts';

test('a loop inside the clip keeps its numbers; the crossfade is a fifth of it', () => {
  assert.deepEqual(normaliseRecipe({ start: 1, end: 4, still: 2 }, 10), {
    start: 1, end: 4, still: 2, length: 3, crossfade: 0.6, output: 2.4, offset: 1.8,
  });
});

test('the crossfade stays between a quarter second and one second', () => {
  assert.equal(crossfadeFor(1), 0.25);
  assert.equal(crossfadeFor(3), 0.6);
  assert.equal(crossfadeFor(5), 1);
  assert.equal(crossfadeFor(8), 1);
});

test('a loop longer than the longest ends sooner', () => {
  const plan = normaliseRecipe({ start: 2, end: 20, still: 0 }, 30)!;
  assert.equal(plan.end, 2 + MAX_LOOP);
  assert.equal(plan.length, MAX_LOOP);
  assert.equal(plan.output, MAX_LOOP - 1);
});

test('a loop shorter than the shortest ends later, and an end before the start too', () => {
  assert.equal(normaliseRecipe({ start: 2, end: 2.3, still: 0 }, 10)!.end, 2 + MIN_LOOP);
  assert.deepEqual(
    [normaliseRecipe({ start: 5, end: 2, still: 0 }, 10)!.start, normaliseRecipe({ start: 5, end: 2, still: 0 }, 10)!.end],
    [5, 6],
  );
});

test('at the very end of the clip the start gives way', () => {
  const plan = normaliseRecipe({ start: 10, end: 10, still: 10 }, 10)!;
  assert.deepEqual([plan.start, plan.end, plan.still], [9, 10, 10]);
  const short = normaliseRecipe({ start: 0.5, end: 9, still: 0 }, 1.2)!;
  assert.deepEqual([short.start, short.end], [0.2, 1.2]);
});

test('numbers outside the clip are clamped to it', () => {
  const plan = normaliseRecipe({ start: -3, end: 2, still: -1 }, 10)!;
  assert.deepEqual([plan.start, plan.end, plan.still], [0, 2, 0]);
  assert.equal(normaliseRecipe({ start: 0, end: 4, still: 99 }, 6.5)!.still, 6.5);
  assert.equal(normaliseRecipe({ start: 0, end: 99, still: 0 }, 6.5)!.end, 6.5);
});

test('anything not a finite number is refused, and so is a clip under a second', () => {
  for (const bad of [
    { start: NaN, end: 2, still: 0 }, { start: 0, end: Infinity, still: 0 }, { start: 0, end: 2, still: -Infinity },
    { start: '0', end: 2, still: 0 }, { start: 0, end: 2 }, { end: 2, still: 0 }, null, undefined, 4, 'x', [],
  ]) {
    assert.equal(normaliseRecipe(bad, 10), null, JSON.stringify(bad));
  }
  assert.equal(normaliseRecipe({ start: 0, end: 1, still: 0 }, 0.9), null);
  assert.equal(normaliseRecipe({ start: 0, end: 1, still: 0 }, NaN), null);
});

test('Slow: the 8 s limit counts the slowed length, so the clip gives at most 4 s', () => {
  assert.equal(SLOW, 2);
  assert.equal(maxSpan(), MAX_LOOP);
  assert.equal(maxSpan(true), 4);
  assert.equal(shownLength(2, true), 4, 'a 2 s pick shows 4.0 s');
  assert.equal(shownLength(2), 2);
  assert.equal(shownLength(maxSpan(true), true), MAX_LOOP);
  const plan = normaliseRecipe({ start: 1, end: 9, still: 0, slow: true }, 30)!;
  assert.deepEqual([plan.start, plan.end, plan.length, plan.slow], [1, 5, 4, true], 'the end comes in to fit');
  assert.equal(normaliseRecipe({ start: 1, end: 9, still: 0 }, 30)!.end, 9, 'not slow: 8 s as before');
  const two = normaliseRecipe({ start: 0, end: 2, still: 0, slow: true }, 10)!;
  assert.deepEqual([two.length, two.crossfade, two.output], [2, 0.4, 1.6], 'the crossfade is the clip’s; the pass plays twice as long');
  assert.equal(normaliseRecipe({ start: 0, end: 0.5, still: 0, slow: true }, 10)!.end, MIN_LOOP, 'the shortest is still a second of clip');
});

test('slow is kept only when true, so a recipe round-trips as it was', () => {
  const slow = normaliseRecipe({ start: 0, end: 2, still: 1, slow: true }, 10)!;
  const again = normaliseRecipe({ start: slow.start, end: slow.end, still: slow.still, slow: slow.slow }, 10)!;
  assert.deepEqual(again, slow);
  assert.equal('slow' in normaliseRecipe({ start: 0, end: 2, still: 1 }, 10)!, false);
  for (const odd of [false, 'true', 1, null]) {
    assert.equal('slow' in normaliseRecipe({ start: 0, end: 6, still: 1, slow: odd }, 10)!, false, String(odd));
    assert.equal(normaliseRecipe({ start: 0, end: 6, still: 1, slow: odd }, 10)!.end, 6, `${odd}: not slow, not shortened`);
  }
});

test('the default loop is the first four seconds, still on the first frame', () => {
  assert.deepEqual(defaultRecipe(10), { start: 0, end: 4, still: 0 });
  assert.deepEqual(defaultRecipe(2.5), { start: 0, end: 2.5, still: 0 });
});

test('a token is 16 lowercase hex characters and nothing that could reach a path', () => {
  assert.equal(isToken('0123456789abcdef'), true);
  for (const bad of [
    '0123456789ABCDEF', '0123456789abcde', '0123456789abcdef0', '../0123456789abc', '0123456789abcde/',
    '0123456789abcdeg', '', null, undefined, 1234567890123456, ['0123456789abcdef'],
  ]) {
    assert.equal(isToken(bad), false, String(bad));
  }
});
