import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { ffmpeg, ffmpegOut, hasFfmpeg } from './ffmpeg.ts';
import { probeClip, type Probe } from './probe.ts';
import { normaliseRecipe } from './recipe.ts';
import { expectedLoopTags, loopName } from './loops.ts';
import {
  outputFps, fullSize, sizeAt, fitLongEdge, decodeChain, seekTime, proxyArgs, stillArgs, loopArgs, loopFrames,
  renderLoop, renderStill, PQ_MESSAGE,
} from './render.ts';

const probe = (over: Partial<Probe> = {}): Probe => ({
  duration: 6, width: 1920, height: 1080, fps: 30, hdr: null,
  capturedAt: null, offset: null, make: null, model: null, location: null, ...over,
});
/** The value after a flag in an argument list. */
const arg = (args: string[], flag: string, from = 0) => args[args.indexOf(flag, from) + 1];

test('every output runs at the clip’s own rate up to 30, or half a faster one, so nothing judders', () => {
  assert.equal(outputFps(30), 30);
  assert.equal(outputFps(29.97), 30);
  assert.equal(outputFps(1800 / 61), 30, 'a variable iPhone rate');
  assert.equal(outputFps(30.5), 30);
  assert.equal(outputFps(25), 25);
  assert.equal(outputFps(24), 24);
  assert.equal(outputFps(24000 / 1001), 23.976);
  assert.equal(outputFps(10), 10);
  assert.equal(outputFps(60), 30);
  assert.equal(outputFps(60000 / 1001), 30);
  assert.equal(outputFps(50), 25, '50p keeps every other frame');
  assert.equal(outputFps(48), 24);
  assert.equal(outputFps(48000 / 1001), 23.976);
  assert.equal(outputFps(120), 30, 'half is still too fast');
  assert.equal(outputFps(0), 30);
  assert.equal(outputFps(NaN), 30);
});

test('sizes are even, keep the aspect and never grow', () => {
  assert.deepEqual(fullSize({ width: 1081, height: 1921 }), { width: 1080, height: 1920 });
  assert.deepEqual(sizeAt({ width: 3840, height: 2160 }, 1920), { width: 1920, height: 1080 });
  assert.deepEqual(sizeAt({ width: 1080, height: 1920 }, 960), { width: 960, height: 1706 });
  assert.deepEqual(sizeAt({ width: 640, height: 480 }, 960), { width: 640, height: 480 });
  assert.deepEqual(fitLongEdge({ width: 3840, height: 2160 }, 960), { width: 960, height: 540 });
  assert.deepEqual(fitLongEdge({ width: 1080, height: 1920 }, 960), { width: 540, height: 960 });
  assert.deepEqual(fitLongEdge({ width: 481, height: 271 }, 960), { width: 480, height: 270 });
});

test('loop widths mirror the stills’: never upscaled, one native loop when narrower than 960', () => {
  assert.deepEqual(expectedLoopTags(3840), [960, 1920]);
  assert.deepEqual(expectedLoopTags(1920), [960, 1920]);
  assert.deepEqual(expectedLoopTags(1080), [960]);
  assert.deepEqual(expectedLoopTags(958), ['full']);
  assert.deepEqual(expectedLoopTags(0), [960, 1920]);
  assert.equal(loopName('0123456789abcdef', 960), '0123456789abcdef-loop-960.mp4');
  assert.equal(loopName('0123456789abcdef', 'full'), '0123456789abcdef-loop-full.mp4');
});

test('the shared chain: colour, then rate, then size, in RGB', () => {
  assert.equal(decodeChain(probe(), { width: 960, height: 540 }), 'fps=30,scale=960:540:flags=lanczos,format=gbrp');
  assert.equal(
    decodeChain(probe({ hdr: 'hlg', fps: 1800 / 61 }), { width: 540, height: 960 }),
    'colorspace=all=bt709:iall=bt2020:itrc=bt709,fps=30,scale=540:960:flags=lanczos,format=gbrp',
  );
  assert.throws(() => decodeChain(probe({ hdr: 'pq' }), { width: 2, height: 2 }), { message: PQ_MESSAGE });
});

