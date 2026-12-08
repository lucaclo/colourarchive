import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverRect } from './cover-motion.ts';
import { HIDDEN, SHOWN, START, countWords, coveredShare, nextSwap, toVideo, type SwapState } from './title-swap.ts';

/** A w × h RGBA mask, red 255 where `on(x, y)`. */
function mask(w: number, h: number, on: (x: number, y: number) => boolean): Uint8ClampedArray {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d[(y * w + x) * 4] = on(x, y) ? 255 : 0;
  return d;
}

const close = (a: number, b: number, msg?: string) => assert.ok(Math.abs(a - b) < 1e-9, `${msg ?? ''} ${a} ≠ ${b}`);

test('the share of a box the subject covers', () => {
  const left = mask(10, 4, (x) => x < 5);
  close(coveredShare(left, 10, 4, { x0: 0, y0: 0, x1: 10, y1: 4 }), 0.5, 'half the mask');
  close(coveredShare(left, 10, 4, { x0: 0, y0: 0, x1: 5, y1: 4 }), 1, 'all of the left half');
  close(coveredShare(left, 10, 4, { x0: 5, y0: 1, x1: 9, y1: 3 }), 0, 'none of the right');
  // Edge pixels count by the part inside: 4.5 → 5.5 is half on, half off.
  close(coveredShare(left, 10, 4, { x0: 4.5, y0: 0, x1: 5.5, y1: 4 }), 0.5, 'a fractional edge');
  close(coveredShare(left, 10, 4, { x0: 2.25, y0: 0.5, x1: 6.25, y1: 1.5 }), 2.75 / 4, 'fractional both ways');
  // Off the mask counts as uncovered.
  close(coveredShare(left, 10, 4, { x0: -5, y0: 0, x1: 5, y1: 4 }), 0.5, 'half off the mask');
  assert.equal(coveredShare(left, 10, 4, { x0: 3, y0: 1, x1: 3, y1: 2 }), 0, 'an empty box');
});

test('soft mask values count as the subject layer shows them', () => {
  const d = new Uint8ClampedArray([10, 0, 0, 255, 128, 0, 0, 255, 250, 0, 0, 255]);
  close(coveredShare(d, 1, 3, { x0: 0, y0: 0, x1: 1, y1: 1 }), 0, 'under the edge: none');
  close(coveredShare(d, 1, 3, { x0: 0, y0: 2, x1: 1, y1: 3 }), 1, 'over the edge: all');
  const mid = coveredShare(d, 1, 3, { x0: 0, y0: 1, x1: 1, y1: 2 });
  assert.ok(mid > 0.45 && mid < 0.55, `halfway: ${mid}`);
});

test('a box in the cover lands where object-fit: cover shows it in the video', () => {
  // A 1920 × 1080 video on a 1440 × 900 cover: scaled to 900 high, its sides cropped.
  const r = coverRect(1920, 1080, 1440, 900);
  const whole = toVideo({ x0: 0, y0: 0, x1: 1440, y1: 900 }, r, 1440, 900);
  close(whole.x0, r.sx);
  close(whole.x1, r.sx + r.sw);
  close(whole.y0, 0);
  close(whole.y1, 1080);
  const mid = toVideo({ x0: 620, y0: 400, x1: 820, y1: 500 }, r, 1440, 900);
  close(mid.x0 + mid.x1, 1920, 'centred across');
  close(mid.y0 + mid.y1, 1080, 'centred down');
  close(mid.x1 - mid.x0, 200 * (1080 / 900), 'scaled by the cover');
  // A phone: the middle of the video only.
  const p = coverRect(1920, 1080, 390, 844);
  const all = toVideo({ x0: 0, y0: 0, x1: 390, y1: 844 }, p, 390, 844);
  close(all.x1 - all.x0, p.sw);
  close(all.y1 - all.y0, 1080);

  // Mapped into a 96-wide mask of the video, the title box's share.
  const w = 96, h = 54, k = w / 1920;
  const band = mask(w, h, (_, y) => y >= 20 && y < 34);
  const t = toVideo({ x0: 300, y0: 400, x1: 1140, y1: 500 }, r, 1440, 900);
  const inMask = { x0: t.x0 * k, y0: t.y0 * k, x1: t.x1 * k, y1: t.y1 * k };
  close(coveredShare(band, w, h, inMask), 1, 'a band across the middle hides it');
});

const run = (shares: number[], from: SwapState = START) => {
  let s = from;
  let swaps = 0;
  const alts: boolean[] = [];
  for (const share of shares) {
    const next = nextSwap(s, share);
    if (next.alt !== s.alt) swaps++;
    s = next;
    alts.push(s.alt);
  }
  return { swaps, alts, state: s };
};

test('the words change on the way into each pass, and only then', () => {
  // Starting hidden: not until the title has been seen.
  assert.equal(run([1, 1, 1]).swaps, 0, 'hidden from the start: no swap');
  const twice = run([0, 0.95, 0.2, 1]);
  assert.equal(twice.swaps, 2, 'seen, hidden, seen, hidden: two swaps');
  assert.deepEqual(twice.alts, [false, true, true, false], 'the other words, then the title again');
  assert.equal(run([0, HIDDEN]).swaps, 1, 'exactly at the line counts as hidden');
  assert.equal(run([0, HIDDEN - 0.001]).swaps, 0, 'just short of it does not');
});

test('jitter around the line does not flicker', () => {
  const jitter = run([0, 0.89, 0.91, 0.89, 0.91, 0.88, 0.92, 0.9, 0.85, 0.95]);
  assert.equal(jitter.swaps, 1, 'one pass, one swap');
  // Halfway out and back in is still the same pass.
  assert.equal(run([0, 0.95, SHOWN + 0.05, 0.95]).swaps, 1);
  // Out past SHOWN ends it: the next one swaps back.
  assert.equal(run([0, 0.95, SHOWN - 0.05, 0.95]).swaps, 2);
});

test('the swapped words are the photo count alone', () => {
  assert.equal(countWords('119 photographs · 8 chapters'), '119 photographs');
  assert.equal(countWords(' 1 photograph '), '1 photograph');
});
