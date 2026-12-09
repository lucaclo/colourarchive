import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coveredShare, inkShare, placeFigure, MAX_COVER, LEAD, LETTER_COVER, type Rect } from './opener-figure.ts';

const desk = { opener: { width: 1440, height: 520 }, edge: 40, tall: 0.9, wide: 0.42 };
const phone = { opener: { width: 390, height: 420 }, edge: 18, tall: 0.78, wide: 0.62 };

/** A name of `n` letters along a line, each an equal box. */
const named = (line: Rect, n: number) => ({
  lines: [line],
  letters: Array.from({ length: n }, (_, i) => ({ ...line, left: line.left + (i * line.width) / n, width: line.width / n })),
});
const boxOf = (at: { left: number; width: number; height: number }, opener: { height: number }) =>
  ({ left: at.left, top: opener.height - at.height, width: at.width, height: at.height });
const worstLetter = (letters: Rect[], fig: Rect, s?: Parameters<typeof coveredShare>[2]) => Math.max(...letters.map((l) => coveredShare([l], fig, s)));

test('a figure box covers the share of the name’s lines under it', () => {
  const lines = [{ left: 0, top: 0, width: 100, height: 10 }, { left: 0, top: 10, width: 100, height: 10 }];
  assert.equal(coveredShare(lines, { left: 50, top: 10, width: 100, height: 100 }), 0.25);
  assert.equal(coveredShare(lines, { left: 200, top: 0, width: 10, height: 10 }), 0);
  assert.equal(coveredShare([], { left: 0, top: 0, width: 10, height: 10 }), 0);
});

test('on a desk it stands in front of a long name, as tall as the room allows, every letter readable', () => {
  const name = named({ left: 40, top: 330, width: 520, height: 130 }, 11); // "Deep Yellow"
  const at = placeFigure({ ...desk, ...name, aspect: 0.6 });
  assert.equal(Math.round(at.height), 468, '90% of the opener');
  assert.equal(at.beside, false);
  assert.ok(at.covered > 0 && at.covered <= MAX_COVER, `covers ${at.covered}`);
  assert.ok(worstLetter(name.letters, boxOf(at, desk.opener)) <= LETTER_COVER, `worst letter ${at.letter}`);
});

test('a short name keeps every letter: “Red” never loses its d', () => {
  const name = named({ left: 40, top: 330, width: 200, height: 130 }, 3);
  for (const aspect of [0.4, 0.7, 1.2]) {
    const at = placeFigure({ ...desk, ...name, aspect });
    const fig = boxOf(at, desk.opener);
    assert.ok(worstLetter(name.letters, fig) <= LETTER_COVER, `aspect ${aspect}: worst letter ${worstLetter(name.letters, fig)}`);
    assert.ok(at.covered <= MAX_COVER);
  }
});

test('a letter is counted by its ink: a third of a d’s box can be all of its ascender', () => {
  // A 60 × 130 "d": a bowl on the left half, its ascender a stroke down the right edge.
  const box = { left: 100, top: 300, width: 60, height: 130 };
  const ink: number[] = [];
  for (let y = 360; y < 420; y += 2) for (let x = 104; x < 130; x += 2) ink.push(x, y, 1); // bowl
  for (let y = 302; y < 428; y += 2) for (let x = 140; x < 156; x += 2) ink.push(x, y, 1); // ascender
  const d = { ...box, ink };
  const fig = { left: 138, top: 0, width: 200, height: 520 }; // over the right third of its box
  assert.ok(coveredShare([box], fig) < 0.4, 'by its box it would pass');
  assert.ok(inkShare(d, fig) > 0.4, `by its ink it doesn't (${inkShare(d, fig).toFixed(2)})`);
  const name = { lines: [{ left: 40, top: 300, width: 120, height: 130 }], letters: [{ ...box, left: 40, ink: [] }, d] };
  const at = placeFigure({ ...desk, ...name, aspect: 0.6 });
  assert.ok(inkShare(d, boxOf(at, desk.opener)) <= LETTER_COVER, 'the placer keeps the ascender');
});

test('with its silhouette known, the figure itself (not its box) goes in front of the name', () => {
  const name = named({ left: 40, top: 330, width: 200, height: 130 }, 3);
  // Only the top row of a 4 × 4 grid is the subject: a head over empty air.
  const alpha = [1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  const box = placeFigure({ ...desk, ...name, aspect: 0.6 });
  const seen = placeFigure({ ...desk, ...name, aspect: 0.6, silhouette: { cols: 4, rows: 4, alpha } });
  assert.equal(seen.covered, 0, 'nothing of it reaches the name');
  assert.equal(seen.height, box.height);
  const solid = { cols: 4, rows: 4, alpha: new Array(16).fill(1) };
  assert.equal(coveredShare(name.lines, { left: 140, top: 0, width: 200, height: 520 }, solid), 0.5, 'a solid silhouette is its box');
});

test('the name’s first letters stay clear', () => {
  const name = named({ left: 100, top: 150, width: 190, height: 80 }, 5); // "Camel", centred on a phone
  const at = placeFigure({ ...phone, ...name, aspect: 0.45 });
  const lead = { ...name.lines[0], width: name.lines[0].width * LEAD };
  const fig = boxOf(at, phone.opener);
  assert.ok(coveredShare([lead], fig) <= 0.1);
  assert.ok(worstLetter(name.letters, fig) <= LETTER_COVER, '“el” stay');
});

test('where no place in front keeps every letter, it’s drawn smaller, then stands beside the name', () => {
  // A wide name filling a phone: in front of it, any figure would hide a letter.
  const name = named({ left: 30, top: 120, width: 330, height: 260 }, 4);
  const at = placeFigure({ ...phone, ...name, aspect: 0.5 });
  assert.equal(at.beside, true);
  assert.equal(at.letter, 0);
  const fig = boxOf(at, phone.opener);
  assert.ok(worstLetter(name.letters, fig) === 0 || at.hidden, 'touching, not over it');
  // A short name with room to its right, and a figure too wide to go in front: it stands there, touching.
  const short = named({ left: 30, top: 150, width: 190, height: 260 }, 2);
  const right = placeFigure({ ...phone, ...short, aspect: 0.9 });
  assert.equal(right.beside, true);
  assert.equal(Math.round(right.left), 220);
  assert.equal(Math.round(right.width), 390 - 18 - 220, 'as large as fits there');
});

test('on a phone, a two-line name keeps every letter and the figure stays inside', () => {
  const l1 = named({ left: 20, top: 120, width: 350, height: 74 }, 4);
  const l2 = named({ left: 40, top: 194, width: 310, height: 74 }, 6);
  const room = { ...phone, lines: [...l1.lines, ...l2.lines], letters: [...l1.letters, ...l2.letters], aspect: 0.7 };
  const at = placeFigure(room);
  const fig = boxOf(at, phone.opener);
  assert.ok(at.hidden || worstLetter(room.letters, fig) <= LETTER_COVER);
  assert.ok(at.left >= 0 && at.left + at.width <= 390 + 0.5, 'inside the opener');
});