test('a seek never lands past the last frame', () => {
  assert.equal(seekTime(2, probe()), 2);
  assert.equal(seekTime(-1, probe()), 0);
  assert.equal(seekTime(6, probe()), 6 - 1.5 / 30);
});

test('the proxy: the first minute, long edge 960, quick H.264, no sound', () => {
  const args = proxyArgs('in.mov', 'out.mp4', probe({ width: 1080, height: 1920 }));
  assert.ok(args.indexOf('-t') < args.indexOf('-i'), '-t limits the input');
  assert.equal(arg(args, '-t'), '60');
  assert.match(arg(args, '-vf'), /^fps=30,scale=540:960:flags=lanczos,format=gbrp,scale=out_color_matrix=bt709/);
  assert.equal(arg(args, '-c:v'), 'libx264');
  assert.equal(arg(args, '-preset'), 'veryfast');
  assert.equal(arg(args, '-crf'), '26');
  assert.equal(arg(args, '-g'), '15');
  assert.equal(arg(args, '-pix_fmt'), 'yuv420p');
  assert.equal(arg(args, '-movflags'), '+faststart');
  assert.ok(args.includes('-an'));
  assert.equal(args.at(-1), 'out.mp4');
});

test('the still: one full-size PNG through the same chain', () => {
  const args = stillArgs('in.mov', 2.5, probe({ width: 1081, height: 1921 }));
  assert.equal(arg(args, '-ss'), '2.5');
  assert.equal(arg(args, '-vf'), 'fps=30,scale=1080:1920:flags=lanczos,format=gbrp');
  assert.equal(arg(args, '-frames:v'), '1');
  assert.equal(arg(args, '-c:v'), 'png');
  assert.equal(args.at(-1), '-');
});

test('the loop: crossfaded segment over the frozen still, through the feathered mask', () => {
  const plan = normaliseRecipe({ start: 1, end: 4, still: 2 }, 6)!;
  assert.deepEqual(loopFrames(plan, 30), { fps: 30, n: 90, k: 18, frames: 72 });
  const args = loopArgs({ clip: 'in.mov', plan, maskPng: 'mask.png', width: 960, out: 'loop.mp4' }, probe());
  const graph = arg(args, '-filter_complex');
  assert.equal(arg(args, '-ss'), '1', 'the segment starts at start');
  assert.equal(arg(args, '-ss', args.indexOf('-ss') + 1), '2', 'the frozen frame is the still');
  assert.match(graph, /\[0:v:0\]fps=30,scale=960:540:flags=lanczos,format=gbrp,split=2/);
  assert.match(graph, /trim=start_frame=18:end_frame=90/);
  assert.match(graph, /trim=end_frame=18/);
  assert.match(graph, /xfade=transition=fade:duration=0\.6:offset=1\.8/);
  assert.match(graph, /\[1:v:0\]fps=30,scale=960:540:flags=lanczos,format=gbrp,trim=end_frame=1/);
  assert.match(graph, /\[2:v:0\]format=gray,scale=960:540:flags=bicubic,gblur=sigma=4,negate/);
  assert.match(graph, /alphamerge/);
  assert.match(graph, /overlay=format=gbrp:eof_action=repeat,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p/);
  assert.equal(arg(args, '-frames:v'), '72');
  assert.equal(arg(args, '-profile:v'), 'high');
  assert.equal(arg(args, '-preset'), 'slow');
  assert.equal(arg(args, '-crf'), '22');
  assert.equal(arg(args, '-colorspace'), 'bt709');
  assert.equal(arg(args, '-color_trc'), 'bt709');
  assert.equal(arg(args, '-color_primaries'), 'bt709');
  assert.ok(args.includes('-an'));
  assert.equal(arg(args, '-movflags'), '+faststart');
});

// --- A real render, whenever ffmpeg is on this machine ----------------------

const W = 320;
const H = 240;
const work = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-render-'));
after(() => fs.rm(work, { recursive: true, force: true }));
const haveFfmpeg = await hasFfmpeg();

