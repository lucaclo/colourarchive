import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frameSplitter, judge, keepPieces, MAX_MOTION, measureSize } from './stillness.ts';

const W = 40;
const H = 20;

/** A stacked frame: the picture (flat gray `bg`, `paint` on top) over a mask of `on`. */
function frame(on: (x: number, y: number) => boolean, paint: (x: number, y: number) => number | null = () => null, bg = 40): Uint8Array {
  const f = new Uint8Array(W * H * 2);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      f[y * W + x] = paint(x, y) ?? bg;
      f[W * H + y * W + x] = on(x, y) ? 255 : 0;
    }
  }
  return f;
}
const box = (x0: number, x1: number, y0: number, y1: number) => (x: number, y: number) => x >= x0 && x < x1 && y >= y0 && y < y1;

test('a subject standing still, its outline flickering, is still, and its steady part is solid', () => {
  // A building on the right; every third frame Vision also lifts a wing on the left.
  const frames = Array.from({ length: 60 }, (_, k) => frame((x, y) => box(24, 40, 2, 20)(x, y) || (k % 3 === 0 && box(0, 10, 8, 20)(x, y)), (x) => (x >= 24 ? 120 : null)));
  const s = judge(frames, W, H, 60);
  assert.equal(s.still, true);
  assert.ok(s.motion < 1, `motion ${s.motion}`);
  assert.ok(s.solid, 'a solid subject');
  assert.equal(s.solid![5 * W + 30], 255, 'the building is in it');
  assert.equal(s.solid![15 * W + 3], 0, 'the flickering wing is not');
});

test('a subject crossing the frame moves', () => {
  // A bright tram, 10 px wide, crossing from left to right.
  const frames = Array.from({ length: 60 }, (_, k) => {
    const at = Math.floor((k / 60) * 30);
    const tram = box(at, at + 10, 4, 18);
    return frame(tram, (x, y) => (tram(x, y) ? 220 : null));
  });
  const s = judge(frames, W, H, 60);
  assert.equal(s.still, false);
  assert.ok(s.motion > MAX_MOTION, `motion ${s.motion}`);
  assert.equal(s.solid, null, 'nothing steady to slide behind');
});

test('no subject at all: not still, no solid', () => {
  const s = judge(Array.from({ length: 10 }, () => frame(() => false)), W, H, 30);
  assert.deepEqual([s.still, s.solid], [false, null]);
});

test('specks never make a solid subject', () => {
  const specks = (x: number, y: number) => (x * 7 + y * 3) % 23 === 0;
  const s = judge(Array.from({ length: 20 }, () => frame(specks)), W, H, 30);
  assert.equal(s.solid, null);
});

test('keepPieces keeps the big pieces only', () => {
  const on = new Uint8Array(W * H);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) on[y * W + x] = 1; // 25 px
  on[10 * W + 30] = 1; // a speck
  const kept = keepPieces(on, W, H, 4);
  assert.equal(kept[0], 255);
  assert.equal(kept[10 * W + 30], 0);
});

test('measureSize: 256 wide and an even height, never enlarged', () => {
  assert.deepEqual(measureSize(1920, 1080), { width: 256, height: 144 });
  assert.deepEqual(measureSize(960, 1706), { width: 256, height: 454 });
  assert.deepEqual(measureSize(100, 50), { width: 100, height: 50 });
});

test('frameSplitter cuts a stream into whole frames, across chunks', () => {
  const got: number[][] = [];
  const take = frameSplitter(3, (f) => got.push([...f]));
  take(Buffer.from([1, 2]));
  take(Buffer.from([3, 4, 5, 6, 7]));
  assert.deepEqual(got, [[1, 2, 3], [4, 5, 6]]);
});
