import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PRINT_PX, PRINT_MM, LIFT_MAX, liftWidth, printWidth, trimBox, erodeAlpha, tightenAlpha, decontaminate, cleanEdge, coverage, erodeRadius } from './cutout';

/** A w × h alpha with a filled disc of radius r at (cx, cy), soft over `soft` px at its edge. */
function disc(w: number, h: number, cx: number, cy: number, r: number, soft = 0): Uint8Array {
  const a = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - cx, y - cy);
    a[y * w + x] = d <= r ? 255 : soft && d <= r + soft ? Math.round(255 * (1 - (d - r) / soft)) : 0;
  }
  return a;
}
/** Pixels at or above `t`. */
const count = (a: Uint8Array, t = 128) => a.reduce((n, v) => n + (v >= t ? 1 : 0), 0);

describe('print size', () => {
  it('is a joined spread on A3 at 300 dpi', () => {
    assert.equal(PRINT_MM, 210);
    assert.equal(PRINT_PX, 2480);
  });

  it('lifts wide enough for the subject alone to print at 300 dpi', () => {
    // A subject the whole width of a big photo: the print size.
    assert.equal(liftWidth(6000, 1), 2480);
    // A subject 62% of the width: 4000, so the subject is 2480 on its own.
    assert.equal(liftWidth(6000, 0.62), 4000);
    // Half the width would want 4960: past what the helper reads.
    assert.equal(liftWidth(6000, 0.5), LIFT_MAX);
  });

  it('never past the photo’s own pixels, nor the helper’s limit, and even', () => {
    assert.equal(liftWidth(2000, 0.3), 2000);
    assert.equal(liftWidth(1999, 0.3), 1998);
    assert.equal(liftWidth(9000, 0.1), LIFT_MAX);
    assert.equal(liftWidth(9000, 0), LIFT_MAX);
    assert.equal(liftWidth(3, 1), 2);
  });

  it('a trimmed cut-out keeps its pixels up to its print size', () => {
    assert.equal(printWidth(900), 900);
    assert.equal(printWidth(3100), PRINT_PX);
  });
});

describe('trim box', () => {
  it('hugs the subject with a margin', () => {
    const a = disc(200, 100, 60, 50, 20);
    const b = trimBox(a, 200, 100, 16, 0.05, 4)!;
    // The disc spans 40..80 × 30..70 (41 px); 5% of 41 is 2, so the floor of 4 px applies.
    assert.deepEqual(b, { x: 36, y: 26, w: 49, h: 49 });
  });

  it('stays inside the picture', () => {
    const a = disc(100, 100, 2, 97, 10);
    const b = trimBox(a, 100, 100)!;
    assert.equal(b.x, 0);
    assert.equal(b.y + b.h, 100);
  });

  it('is null with no subject', () => {
    assert.equal(trimBox(new Uint8Array(50 * 40), 50, 40), null);
    assert.equal(trimBox(new Uint8Array(50 * 40).fill(10), 50, 40), null);
  });

  it('coverage is the alpha’s share of the picture', () => {
    assert.equal(coverage(new Uint8Array(100)), 0);
    assert.equal(coverage(new Uint8Array(100).fill(255)), 1);
    assert.ok(Math.abs(coverage(disc(100, 100, 50, 50, 20)) - (Math.PI * 400) / 10000) < 0.01);
  });
});

describe('edge clean-up', () => {
  it('erosion pulls a disc in by its radius, and leaves the middle solid', () => {
    const w = 80, h = 80;
    const a = disc(w, h, 40, 40, 20);
    for (const r of [1, 2]) {
      const e = erodeAlpha(a, w, h, r);
      // Area of a disc of radius 20 - r, within a pixel's ring.
      const want = Math.PI * (20 - r) ** 2;
      assert.ok(Math.abs(count(e) - want) < 2 * Math.PI * 20, `radius ${r}: ${count(e)} vs ${want.toFixed(0)}`);
      assert.ok(count(e) < count(a));
      assert.equal(e[40 * w + 40], 255);
      assert.equal(e[40 * w + 40 + 20], 0, 'the old edge is gone');
    }
    assert.deepEqual(erodeAlpha(a, w, h, 0), a);
  });

  it('a subject cut by the frame keeps its straight edge', () => {
    const w = 40, h = 40;
    const a = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < 20; x++) a[y * w + x] = 255;
    const e = erodeAlpha(a, w, h, 2);
    assert.equal(e[20 * w + 0], 255, 'the frame edge stays');
    assert.equal(e[0 * w + 5], 255, 'the top edge stays');
    assert.equal(e[20 * w + 18], 0, 'the inner edge comes in');
  });

  it('a pale half-clear fringe drops out', () => {
    const w = 60, h = 60;
    // A solid disc with a 3 px fringe from a bright background.
    const raw = disc(w, h, 30, 30, 15, 3);
    const out = tightenAlpha(erodeAlpha(raw, w, h, 1));
    for (let i = 0; i < raw.length; i++) {
      if (raw[i] > 0 && raw[i] < 160) assert.ok(out[i] < 40, `fringe pixel ${i}: ${raw[i]} → ${out[i]}`);
    }
    assert.equal(out[30 * w + 30], 255);
  });

  it('erodes at two pixels for a print-size cut-out, one for a small one', () => {
    assert.equal(erodeRadius(2480), 2);
    assert.equal(erodeRadius(800), 1);
  });

  it('takes the background out of the soft edge', () => {
    const w = 40, h = 20;
    // Left half a red subject, right half white background, a soft column between.
    const alpha = new Uint8Array(w * h);
    const rgba = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const a = x < 18 ? 1 : x === 18 ? 0.5 : x === 19 ? 0.25 : 0;
      const i = y * w + x;
      alpha[i] = Math.round(a * 255);
      // C = aF + (1 - a)B, F = (200, 30, 30), B = white.
      rgba[i * 4] = Math.round(a * 200 + (1 - a) * 255);
      rgba[i * 4 + 1] = Math.round(a * 30 + (1 - a) * 255);
      rgba[i * 4 + 2] = Math.round(a * 30 + (1 - a) * 255);
      rgba[i * 4 + 3] = 255;
    }
    decontaminate(rgba, alpha, w, h);
    for (const x of [18, 19]) {
      const i = (10 * w + x) * 4;
      assert.ok(Math.abs(rgba[i] - 200) <= 6 && rgba[i + 1] <= 40 && rgba[i + 2] <= 40, `x ${x}: ${rgba[i]}, ${rgba[i + 1]}, ${rgba[i + 2]}`);
    }
    // The solid subject is untouched.
    assert.deepEqual([...rgba.slice((10 * w + 5) * 4, (10 * w + 5) * 4 + 3)], [200, 30, 30]);
  });

  it('cleanEdge writes the finished alpha into the picture', () => {
    const w = 30, h = 30;
    const raw = disc(w, h, 15, 15, 8, 2);
    const rgba = new Uint8Array(w * h * 4).fill(255);
    const alpha = cleanEdge(rgba, raw, w, h);
    for (let i = 0; i < alpha.length; i++) assert.equal(rgba[i * 4 + 3], alpha[i]);
    assert.equal(alpha[0], 0);
    assert.equal(alpha[15 * w + 15], 255);
  });
});
