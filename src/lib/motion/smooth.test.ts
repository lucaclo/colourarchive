import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-smooth-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { LOOP_FPS, canMakeFrames, needsSmoothing, slowArgs, smoothInPlace, smoothInto } = await import('./smooth.ts');
const { needsFrames, plainArgs } = await import('./cover.ts');
const { ffmpeg, ffmpegOut, ffprobe, hasFfmpeg } = await import('./ffmpeg.ts');
after(() => fs.rm(root, { recursive: true, force: true }));

const loops = [{ width: 960, mp4: '/img/a-loop-960.mp4' }, { width: 1920, mp4: '/img/a-loop-1920.mp4' }];

test('which loops need frames: under 50 fps', () => {
  for (const fps of [24, 25, 29.97, 30, 48]) assert.equal(needsFrames(fps), true, `${fps}`);
  for (const fps of [50, 59.94, 60]) assert.equal(needsFrames(fps), false, `${fps}`);
  assert.equal(LOOP_FPS, 60);
});

test('the redo rule: loops under 50 fps, or made before their rate was kept', () => {
  assert.equal(needsSmoothing({ loops, fps: 30 }), true);
  assert.equal(needsSmoothing({ loops, fps: 24 }), true);
  assert.equal(needsSmoothing({ loops }), true, 'made before: at the clip’s rate, 30 at most');
  assert.equal(needsSmoothing({ loops, fps: 60 }), false);
  assert.equal(needsSmoothing({ loops, fps: 50 }), false, 'already smooth enough');
  assert.equal(needsSmoothing({ loops: [] }), false, 'no loops');
  assert.equal(needsSmoothing(undefined), false, 'not a moving photo');
});

test('the slow encode is the plain one, played twice as long at the rate given', () => {
  const plain = plainArgs('in.mp4', 'out.mp4');
  const slow = slowArgs('in.mp4', 'out.mp4', 60);
  const vf = plain.indexOf('-vf') + 1;
  assert.equal(slow[vf], `setpts=2*PTS,${plain[vf]}`);
  assert.deepEqual(slow.slice(-3), ['-r', '60', 'out.mp4']);
  assert.deepEqual([...slow.slice(0, vf), ...slow.slice(vf + 1, -3)], [...plain.slice(0, vf), ...plain.slice(vf + 1, -1)], 'the same x264 and BT.709 tags');
  assert.deepEqual(slowArgs('in.mp4', 'out.mp4', 12.5).slice(-3), ['-r', '12.5', 'out.mp4']);
});

test('smoothing gives up without touching anything when a file isn’t a video', async () => {
  const file = path.join(root, 'not-a-video.mp4');
  await fs.writeFile(file, 'new 960');
  assert.equal(await smoothInto([file]), null);
  assert.equal(await smoothInto([]), null);
  assert.deepEqual(await fs.readdir(root), ['not-a-video.mp4'], 'nothing left behind');
});

test('a loop already at 60 fps is left as it is', { skip: !(await hasFfmpeg()) && 'ffmpeg not found' }, async () => {
  const file = path.join(root, 'sixty.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=60:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  assert.deepEqual(await smoothInto([file]), { fps: 60, outs: [] });
});

test('a 30 fps loop comes back at 60/1 with twice the frames, where macOS can', {
  skip: (process.platform !== 'darwin' || !(await hasFfmpeg())) && 'needs macOS and ffmpeg',
}, async () => {
  const file = path.join(root, 'thirty.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  const made = await smoothInto([file]);
  if (!made) return; // macOS older than 15.4, or no Command Line Tools: kept at its rate
  assert.equal(made.fps, 60);
  assert.equal(made.outs.length, 1);
  assert.match(path.basename(made.outs[0]), /^\.thirty\.mp4\.smooth\.[0-9a-f]{8}\.part\.mp4$/);
  const probe = (await ffprobe(['-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=r_frame_rate,nb_read_frames,color_primaries', '-of', 'csv=p=0', made.outs[0]])).trim();
  assert.equal(probe, 'bt709,60/1,120', 'the last frame joined to the first: 60 frames for each second, none extra');
  await fs.rm(made.outs[0]);
});

test('slow: a 1.6 s loop at 30 fps comes back at 60/1, 3.2 s, twice the frames of a plain one, none repeated', {
  skip: (process.platform !== 'darwin' || !(await hasFfmpeg())) && 'needs macOS and ffmpeg',
}, async () => {
  if (!(await canMakeFrames())) return; // macOS older than 15.4, or no Command Line Tools
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-slow-'));
  after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'slow.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=1.6', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  const made = await smoothInto([file], true);
  assert.ok(made);
  assert.equal(made.fps, 60);
  assert.match(path.basename(made.outs[0]), /^\.slow\.mp4\.slow\.[0-9a-f]{8}\.part\.mp4$/);
  const probe = (await ffprobe(['-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=r_frame_rate,nb_read_frames,duration,color_primaries', '-of', 'csv=p=0', made.outs[0]])).trim();
  assert.equal(probe, 'bt709,60/1,3.200000,192', '48 frames of clip, 4 for each: twice the 96 of a plain one');
  const hashes = (await ffmpegOut(['-i', made.outs[0], '-f', 'framemd5', '-'])).toString().split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').pop()!.trim());
  assert.equal(hashes.length, 192);
  assert.equal(new Set(hashes).size, 192, 'no frame repeated');
  await fs.rm(made.outs[0]);
});

test('slow without macOS’s frames: each loop at half its own rate, all in place', {
  skip: !(await hasFfmpeg()) && 'ffmpeg not found',
}, async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-slow-own-'));
  after(() => fs.rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'slow-own.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=1', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
  process.env.COVER_HELPER = path.join(dir, 'no-such-helper');
  try {
    assert.equal(await smoothInPlace([file], true), 15);
  } finally {
    delete process.env.COVER_HELPER;
  }
  const probe = (await ffprobe(['-select_streams', 'v:0', '-count_frames', '-show_entries', 'stream=r_frame_rate,nb_read_frames,duration', '-of', 'csv=p=0', file])).trim();
  assert.equal(probe, '15/1,2.000000,30');
  assert.deepEqual(await fs.readdir(dir), ['slow-own.mp4'], 'nothing left behind');
});
