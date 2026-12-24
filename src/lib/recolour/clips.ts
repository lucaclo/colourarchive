import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { ffmpegOut, ffprobe, hasFfmpeg } from '../motion/ffmpeg';
import { probeClip, type Hdr } from '../motion/probe';
import { fitLongEdge } from '../motion/render';
import { MAX_CLIP_BYTES, streamToFile, TooLarge } from '../motion/store';
import { mapPool } from '../pool';
import { frameToSrgb8, spaceFromSony, type Footage, type FootageSpace, type Gamut } from './footage';
import { IMPORTS_DIR, importName, isToken, sweepImports } from './imports';
import { PREVIEW_EDGE } from './render';

// A clip imported for one Recolour (#228): preview only, never added (D1).
// The Mac keeps only a few of its frames, shown as the LUT will show them, in
// a token folder beside the photo imports (imports.ts), and never the clip
// itself: it is deleted as soon as the frames are made. The sheet forgets it
// when it closes, and the same sweep takes it two hours after last use.
//
//   <tmp>/colour-archive-recolour/<token>/
//     frame-<k>.jpg   frame k, long edge at most 2048, 8-bit sRGB
//     clip.json       { name, width, height, duration, times, footage, gamut }
//
// There is no meta.json, so openImport (and the Image and Preset) answer null
// for a clip.
//
// Each frame is decoded to full-range R′G′B′ at 16 bits with the clip's own
// matrix and range, then turned into sRGB by footage.ts exactly as the LUT
// reads the footage (a Sony camera file is full range, as Resolve reads it).

export const CANT_OPEN_CLIP = 'Can’t open this clip';
export const MAX_FRAMES = 24;
/** Colours in the sample, across every frame. The sheet samples a photo at about the same. */
export const SAMPLE_COLOURS = 4096;
/** ffmpeg runs at once while frames are made. */
const FRAMES_AT_ONCE = 4;
/** Where Sony's XML is looked for, at each end of the file. */
const XML_REACH = 256 * 1024;

export class ClipRefused extends Error {
  constructor(message: string, readonly status: 413 | 415 | 503) {
    super(message);
  }
}

/** What clip.json keeps. */
export interface ClipMeta {
  /** The file's base name without its extension. */
  name: string;
  /** Every frame's size: the display size, long edge at most 2048. */
  width: number;
  height: number;
  /** Seconds. */
  duration: number;
  /** Seconds from the start, one per frame, ascending. */
  times: number[];
  footage: Footage;
  gamut: Gamut;
}

export interface ClipImported extends ClipMeta {
  token: string;
  /** Encoded sRGB 0–1, three numbers a colour, from every frame alike: at most 4096 colours. */
  sample: number[];
}

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === 'object' ? (v as Json) : {});
const num = (v: unknown): number | undefined => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};
/** Seconds as ffmpeg reads them, to the microsecond. */
const sec = (n: number) => Math.round(n * 1e6) / 1e6;

/** The upload's extension: the name's, lower case, else .mp4. */
function clipExt(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  return /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '.mp4';
}

/**
 * Keep a clip's frames for previewing. Refuses (ClipRefused) without ffmpeg
 * (503), what is too big (413), and what isn't a clip this Mac can open or is
 * HDR10 (415). Sweeps old imports first.
 */
