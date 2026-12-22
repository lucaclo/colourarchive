import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseSwatches } from './grade';
import {
  addColour, amountOf, DEFAULT_OWN, loadOwn, MAX_COLOURS, MIN_AMOUNT, OWN_KEY, readSwatches,
  removeColour, saveOwn, setAmount, setHex, writeSwatches,
} from './own';

const sum = (l: { share: number }[]) => l.reduce((t, s) => t + s.share, 0);
const close = (a: number, b: number, tol = 1e-9) => Math.abs(a - b) <= tol;

describe('recolour: your own colours', () => {
  it('reads the bar’s string to shares that sum to 1, dropping anything malformed', () => {
    const l = readSwatches('#AABBCC:2, #112233:1,nothex:3,#445566:0,#778899');
    assert.deepEqual(l.map((s) => s.hex), ['#aabbcc', '#112233']);
    assert.ok(close(l[0].share, 2 / 3) && close(sum(l), 1));
  });

  it('writes a string the grade and the Mac read back the same', () => {
    const l = readSwatches(DEFAULT_OWN);
    const back = parseSwatches(writeSwatches(l));
    assert.equal(back.length, l.length);
    assert.ok(close(sum(back), 1, 0.005));
  });

  it('gives one colour the percent asked, the others keeping their proportions', () => {
    const l = setAmount(readSwatches('#111111:0.5,#222222:0.3,#333333:0.2'), 0, 20);
    assert.equal(amountOf(l, 0), 20);
    assert.ok(close(l[1].share / l[2].share, 1.5));
    assert.ok(close(sum(l), 1));
  });

  it('keeps every colour at least MIN_AMOUNT, and a lone one at all of it', () => {
    const l = setAmount(readSwatches('#111111:0.5,#222222:0.5'), 0, 100);
    assert.equal(amountOf(l, 1), MIN_AMOUNT);
    // A small one isn't squeezed under the least by the others' proportions.
    const three = setAmount(readSwatches('#111111:0.5,#888888:0.48,#eeeeee:0.02'), 0, 96);
    assert.deepEqual(three.map((_, j) => amountOf(three, j)), [96, 2, 2]);
    assert.ok(close(sum(three), 1));
    const four = setAmount(readSwatches('#111111:0.4,#222222:0.3,#333333:0.29,#444444:0.01'), 1, 50);
    assert.equal(amountOf(four, 1), 50);
    assert.ok(four.every((s) => s.share >= MIN_AMOUNT / 100 - 1e-9) && close(sum(four), 1));
    assert.ok(close(four[0].share / four[2].share, 0.4 / 0.29), 'the rest keep their proportions');
    const one = setAmount(readSwatches('#111111:1'), 0, 30);
    assert.equal(amountOf(one, 0), 100);
  });

  it('adds the complement after the chosen colour, with an even share, up to the most', () => {
    const r = addColour(readSwatches('#2f6468:0.5,#d0874a:0.5'), 0);
    assert.ok(r);
    assert.equal(r.at, 1);
    assert.equal(r.list.length, 3);
    assert.notEqual(r.list[1].hex, '#2f6468');
    assert.ok(close(r.list[1].share, 1 / 3) && close(sum(r.list), 1));
    let full = readSwatches('#111111:1');
    for (let i = 1; i < MAX_COLOURS; i++) full = addColour(full, 0)!.list;
    assert.equal(full.length, MAX_COLOURS);
    assert.equal(addColour(full, 0), null);
  });

  it('adds a light or a dark grey to a grey, which has no complement', () => {
    assert.equal(addColour(readSwatches('#f0f0f0:1'), 0)!.list[1].hex, '#3a3a3a');
    assert.equal(addColour(readSwatches('#101010:1'), 0)!.list[1].hex, '#d8d2c4');
  });

  it('removes a colour, the others sharing its part, but never the last one', () => {
    const l = removeColour(readSwatches('#111111:0.5,#222222:0.25,#333333:0.25'), 0);
    assert.deepEqual(l.map((s) => s.hex), ['#222222', '#333333']);
    assert.ok(close(l[0].share, 0.5));
    assert.equal(removeColour(readSwatches('#111111:1'), 0).length, 1);
  });

  it('changes a colour only to a hex colour', () => {
    const l = readSwatches('#111111:1');
    assert.equal(setHex(l, 0, '#ABCDEF')[0].hex, '#abcdef');
    assert.equal(setHex(l, 0, 'red')[0].hex, '#111111');
  });

  it('keeps your last palette in the browser, and starts from the default without one', () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    assert.equal(writeSwatches(loadOwn(store)), writeSwatches(readSwatches(DEFAULT_OWN)));
    saveOwn(store, readSwatches('#abcdef:1'));
    assert.equal(m.get(OWN_KEY), '#abcdef:1');
    assert.deepEqual(loadOwn(store).map((s) => s.hex), ['#abcdef']);
    const broken = { getItem: () => { throw new Error('off'); }, setItem: () => { throw new Error('off'); } };
    assert.equal(loadOwn(broken).length, readSwatches(DEFAULT_OWN).length);
    saveOwn(broken, readSwatches('#abcdef:1'));
  });
});
