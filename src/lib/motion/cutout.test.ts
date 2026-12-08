import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cutoutName, parseStats, stackArgs, worthCutting } from './cutout.ts';
import { coverRect } from '../ui/cover-motion.ts';

test('a cut-out is worth it with a subject most of the time that is not the whole picture', () => {
  assert.equal(worthCutting({ frames: 120, subject: 72, coverage: 0.21 }), true);
  assert.equal(worthCutting({ frames: 120, subject: 40, coverage: 0.21 }), false, 'subject in a third of the frames');
  assert.equal(worthCutting({ frames: 120, subject: 120, coverage: 0.89 }), false, 'a facade that fills the frame');
  assert.equal(worthCutting({ frames: 120, subject: 120, coverage: 0.004 }), false, 'a speck');
  assert.equal(worthCutting({ frames: 0, subject: 0, coverage: 0 }), false);
});

test('the helper’s counts come from its last stderr line', () => {
  assert.deepEqual(parseStats('warning\n{"frames":3,"subject":2,"coverage":0.25}\n'), { frames: 3, subject: 2, coverage: 0.25 });
  assert.equal(parseStats('read stopped: ?'), null);
  assert.equal(parseStats('{"frames":3}'), null);
});

test('the stack reads the loop and the raw masks, and writes a tagged mp4', () => {
  const args = stackArgs('/img/a-loop-1920.mp4', { width: 1920, height: 1080 }, '30/1', '/img/.a.part');
  assert.deepEqual(args.slice(args.indexOf('-f'), args.indexOf('-f') + 9), ['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '1920x1080', '-framerate', '30/1', '-i']);
  assert.ok(args.join(' ').includes('vstack=inputs=2'));
  assert.ok(args.join(' ').includes('tmedian=radius=2'));
  assert.equal(args.at(-1), '/img/.a.part');
  assert.equal(cutoutName('0123456789abcdef'), '0123456789abcdef-cutout.mp4');
});

test('coverRect shows the middle of a picture wider than its box', () => {
  assert.deepEqual(coverRect(1920, 1080, 1080, 1080), { sx: 420, sy: 0, sw: 1080, sh: 1080 });
  assert.deepEqual(coverRect(1920, 1080, 1920, 2160), { sx: 480, sy: 0, sw: 960, sh: 1080 });
  assert.deepEqual(coverRect(1000, 1000, 2000, 500), { sx: 0, sy: 375, sw: 1000, sh: 250 });
});
