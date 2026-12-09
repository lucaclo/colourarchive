// Reads a stacked cover video back (picture over masks, lib/motion/cover.ts), small and
// gray, and judges whether its subject moves (./stillness.ts). The steady subject, when
// there's one worth sliding the title out from behind, goes beside the video as
// `<id>-cover-solid.png`: white, its alpha the subject, the whole frame, drawn with
// the photo's fit (lib/ui/title-reveal.ts).
//
// Vision isn't run again: a cover made before this measure is measured from the file
// it already has, the first time it's shown (makeCover).

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { IMG_DIR, imgUrl } from '../paths';
import { locate } from './ffmpeg';
import { frameSplitter, judge, measureSize, type Stillness } from './stillness';

export const solidName = (id: string): string => `${id}-cover-solid.png`;
/** The solid PNG's width: enough for a soft, clean edge once scaled up to the cover. */
export const SOLID_WIDTH = 1024;

/** The stacked video's frames, picture over mask, each measureSize wide, gray. */
function readFrames(file: string, w: number, h: number): Promise<{ frames: Uint8Array[]; width: number; height: number }> {
  const size = measureSize(w, h);
  return new Promise((resolve, reject) => {
    const frames: Uint8Array[] = [];
    const ff = spawn(locate('ffmpeg'), [
      '-hide_banner', '-nostdin', '-v', 'error', '-i', file,
      '-vf', `scale=${size.width}:${size.height * 2}:flags=area,format=gray`,
      '-f', 'rawvideo', 'pipe:1',
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    ff.stderr.on('data', (d) => { err += d; });
    ff.stdout.on('data', frameSplitter(size.width * size.height * 2, (f) => frames.push(f)));
    const timer = setTimeout(() => ff.kill(), 5 * 60_000);
    ff.on('error', reject);
    ff.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`ffmpeg: ${err.trim() || code}`));
      resolve({ frames, ...size });
    });
  });
}

/** The solid subject as a white PNG with its alpha, SOLID_WIDTH wide. */
export async function solidPng(s: Stillness): Promise<Buffer | null> {
  if (!s.solid) return null;
  const { width, height } = s;
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = s.solid[i];
  }
  const out = Math.max(width, SOLID_WIDTH);
  return sharp(rgba, { raw: { width, height, channels: 4 } })
    .resize(out, Math.round((height * out) / width), { kernel: 'cubic' })
    .blur(1.5)
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export interface Measured { still: boolean; solid?: string; stats: Stillness }

/**
 * Measures the stacked cover `file` (picture w × h, over its masks) of photo `id` at
 * `fps`, and writes or removes its solid PNG.
 */
export async function measureCover(id: string, file: string, w: number, h: number, fps: number): Promise<Measured> {
  const { frames, width, height } = await readFrames(file, w, h);
  const stats = judge(frames, width, height, fps);
  const name = solidName(id);
  const png = await solidPng(stats);
  const at = path.join(IMG_DIR, name);
  if (!png) {
    await fs.rm(at, { force: true });
    return { still: stats.still, stats };
  }
  const part = `${at}.${process.pid}.part`;
  await fs.writeFile(part, png);
  await fs.rename(part, at);
  return { still: stats.still, solid: imgUrl(name), stats };
}
