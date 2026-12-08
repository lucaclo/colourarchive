// The subject of one still picture as a PNG: white, its alpha the subject (Apple
// Vision, through the cover helper's `mask` step in cover.ts). The helper reads
// video, so the picture is first wrapped as a one-frame mp4. Used for a still
// photo as a cover (`<id>-cover-mask.png`) and by the moving-photo maker's Subject
// and Rest buttons (a frame of the clip).
//
// The PNG's alpha lines up with the picture over its whole frame, so drawn with
// the same fit (object-fit / mask-size: cover, centred) it sits on the subject.

import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { coverHelper, parseStats, worthCutting, type MaskStats } from './cover';
import { ffmpeg, ffprobe, locate } from './ffmpeg';

/** The mask's width: plenty for a cover's edge, and Vision is quick at it. */
export const STILL_MASK_WIDTH = 1280;

export const coverMaskName = (id: string): string => `${id}-cover-mask.png`;

/** A still's rule is the moving cover's, on one frame: a subject, between 1% and half the picture. */
export const stillWorthCutting = (s: MaskStats): boolean => worthCutting(s);

/** Even, as yuv420p wants, and never wider than the picture. */
export const maskWidth = (srcWidth: number, want = STILL_MASK_WIDTH): number =>
  Math.max(2, Math.floor(Math.min(srcWidth || want, want) / 2) * 2);

/** ffmpeg: the picture (or a clip's frame at `at` seconds) as a one-frame mp4, `width` wide. */
export function oneFrameArgs(src: string, width: number, out: string, at?: number): string[] {
  return [
    ...(at !== undefined ? ['-ss', String(Math.max(0, at))] : []),
    '-i', src, '-frames:v', '1', '-an',
    '-vf', `scale=${width}:-2:flags=lanczos,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '12', '-f', 'mp4', out,
  ];
}

/** ffmpeg: a w × h gray mask from stdin as a white PNG with the mask as its alpha. */
export const pngArgs = (w: number, h: number, out: string): string[] => [
  '-hide_banner', '-nostdin', '-v', 'error', '-y',
  '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-i', 'pipe:0',
  '-f', 'lavfi', '-i', `color=c=white:s=${w}x${h}`,
  '-filter_complex', '[1:v][0:v]alphamerge,format=rgba[v]',
  '-map', '[v]', '-frames:v', '1', '-f', 'image2', '-c:v', 'png', out,
];

function maskToPng(bin: string, clip: string, w: number, h: number, out: string): Promise<MaskStats> {
  return new Promise((resolve, reject) => {
    const masks = spawn(bin, ['mask', clip, String(w), String(h)], { stdio: ['ignore', 'pipe', 'pipe'] });
    const enc = spawn(locate('ffmpeg'), pngArgs(w, h, out), { stdio: ['pipe', 'ignore', 'pipe'] });
    let maskErr = '';
    let encErr = '';
    masks.stderr.on('data', (d) => { maskErr += d; });
    enc.stderr.on('data', (d) => { encErr += d; });
    masks.stdout.pipe(enc.stdin);
    enc.stdin.on('error', () => {});
    const timer = setTimeout(() => { masks.kill(); enc.kill(); }, 2 * 60_000);
    let left = 2;
    let maskCode: number | null = null;
    let encCode: number | null = null;
    const done = () => {
      if (--left) return;
      clearTimeout(timer);
      const stats = parseStats(maskErr);
      if (maskCode !== 0 || !stats) return reject(new Error(`cover helper: ${maskErr.trim() || maskCode}`));
      if (encCode !== 0) return reject(new Error(`ffmpeg: ${encErr.trim() || encCode}`));
      resolve(stats);
    };
    masks.on('error', reject);
    enc.on('error', reject);
    masks.on('close', (code) => { maskCode = code; done(); });
    enc.on('close', (code) => { encCode = code; done(); });
  });
}

export type StillMask =
  | { status: 'ok'; stats: MaskStats; width: number; height: number }
  | { status: 'unavailable' };

/**
 * Lift the subject of `src` (an image, or a clip's frame at `at` seconds) into
 * `out` (a PNG). Written whatever was found: with no subject it's all clear, and
 * `stats.subject` is 0. 'unavailable' where the helper can't run (not a Mac, no
 * Command Line Tools). Throws when the picture can't be read.
 */
export async function stillMask(src: string, out: string, opts: { width?: number; at?: number } = {}): Promise<StillMask> {
  const bin = await coverHelper();
  if (!bin) return { status: 'unavailable' };
  const [srcW] = (await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=width', '-of', 'csv=p=0', src])).trim().split(',').map(Number);
  const width = maskWidth(srcW, opts.width);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'still-mask-'));
  const clip = path.join(dir, 'frame.mp4'); // AVFoundation goes by the extension
  const part = `${out}.${randomUUID().slice(0, 8)}.part.png`;
  try {
    await ffmpeg(oneFrameArgs(src, width, clip, opts.at));
    const [w, h] = (await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', clip])).trim().split(',').map(Number);
    if (!w || !h) throw new Error(`unreadable: ${src}`);
    const stats = await maskToPng(bin, clip, w, h, part);
    await fs.rename(part, out);
    return { status: 'ok', stats, width: w, height: h };
  } finally {
    await Promise.all([fs.rm(dir, { recursive: true, force: true }), fs.rm(part, { force: true })]);
  }
}