export async function saveClip(body: ReadableStream<Uint8Array>, filename: string, root = IMPORTS_DIR, limit = MAX_CLIP_BYTES): Promise<ClipImported> {
  await sweepImports(root).catch(() => {});
  if (!(await hasFfmpeg())) throw new ClipRefused('Recolouring a clip needs ffmpeg', 503);

  const token = randomBytes(16).toString('hex');
  const dir = path.join(root, token);
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  try {
    const upload = path.join(dir, `upload${clipExt(filename)}`);
    try {
      await streamToFile(body, upload, limit);
    } catch (err) {
      if (err instanceof TooLarge) throw new ClipRefused('Too large', 413);
      throw err;
    }

    const probe = await probeClip(upload);
    if (!probe || !probe.width || !probe.height) throw new ClipRefused(CANT_OPEN_CLIP, 415);
    if (probe.hdr === 'pq') throw new ClipRefused('HDR10 clips aren’t supported yet', 415);

    const colour = await clipColour(upload);
    const sony = await sonyXml(upload);
    const space: FootageSpace = spaceFromSony(sony.gamma, sony.primaries) ?? { footage: 'rec709', gamut: 'cine' };
    const times = await frameTimes(upload, probe.duration, colour.start);
    const { width, height } = fitLongEdge(probe, PREVIEW_EDGE);
    const chain = frameChain(probe.hdr, { width, height }, matrixOf(probe.hdr, colour.space, sony.coding), colour.range === 'pc' ? 'pc' : 'tv');

    // Every frame gives the sample the same share.
    const box = sampleBox(width, height, Math.floor(SAMPLE_COLOURS / times.length));
    const failed: { err?: unknown } = {};
    const samples = await mapPool(times, FRAMES_AT_ONCE, async (t, k) => {
      // One frame failing stops the rest, but each one running is let finish,
      // so nothing is still writing into the folder when it is removed.
      if ('err' in failed) return [];
      try {
        const raw = await ffmpegOut(['-ss', String(t), '-i', upload, '-map', '0:v:0', '-frames:v', '1', '-an', '-vf', chain, '-f', 'rawvideo', '-']);
        if (raw.length !== width * height * 6) throw new Error(`Frame at ${t} s: ${raw.length} bytes, expected ${width * height * 6}`);
        // rgb48le read in place (this Mac is little-endian); copied first if it sits at an odd byte.
        const bytes = raw.byteOffset % 2 === 0 ? raw : new Uint8Array(raw);
        const rgb8 = frameToSrgb8(space, new Uint16Array(bytes.buffer, bytes.byteOffset, raw.length / 2));
        await sharp(rgb8, { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toFile(path.join(dir, `frame-${k}.jpg`));
        return boxAverage(rgb8, width, height, box);
      } catch (err) {
        if (!('err' in failed)) failed.err = err;
        return [];
      }
    });
    if ('err' in failed) throw failed.err;

    await fs.rm(upload, { force: true });
    const meta: ClipMeta = { name: importName(filename), width, height, duration: probe.duration, times, footage: space.footage, gamut: space.gamut };
    await fs.writeFile(path.join(dir, 'clip.json'), JSON.stringify(meta));
    return { token, ...meta, sample: samples.flat() };
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true });
    throw err;
  }
}