/** Every frame of a file, as 8-bit grey. */
async function greyFrames(file: string, input: string[] = []): Promise<Buffer[]> {
  const raw = await ffmpegOut([...input, '-i', file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-']);
  const frames: Buffer[] = [];
  for (let at = 0; at + W * H <= raw.length; at += W * H) frames.push(raw.subarray(at, at + W * H));
  return frames;
}
const greyAt = async (file: string, t: number) => (await greyFrames(file, ['-ss', String(t)]))[0];

/** Mean absolute difference over the columns [x0, x1). */
function diff(a: Buffer, b: Buffer, x0: number, x1: number): number {
  let sum = 0;
  for (let y = 0; y < H; y++) for (let x = x0; x < x1; x++) sum += Math.abs(a[y * W + x] - b[y * W + x]);
  return sum / (H * (x1 - x0));
}
const LEFT: [number, number] = [0, Math.floor(W / 3)];
const RIGHT: [number, number] = [Math.ceil((2 * W) / 3), W];

test('a real loop: frozen where black, moving where white, seamless at the wrap', { skip: !haveFfmpeg && 'ffmpeg not found' }, async (t) => {
  // testsrc2, scrolled so the moving half changes a lot between frames far apart.
  const clip = path.join(work, 'clip.mp4');
  await ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=${W}x${H}:rate=30:duration=4,scroll=h=0.005`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', clip]);
  const mask = path.join(work, 'mask.png');
  const half = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++) half.fill(255, y * W + W / 2, (y + 1) * W);
  await sharp(half, { raw: { width: W, height: H, channels: 1 } }).png().toFile(mask);

  const p = (await probeClip(clip))!;
  assert.deepEqual([p.width, p.height, p.fps, p.duration], [W, H, 30, 4]);
  const plan = normaliseRecipe({ start: 0.5, end: 3.5, still: 1 }, p.duration)!;
  const out = path.join(work, 'loop.mp4');
  const made = await renderLoop({ clip, plan, maskPng: mask, width: W, out }, p);
  assert.deepEqual([made.width, made.height], [W, H]);

  // One pass is L − C, to a frame.
  const looped = (await probeClip(out))!;
  assert.ok(Math.abs(looped.duration - plan.output) <= 1 / 30 + 1e-6, `duration ${looped.duration} vs ${plan.output}`);
  assert.ok(Math.abs(made.duration - plan.output) <= 1 / 30 + 1e-6);

  // Frozen on the left, moving on the right.
  const [early, late] = [await greyAt(out, 0.3), await greyAt(out, 2.0)];
  const still = diff(early, late, ...LEFT);
  const moving = diff(early, late, ...RIGHT);
  assert.ok(still < 2, `left third changed by ${still}`);
  assert.ok(moving > 10, `right third changed by only ${moving}`);

  // The wrap: last frame to first is closer than the plain segment's end to its start.
  const frames = await greyFrames(out);
  const segment = await greyFrames(clip, ['-ss', String(plan.start), '-t', String(plan.length)]);
  const seam = diff(frames.at(-1)!, frames[0], ...RIGHT);
  const cut = diff(segment.at(-1)!, segment[0], ...RIGHT);
  assert.ok(seam < cut, `seam ${seam} is not smaller than a plain cut ${cut}`);

  // The frozen part is the still: same chain, same frame. Compared in RGB,
  // the loop decoded as its BT.709 tags say, as a browser shows it.
  const png = await renderStill(clip, plan.still, p);
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.deepEqual([info.width, info.height, info.channels], [W, H, 3]);
  const shown = (await ffmpegOut(['-i', out, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'])).subarray(0, W * H * 3);
  let sum = 0;
  for (let y = 0; y < H; y++) for (let x = LEFT[0] * 3; x < LEFT[1] * 3; x++) sum += Math.abs(data[y * W * 3 + x] - shown[y * W * 3 + x]);
  const frozen = sum / (H * (LEFT[1] - LEFT[0]) * 3);
  assert.ok(frozen < 3, `the loop’s frozen part is ${frozen} away from the still`);
  const f2 = (n: number) => n.toFixed(2);
  t.diagnostic(`duration ${looped.duration}s (L − C ${plan.output}); left ${f2(still)}, right ${f2(moving)}; seam ${f2(seam)} vs cut ${f2(cut)}; still vs frozen ${f2(frozen)}`);
});
