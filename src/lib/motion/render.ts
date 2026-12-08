import { ffmpeg, ffmpegOut } from './ffmpeg';
import { probeClip, type Probe } from './probe';
import type { LoopPlan } from './recipe';

// Everything a moving photo is made of comes out of ffmpeg through one decode
// chain, so the frozen part of a loop is exactly the still it sits on and the
// moving part matches it at the seam of the mask.
//
// The argument builders are pure and tested for shape; the runners below them
// only hand the arguments to ffmpeg.

export const PQ_MESSAGE = 'HDR10 clips aren’t supported yet';
/** The preview the page brushes on: the first minute, long edge 960. */
export const PROXY_SECONDS = 60;
export const PROXY_EDGE = 960;

type Chain = Pick<Probe, 'hdr' | 'fps'>;
type Shape = Pick<Probe, 'width' | 'height'>;
export type Size = { width: number; height: number };

/**
 * The frame rate every output is made at. Fixing it is what evens out an
 * iPhone's variable rate. The clip's own rate up to 30.5; above that, half of
 * it when that fits (60 → 30, 50 → 25, 48 → 24), so every other frame is
 * kept and nothing judders; otherwise 30. From 29.5 to 30.5 is 30, so 29.97
 * and a variable 29.6 don't make odd frame counts.
 */
export function outputFps(source: number): number {
  if (!Number.isFinite(source) || source <= 0) return 30;
  const rate = source <= 30.5 ? source : source / 2 <= 30.5 ? source / 2 : 30;
  return rate >= 29.5 ? 30 : Math.round(rate * 1000) / 1000;
}

const even = (n: number) => Math.max(2, 2 * Math.floor(n / 2));
const evenRound = (n: number) => Math.max(2, 2 * Math.round(n / 2));
/** Seconds as ffmpeg reads them, to the microsecond. */
const sec = (n: number) => String(Math.round(n * 1e6) / 1e6);

/** The clip's display size, rounded down to even (4:2:0 needs it). The still's size. */
export const fullSize = (p: Shape): Size => ({ width: even(p.width), height: even(p.height) });

/** The size at `width`, the clip's aspect kept; the full size when that's narrower. */
export function sizeAt(p: Shape, width: number): Size {
  const full = fullSize(p);
  if (width >= full.width) return full;
  return { width: even(width), height: evenRound((width * p.height) / p.width) };
}

/** Long edge at most `edge`, never upscaled. */
export function fitLongEdge(p: Shape, edge: number): Size {
  const k = edge / Math.max(p.width, p.height);
  if (k >= 1) return fullSize(p);
  return { width: evenRound(p.width * k), height: evenRound(p.height * k) };
}

/**
 * The shared chain: colour, then frame rate, then size, ending in planar RGB.
 * SDR passes as it is. HLG is approximated as BT.709 (this ffmpeg has no
 * zscale to tone-map it properly). PQ isn't attempted. ffmpeg's autorotate
 * runs before it, so sizes here are display sizes.
 */
export function decodeChain(p: Chain, size: Size): string {
  if (p.hdr === 'pq') throw new Error(PQ_MESSAGE);
  return [
    ...(p.hdr === 'hlg' ? ['colorspace=all=bt709:iall=bt2020:itrc=bt709'] : []),
    `fps=${outputFps(p.fps)}`,
    `scale=${size.width}:${size.height}:flags=lanczos`,
    'format=gbrp',
  ].join(',');
}

/** RGB to the 4:2:0 BT.709 a browser decodes, tagged so it reads it as that. */
export const TO_BT709 = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709';
export const BT709_TAGS = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
export const NO_EXTRAS = ['-an', '-sn', '-dn', '-map_metadata', '-1'];

/** A seek that still lands on a frame: never past the clip's last one. */
export function seekTime(t: number, p: Pick<Probe, 'duration' | 'fps'>): number {
  return Math.max(0, Math.min(t, p.duration - 1.5 / outputFps(p.fps)));
}

export function proxyArgs(clip: string, out: string, p: Probe): string[] {
  return [
    '-t', String(PROXY_SECONDS), '-i', clip,
    '-map', '0:v:0',
    '-vf', `${decodeChain(p, fitLongEdge(p, PROXY_EDGE))},${TO_BT709}`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-g', '15', '-pix_fmt', 'yuv420p',
    ...BT709_TAGS, ...NO_EXTRAS, '-movflags', '+faststart', '-f', 'mp4', out,
  ];
}

