import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scores, seeded, shuffled, strengths, type Choice } from './scores';

/** Picks drawn from known strengths: every pair of versions `games` times, P(a) = pa / (pa + pb). */
function synthetic(truth: Record<string, number>, games: number, seed = 7): Choice[] {
  const random = seeded(seed);
  const names = Object.keys(truth);
  const out: Choice[] = [];
  for (let i = 0; i < names.length; i++) {
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i], b = names[j];
      for (let g = 0; g < games; g++) out.push({ a, b, pick: random() < truth[a] / (truth[a] + truth[b]) ? 'a' : 'b' });
    }
  }
  return out;
}

const geoMean = (xs: number[]) => Math.exp(xs.reduce((t, x) => t + Math.log(x), 0) / xs.length);

test('recovers known strengths from many picks, scaled to a geometric mean of 1', () => {
  const raw = { A: 4, B: 2, C: 1, D: 0.5 };
  const g = geoMean(Object.values(raw));
  const s = strengths(synthetic(raw, 1500), ['A', 'B', 'C', 'D']);
  for (const [v, p] of Object.entries(raw)) {
    const want = p / g;
    assert.ok(Math.abs(s[v] / want - 1) < 0.08, `${v}: ${s[v].toFixed(3)} against ${want.toFixed(3)}`);
  }
  assert.ok(Math.abs(geoMean(Object.values(s)) - 1) < 1e-9, 'geometric mean 1');
  assert.ok(s.A > s.B && s.B > s.C && s.C > s.D, 'in order');
});

test('"Same" counts half a win to each side', () => {
  // A over B once, and Same twice: A has 2 of the 3 games, so A is twice B.
  const picks: Choice[] = [{ a: 'A', b: 'B', pick: 'a' }, { a: 'A', b: 'B', pick: 'same' }, { a: 'B', b: 'A', pick: 'same' }];
  const s = strengths(picks, ['A', 'B'], { prior: 0 });
  assert.ok(Math.abs(s.A - Math.SQRT2) < 1e-6, `A ${s.A}`);
  assert.ok(Math.abs(s.B - Math.SQRT1_2) < 1e-6, `B ${s.B}`);
  // Only "Same": the two are equal, whichever side each was on.
  const even = strengths([{ a: 'A', b: 'B', pick: 'same' }, { a: 'A', b: 'B', pick: 'same' }, { a: 'B', b: 'A', pick: 'same' }], ['A', 'B']);
  assert.ok(Math.abs(even.A - 1) < 1e-9 && Math.abs(even.B - 1) < 1e-9, JSON.stringify(even));
});

test('a version never picked, or never shown, stays finite', () => {
  const picks: Choice[] = [];
  for (let k = 0; k < 20; k++) picks.push({ a: 'A', b: 'C', pick: 'a' }, { a: 'C', b: 'B', pick: 'b' });
  for (let k = 0; k < 5; k++) picks.push({ a: 'A', b: 'B', pick: k % 2 ? 'a' : 'b' });
  const out = scores(picks, ['A', 'B', 'C', 'Unseen'], { resamples: 200 });
  for (const s of out) {
    for (const x of [s.strength, s.low, s.high]) assert.ok(Number.isFinite(x) && x > 0, `${s.version}: ${JSON.stringify(s)}`);
  }
  const by = Object.fromEntries(out.map((s) => [s.version, s]));
  assert.ok(by.C.strength < by.A.strength && by.C.strength < by.B.strength, 'never picked: below the others');
  assert.ok(by.C.strength < 1, 'never picked: below the average');
  // Never shown: only the stand-in's even game, so it sits at the average's raw scale.
  assert.ok(by.Unseen.strength > by.C.strength && by.Unseen.strength < by.A.strength);
  // With no picks at all, everything is 1.
  assert.deepEqual(scores([], ['A', 'B']), [{ version: 'A', strength: 1, low: 1, high: 1 }, { version: 'B', strength: 1, low: 1, high: 1 }]);
});

test('the interval of a clear winner leaves out 1, and holds its strength', () => {
  const picks: Choice[] = [];
  for (let k = 0; k < 30; k++) picks.push(k % 2 ? { a: 'new', b: 'today', pick: k < 28 ? 'a' : 'b' } : { a: 'today', b: 'new', pick: k < 28 ? 'b' : 'a' });
  const [fresh, today] = scores(picks, ['new', 'today'], { seed: 'r1' });
  assert.ok(fresh.low > 1, `new: ${fresh.low.toFixed(3)}–${fresh.high.toFixed(3)}`);
  assert.ok(today.high < 1, `today: ${today.low.toFixed(3)}–${today.high.toFixed(3)}`);
  for (const s of [fresh, today]) assert.ok(s.low <= s.strength && s.strength <= s.high, JSON.stringify(s));
  // A close round's intervals take in 1.
  const close = scores(synthetic({ A: 1, B: 1 }, 40), ['A', 'B']);
  for (const s of close) assert.ok(s.low < 1 && s.high > 1, JSON.stringify(s));
});

test('seeded: the same picks and seed give the same intervals', () => {
  const picks = synthetic({ A: 2, B: 1, C: 1 }, 15);
  assert.deepEqual(scores(picks, undefined, { seed: 3 }), scores(picks, undefined, { seed: 3 }));
  assert.notDeepEqual(scores(picks, undefined, { seed: 3 }), scores(picks, undefined, { seed: 4 }));
  // Versions not given: in the order the picks first name them.
  assert.deepEqual(scores(picks, undefined, { resamples: 5 }).map((s) => s.version), ['A', 'B', 'C']);
});

test('picks naming an unknown version, or one against itself, are left out', () => {
  const s = strengths([{ a: 'A', b: 'X', pick: 'a' }, { a: 'A', b: 'A', pick: 'a' }, { a: 'A', b: 'B', pick: 'same' }], ['A', 'B']);
  assert.deepEqual(Object.keys(s), ['A', 'B']);
  assert.ok(Math.abs(s.A - 1) < 1e-9 && Math.abs(s.B - 1) < 1e-9, JSON.stringify(s));
});

test('seeded random numbers and shuffles repeat, and shuffles keep every item', () => {
  const r1 = seeded('round'), r2 = seeded('round');
  const a = Array.from({ length: 5 }, r1), b = Array.from({ length: 5 }, r2);
  assert.deepEqual(a, b);
  assert.ok(a.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(a, Array.from({ length: 5 }, seeded('other')));
  const items = Array.from({ length: 30 }, (_, i) => i);
  const s = shuffled(items, seeded(9));
  assert.deepEqual(shuffled(items, seeded(9)), s);
  assert.notDeepEqual(s, items);
  assert.deepEqual([...s].sort((x, y) => x - y), items);
});
