import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normaliseRecipe, defaultRecipe, crossfadeFor, isToken, MIN_LOOP, MAX_LOOP } from './recipe.ts';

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
