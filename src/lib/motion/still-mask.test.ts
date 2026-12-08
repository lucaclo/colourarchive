import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverMaskName, maskWidth, oneFrameArgs, pngArgs, stillWorthCutting, STILL_MASK_WIDTH } from './still-mask.ts';

test('a still cover’s mask sits beside its AVIFs as <id>-cover-mask.png', () => {
  assert.equal(coverMaskName('752d5f56cf747c6f'), '752d5f56cf747c6f-cover-mask.png');
});

test('a still is cut out on the moving cover’s rule, on one frame', () => {
  assert.equal(stillWorthCutting({ frames: 1, subject: 1, coverage: 0.03 }), true, 'a figure');
  assert.equal(stillWorthCutting({ frames: 1, subject: 0, coverage: 0 }), false, 'nothing found');
  assert.equal(stillWorthCutting({ frames: 1, subject: 1, coverage: 0.7 }), false, 'a facade');
  assert.equal(stillWorthCutting({ frames: 1, subject: 1, coverage: 0.005 }), false, 'a speck');
});

test('the mask is even, at most STILL_MASK_WIDTH, never wider than the picture', () => {
  assert.equal(maskWidth(6000), STILL_MASK_WIDTH);
  assert.equal(maskWidth(1099), 1098);
  assert.equal(maskWidth(0), STILL_MASK_WIDTH);
  assert.equal(maskWidth(800, 401), 400);
});

test('a clip’s frame is taken at its time; a picture has no seek', () => {
  const clip = oneFrameArgs('in.mov', 960, 'f.mp4', 2.5);
  assert.deepEqual(clip.slice(0, 4), ['-ss', '2.5', '-i', 'in.mov']);
  assert.equal(oneFrameArgs('in.jpg', 960, 'f.mp4').includes('-ss'), false);
  assert.ok(oneFrameArgs('in.jpg', 960, 'f.mp4').includes('scale=960:-2:flags=lanczos,format=yuv420p'));
});

test('the PNG is white with the mask as its alpha', () => {
  const a = pngArgs(640, 428, 'm.png');
  assert.ok(a.includes('640x428'));
  assert.ok(a.includes('[1:v][0:v]alphamerge,format=rgba[v]'));
  assert.equal(a[a.length - 1], 'm.png');
});