/** One full-size PNG of the frame at `t`, to stdout. */
export function stillArgs(clip: string, t: number, p: Probe): string[] {
  return [
    '-ss', sec(seekTime(t, p)), '-t', '1', '-i', clip,
    '-map', '0:v:0',
    '-vf', decodeChain(p, fullSize(p)),
    '-frames:v', '1', ...NO_EXTRAS,
    '-c:v', 'png', '-f', 'image2pipe', '-',
  ];
}

/** Frame counts behind a loop: the segment (n), the crossfade (k), the output (n − k). */
export function loopFrames(plan: LoopPlan, fps: number): { fps: number; n: number; k: number; frames: number } {
  const f = outputFps(fps);
  const n = Math.max(2, Math.floor(plan.length * f + 1e-6));
  const k = Math.max(1, Math.min(Math.floor(n / 2), Math.round(plan.crossfade * f)));
  return { fps: f, n, k, frames: n - k };
}

/** Mask feather in pixels, in proportion to the loop's width. */
export const feather = (width: number): number => Math.max(2, Math.round(width / 240));

export interface LoopJob {
  clip: string;
  plan: LoopPlan;
  /** Greyscale PNG, any size with the clip's aspect: white moves, black stays. */
  maskPng: string;
  /** Output width; the height follows the clip's aspect. */
  width: number;
  out: string;
}

/**
 * The frozen still as background, the segment made seamless on top, shown
 * through the feathered mask. Seamless: the segment's frames from C to L (A)
 * and from 0 to C (B), with A's last C seconds faded into B, so the loop ends
 * on the frame just before the one it starts on.
 */
export function loopArgs(job: LoopJob, p: Probe): string[] {
  const size = sizeAt(p, job.width);
  const chain = decodeChain(p, size);
  const { fps, n, k, frames } = loopFrames(job.plan, p.fps);
  const graph = [
    `[0:v:0]${chain},split=2[a0][b0]`,
    `[a0]trim=start_frame=${k}:end_frame=${n},setpts=PTS-STARTPTS[a]`,
    `[b0]trim=end_frame=${k},setpts=PTS-STARTPTS[b]`,
    `[a][b]xfade=transition=fade:duration=${sec(k / fps)}:offset=${sec((n - 2 * k) / fps)}[moving]`,
    `[1:v:0]${chain},trim=end_frame=1,setpts=PTS-STARTPTS[still]`,
    `[2:v:0]format=gray,scale=${size.width}:${size.height}:flags=bicubic,gblur=sigma=${feather(size.width)},negate[keep]`,
    '[still][keep]alphamerge[frozen]',
    `[moving][frozen]overlay=format=gbrp:eof_action=repeat,${TO_BT709}[v]`,
  ].join(';');
  return [
    '-ss', sec(job.plan.start), '-t', sec(job.plan.length + 1), '-i', job.clip,
    '-ss', sec(seekTime(job.plan.still, p)), '-t', '1', '-i', job.clip,
    '-i', job.maskPng,
    '-filter_complex', graph,
    '-map', '[v]', '-frames:v', String(frames),
    '-c:v', 'libx264', '-profile:v', 'high', '-preset', 'slow', '-crf', '22', '-pix_fmt', 'yuv420p',
    ...BT709_TAGS, ...NO_EXTRAS, '-movflags', '+faststart', '-f', 'mp4', job.out,
  ];
}

async function need(clip: string, probe?: Probe): Promise<Probe> {
  const p = probe ?? (await probeClip(clip));
  if (!p) throw new Error(`not a clip: ${clip}`);
  return p;
}

export async function makeProxy(clip: string, out: string, probe?: Probe): Promise<void> {
  await ffmpeg(proxyArgs(clip, out, await need(clip, probe)));
}

/** The still frame as a PNG; the caller makes the JPEG (./still.ts). */
export async function renderStill(clip: string, t: number, probe?: Probe): Promise<Buffer> {
  const png = await ffmpegOut(stillArgs(clip, t, await need(clip, probe)));
  if (png.length === 0) throw new Error(`no frame at ${t}s in ${clip}`);
  return png;
}

/** Write one loop; its size and the length of one pass in seconds. */
export async function renderLoop(job: LoopJob, probe?: Probe): Promise<Size & { duration: number }> {
  const p = await need(job.clip, probe);
  await ffmpeg(loopArgs(job, p));
  const { fps, frames } = loopFrames(job.plan, p.fps);
  return { ...sizeAt(p, job.width), duration: Math.round((frames / fps) * 1000) / 1000 };
}
