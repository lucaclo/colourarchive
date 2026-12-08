import { test } from 'node:test';
import assert from 'node:assert/strict';
import { subjectRect } from './subject-fit.ts';
import { maskWidth } from './still-mask.ts';

/** The mask's height for a frame, as ffmpeg's scale=<w>:-2 makes it (still-mask.ts). */
const maskHeight = (cw: number, ch: number, mw: number) => Math.round((ch * mw) / cw / 2) * 2;

test('a mask of the proxy’s own size fills the brush canvas exactly', () => {
  // The maker's canvas is the proxy's size: 960 on its long edge (render.ts).
  for (const [cw, ch] of [[960, 540], [540, 960], [960, 720], [960, 960]]) {
    const mw = maskWidth(cw);
    assert.equal(mw, cw, 'never wider than the proxy');
    assert.deepEqual(subjectRect(mw, maskHeight(cw, ch, mw), cw, ch), { x: 0, y: 0, w: cw, h: ch }, `${cw}×${ch}`);
  }
});

test('a larger mask is scaled down onto the canvas', () => {
  assert.deepEqual(subjectRect(1280, 720, 960, 540), { x: 0, y: 0, w: 960, h: 540 });
});

test('a mask a pixel off the canvas’s aspect covers it, centred, never leaving an edge bare', () => {
  // An odd-height frame: the mask was rounded to even (scale=…:-2).
  const r = subjectRect(960, 540, 960, 541);
  assert.ok(r.x <= 0 && r.y <= 0, 'starts at or before the corner');
  assert.ok(r.x + r.w >= 960 && r.y + r.h >= 541, 'reaches the far corner');
  assert.ok(Math.abs(r.x) < 1 && Math.abs(r.y) < 1, 'off by under a pixel');
  assert.ok(Math.abs(r.x + r.w / 2 - 480) < 1e-9 && Math.abs(r.y + r.h / 2 - 270.5) < 1e-9, 'centred');
});

test('a point on the mask lands at the same share of the canvas', () => {
  const r = subjectRect(1280, 720, 960, 540);
  const at = (mx: number, my: number) => [r.x + (mx / 1280) * r.w, r.y + (my / 720) * r.h];
  assert.deepEqual(at(640, 360), [480, 270]);
  assert.deepEqual(at(320, 180), [240, 135]);
});

test('nothing to draw from: the whole canvas, never NaN', () => {
  assert.deepEqual(subjectRect(0, 0, 960, 540), { x: 0, y: 0, w: 960, h: 540 });
});
