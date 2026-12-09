import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coverName, gopArgs, needsFrames, parseStats, plainArgs, rateOf, SEEK_GOP, stackArgs, worthCutting } from './cover.ts';
import { canvasSize, coverRect } from '../ui/cover-motion.ts';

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

test('loops under 50 fps get their frames made; 50 and up stay', () => {
  assert.equal(needsFrames(rateOf('25/1')), true);
  assert.equal(needsFrames(rateOf('30000/1001')), true);
  assert.equal(needsFrames(rateOf('50/1')), false);
  assert.equal(needsFrames(rateOf('60')), false);
  assert.equal(Math.round(rateOf('30000/1001') * 100) / 100, 29.97);
});

test('the stack reads the picture and the raw masks; the plain one the picture alone', () => {
  const args = stackArgs('/img/a.frames.part', { width: 1920, height: 1080 }, '60/1', '/img/.a.part');
  assert.deepEqual(args.slice(args.indexOf('-f'), args.indexOf('-f') + 9), ['-f', 'rawvideo', '-pix_fmt', 'gray', '-s', '1920x1080', '-framerate', '60/1', '-i']);
  assert.ok(args.join(' ').includes('vstack=inputs=2'));
  assert.ok(args.join(' ').includes('tmedian=radius=2'));
  assert.equal(args.at(-1), '/img/.a.part');
  const plain = plainArgs('/img/a.frames.part', '/img/.b.part');
  assert.equal(plain[1], '/img/a.frames.part');
  assert.ok(!plain.join(' ').includes('vstack'));
  assert.equal(coverName('0123456789abcdef'), '0123456789abcdef-cover.mp4');
});

test('Plays as you scroll: a keyframe every 4 frames, and none extra, in both encodes; otherwise x264 picks', () => {
  assert.equal(SEEK_GOP, 4);
  assert.deepEqual(gopArgs(SEEK_GOP), ['-g', '4', '-keyint_min', '4', '-sc_threshold', '0']);
  assert.deepEqual(gopArgs(), []);
  const size = { width: 1920, height: 1080 };
  for (const args of [stackArgs('/a', size, '60/1', '/o.mp4', 4), plainArgs('/a', '/o.mp4', 4)]) {
    const g = args.indexOf('-g');
    assert.deepEqual(args.slice(g, g + 6), gopArgs(4));
    assert.ok(g > args.indexOf('libx264'), 'after the encoder');
    assert.equal(args.at(-1), '/o.mp4');
  }
  for (const args of [stackArgs('/a', size, '60/1', '/o.mp4'), plainArgs('/a', '/o.mp4')]) assert.equal(args.indexOf('-g'), -1);
});

test('coverRect shows the middle of a picture wider than its box', () => {
  assert.deepEqual(coverRect(1920, 1080, 1080, 1080), { sx: 420, sy: 0, sw: 1080, sh: 1080 });
  assert.deepEqual(coverRect(1920, 1080, 1920, 2160), { sx: 480, sy: 0, sw: 960, sh: 1080 });
  assert.deepEqual(coverRect(1000, 1000, 2000, 500), { sx: 0, sy: 375, sw: 1000, sh: 250 });
});

test('the canvases are never drawn larger than the video they show', () => {
  // A 1440 × 900 window at 2×: the video's 1728 × 1080 middle, not 2880 × 1800.
  assert.deepEqual(canvasSize(1920, 1080, 1440, 900, 2), { width: 1728, height: 1080 });
  // A phone at 2×: the video's 644 × 1080 middle, not 786 × 1318.
  assert.deepEqual(canvasSize(1920, 1080, 393, 659, 2), { width: 644, height: 1080 });
  // A small box at 1×: its own size.
  assert.deepEqual(canvasSize(1920, 1080, 800, 450, 1), { width: 800, height: 450 });
});