/** The video stream's range and matrix tags, and where the file's time starts (what `-ss` counts from). */
async function clipColour(file: string): Promise<{ range?: string; space?: string; start: number }> {
  const json = obj(JSON.parse(await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=color_range,color_space:format=start_time', '-print_format', 'json', file])));
  const stream = obj(Array.isArray(json.streams) ? json.streams[0] : undefined);
  const str = (v: unknown) => (typeof v === 'string' ? v : undefined);
  return { range: str(stream.color_range), space: str(stream.color_space), start: num(obj(json.format).start_time) ?? 0 };
}

/**
 * Sony's XML (its NonRealTimeMeta), from the ends of the file only: a camera
 * writes it after the picture, a few KB from the end, and a clip can be
 * gigabytes. Each value null when it isn't there.
 */
async function sonyXml(file: string): Promise<{ gamma: string | null; primaries: string | null; coding: string | null }> {
  const handle = await fs.open(file, 'r');
  let text: string;
  try {
    const { size } = await handle.stat();
    const read = async (at: number, length: number) => {
      const buf = Buffer.alloc(length);
      const { bytesRead } = await handle.read(buf, 0, length, at);
      return buf.subarray(0, bytesRead).toString('latin1');
    };
    const tail = Math.min(size, XML_REACH);
    text = (await read(size - tail, tail)) + (await read(0, Math.min(size, XML_REACH)));
  } finally {
    await handle.close();
  }
  const item = (name: string) => text.match(new RegExp(`${name}" value="([^"]*)"`))?.[1] ?? null;
  return { gamma: item('CaptureGammaEquation'), primaries: item('CaptureColorPrimaries'), coding: item('CodingEquations') };
}

/**
 * When to take frames: the keyframes (each decodes alone, so seeking to one is
 * quick), at most MAX_FRAMES of them spread evenly, the first always kept. A
 * clip with fewer than two keyframes and at least a second long gets one every
 * half second instead. Seconds from the file's start.
 */
async function frameTimes(file: string, duration: number, start: number): Promise<number[]> {
  // The packets' key flags, read without decoding a frame (0.2 s for a 4K
  // clip, where `-skip_frame nokey` decoded every keyframe: 2 s).
  const json = obj(JSON.parse(await ffprobe(['-select_streams', 'v:0', '-show_entries', 'packet=pts_time,flags', '-print_format', 'json', file])));
  const packets = Array.isArray(json.packets) ? json.packets.map(obj) : [];
  const keys = [...new Set(packets
    .filter((f) => typeof f.flags === 'string' && f.flags.startsWith('K'))
    .map((f) => num(f.pts_time))
    .filter((t): t is number => t !== undefined)
    .map((t) => sec(Math.max(0, t - start))))]
    .sort((a, b) => a - b);
  if (keys.length < 2 && duration >= 1) {
    const every: number[] = [];
    for (let t = 0; t < duration; t += 0.5) every.push(sec(t));
    return spread(every, MAX_FRAMES);
  }
  return keys.length ? spread(keys, MAX_FRAMES) : [0];
}

/** At most `n` of `xs`, spread evenly: the first and the last kept. */
export function spread<T>(xs: T[], n: number): T[] {
  if (xs.length <= n) return xs;
  return Array.from({ length: n }, (_, i) => xs[Math.round((i * (xs.length - 1)) / (n - 1))]);
}

type Matrix = 'bt709' | 'bt2020' | 'bt601';

/**
 * The Y′CbCr matrix the frames are in. Sony's CodingEquations, when it says
 * Rec.709, else the stream's tag; BT.709 when untagged. After the HLG step
 * the frames are BT.709 whatever the clip's tag said.
 */
export function matrixOf(hdr: Hdr, space: string | undefined, coding: string | null): Matrix {
  if (hdr === 'hlg') return 'bt709';
  if (coding?.toLowerCase() === 'rec709') return 'bt709';
  if (space === 'bt2020nc' || space === 'bt2020c') return 'bt2020';
  if (space === 'smpte170m' || space === 'bt470bg') return 'bt601';
  return 'bt709';
}

/**
 * One frame to 16-bit full-range R′G′B′ at the preview's size. HLG is
 * approximated as BT.709, as Moving photos do (motion/render.ts decodeChain).
 * ffmpeg's autorotate runs before it, so the size is the display size.
 */
export function frameChain(hdr: Hdr, size: { width: number; height: number }, matrix: Matrix, range: 'pc' | 'tv'): string {
  return [
    ...(hdr === 'hlg' ? ['colorspace=all=bt709:iall=bt2020:itrc=bt709'] : []),
    `scale=${size.width}:${size.height}:in_color_matrix=${matrix}:in_range=${range}:out_range=pc:flags=bicubic`,
    'format=rgb48le',
  ].join(',');
}

/** A sample's size for one frame: about `pixels`, never more, the frame's aspect kept. */
export function sampleBox(width: number, height: number, pixels: number): { width: number; height: number } {
  const w = Math.min(width, Math.max(1, Math.floor(Math.sqrt((pixels * width) / height))));
  const h = Math.min(height, Math.max(1, Math.floor(pixels / w)));
  return { width: w, height: h };
}

/** 8-bit RGB shrunk to `box` by averaging each cell, as encoded sRGB 0–1 to 3 decimals. */
export function boxAverage(rgb: Uint8Array, width: number, height: number, box: { width: number; height: number }): number[] {
  const out: number[] = [];
  for (let y = 0; y < box.height; y++) {
    const y0 = Math.floor((y * height) / box.height), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / box.height));
    for (let x = 0; x < box.width; x++) {
      const x0 = Math.floor((x * width) / box.width), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / box.width));
      let r = 0, g = 0, b = 0;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0, i = (yy * width + x0) * 3; xx < x1; xx++, i += 3) {
          r += rgb[i];
          g += rgb[i + 1];
          b += rgb[i + 2];
        }
      }
      const n = (y1 - y0) * (x1 - x0) * 255;
      out.push(Math.round((r / n) * 1000) / 1000, Math.round((g / n) * 1000) / 1000, Math.round((b / n) * 1000) / 1000);
    }
  }
  return out;
}

/** A clip's clip.json, or null for a token that isn't one, is gone, or names a photo import. */
export async function openClip(token: string, root = IMPORTS_DIR): Promise<ClipMeta | null> {
  if (!isToken(token)) return null;
  const dir = path.join(root, token);
  let meta: ClipMeta;
  try {
    meta = JSON.parse(await fs.readFile(path.join(dir, 'clip.json'), 'utf8'));
  } catch {
    return null;
  }
  if (!meta || !Array.isArray(meta.times)) return null;
  // In use: the sweep ages an import from when it was last opened.
  const now = new Date();
  await fs.utimes(dir, now, now).catch(() => {});
  return meta;
}

/** Frame `k`'s file, or null when the token isn't a clip or `k` isn't one of its frames. */
export async function clipFrame(token: string, k: number, root = IMPORTS_DIR): Promise<string | null> {
  const meta = await openClip(token, root);
  if (!meta || !Number.isInteger(k) || k < 0 || k >= meta.times.length) return null;
  return path.join(root, token, `frame-${k}.jpg`);
}
