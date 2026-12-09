// Every loop at 60 fps. A loop is made at its clip's rate (outputFps, at most 30);
// under 50 fps, the frames in between are made by macOS, as for the cover
// (./cover.ts: the helper's `frames` step, the last frame joined to the first so
// the loop stays seamless), and the helper's large file is re-encoded like the
// loops. Where macOS can't (older than 15.4, no Swift helper) or anything fails,
// the loop keeps its own rate, and nothing is said.
//
// New loops get it as they're made (renderLoops in ./store.ts: the maker and a
// restore). Loops made before are redone the first time they play on the Mac
// (/api/motion/loops, from lib/ui/motion-play.ts) and by `check:photos --fix`.
//
// Slow (the recipe's `slow`): each loop made at twice LOOP_FPS by the same step,
// then played at LOOP_FPS, so it lasts twice as long and stays smooth. The maker
// offers it only where macOS can make the frames (canMakeFrames); where it can't
// after all (a restore elsewhere), the loop is slowed at half its own rate.

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { IMG_DIR } from '../paths';
import { readStore, setLoopsFps } from '../manifest';
import type { Motion } from '../types';
import { COVER_FPS as LOOP_FPS, coverHelper, needsFrames, plainArgs, rateOf, smoother } from './cover';
import { ffmpeg, ffprobe } from './ffmpeg';
import { SLOW } from './recipe';
import { oneAtATime, renderQueue } from './store';

/** The rate every loop is made smooth to: the cover's. Re-exported, not copied:
 *  ./cover.ts and ./store.ts import each other through this file. */
export { COVER_FPS as LOOP_FPS } from './cover';

/**
 * Whether a moving photo's loops are to be made smooth: under 50 fps, or made
 * before the rate was kept (those are at most 30 fps, see outputFps).
 */
export const needsSmoothing = (m: Pick<Motion, 'loops' | 'fps'> | undefined): boolean =>
  Boolean(m?.loops.length) && needsFrames(m?.fps ?? 0);

/** The file's frame rate from ffprobe, or null when it can't be read. */
async function rateOfFile(file: string): Promise<number | null> {
  try {
    const raw = (await ffprobe(['-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file])).trim();
    const rate = rateOf(raw);
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

// Ending in .mp4: AVFoundation goes by the extension. A dotfile: never served, never audited.
const tmp = (file: string, what: string) =>
  path.join(path.dirname(file), `.${path.basename(file).replace(/^\.+/, '')}.${what}.${randomUUID().slice(0, 8)}.part.mp4`);

/** macOS couldn't make the frames: the loops keep their rate (said by smoother if it matters). */
class Kept extends Error {}

const run = promisify(execFile);

/** The helper's `frames` step at any rate (./cover.ts `smoother` makes LOOP_FPS); false where macOS can't. */
async function framesAt(bin: string, file: string, out: string, fps: number): Promise<boolean> {
  if (fps === LOOP_FPS) return smoother(bin, file, out);
  try {
    await run(bin, ['frames', file, out, String(fps)], { timeout: 10 * 60_000 });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code !== 5) console.warn('[loops] frames failed:', (err as Error).message.split('\n')[0]);
    return false;
  }
}

/** Played SLOW times longer at `fps`, through the same encode as plainArgs. */
export function slowArgs(src: string, out: string, fps: number): string[] {
  const args = plainArgs(src, out);
  const vf = args.indexOf('-vf') + 1;
  args[vf] = `setpts=${SLOW}*PTS,${args[vf]}`;
  return [...args.slice(0, -1), '-r', String(Math.round(fps * 1000) / 1000), out];
}

let framesOk: Promise<boolean> | null = null;

/**
 * Whether this Mac can make the frames in between: the helper, run once on a
 * tiny clip at Slow's rate. Only a yes is remembered, as for the helper itself.
 */
export function canMakeFrames(): Promise<boolean> {
  framesOk ??= (async () => {
    const bin = await coverHelper();
    if (!bin) return false;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'colour-archive-frames-'));
    try {
      const src = path.join(dir, 'probe.mp4');
      await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=0.2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', src]);
      return await framesAt(bin, src, path.join(dir, 'out.mp4'), SLOW * LOOP_FPS);
    } catch {
      return false;
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  })().catch(() => false); // never rejects: the clip route may not wait for it
  const asked = framesOk;
  void asked.then((ok) => { if (!ok && framesOk === asked) framesOk = null; });
  return asked;
}

export interface Smoothed {
  /** The rate the loops have once `outs` are in place. */
  fps: number;
  /** One per file, in order, ready to rename over it; none when they're already smooth. */
  outs: string[];
}

/**
 * Each file at LOOP_FPS, written beside it (never over it). All or none: null
 * when any one can't be made, with nothing left behind. Files already at 50 fps
 * and up give their rate and no outs. Each file must end in .mp4. Slow: each
 * one made at twice LOOP_FPS and played at it, half speed.
 */
export async function smoothInto(files: string[], slow = false): Promise<Smoothed | null> {
  if (!files.length) return null;
  const rates = await Promise.all(files.map(rateOfFile));
  if (rates.some((r) => r === null)) return null;
  const slowest = Math.min(...(rates as number[]));
  if (!slow && !needsFrames(slowest)) return { fps: Math.round(slowest * 1000) / 1000, outs: [] };
  const bin = await coverHelper();
  if (!bin) return null;
  const outs: string[] = [];
  try {
    for (const file of files) {
      const big = tmp(file, 'frames');
      const out = tmp(file, slow ? 'slow' : 'smooth');
      outs.push(out);
      try {
        if (!(await framesAt(bin, file, big, slow ? SLOW * LOOP_FPS : LOOP_FPS))) throw new Kept();
        await ffmpeg(slow ? slowArgs(big, out, LOOP_FPS) : plainArgs(big, out));
      } finally {
        await fs.rm(big, { force: true });
      }
    }
    return { fps: LOOP_FPS, outs };
  } catch (err) {
    if (!(err instanceof Kept)) console.warn('[loops] couldn’t make them smooth, keeping their rate:', err instanceof Error ? err.message.split('\n')[0] : err);
    await Promise.all(outs.map((f) => fs.rm(f, { force: true })));
    return null;
  }
}

/**
 * Slow where macOS can't make the frames: each file played at half its own
 * rate, beside it. All or none; throws when one can't be made.
 */
async function slowAtOwnRate(files: string[]): Promise<Smoothed> {
  const outs: string[] = [];
  try {
    let fps = Infinity;
    for (const file of files) {
      const rate = await rateOfFile(file);
      if (rate === null) throw new Error(`unreadable: ${file}`);
      const out = tmp(file, 'slow');
      outs.push(out);
      await ffmpeg(slowArgs(file, out, rate / SLOW));
      fps = Math.min(fps, Math.round((rate / SLOW) * 1000) / 1000);
    }
    return { fps, outs };
  } catch (err) {
    await Promise.all(outs.map((f) => fs.rm(f, { force: true })));
    throw err;
  }
}

/**
 * Freshly rendered loop files made smooth where they are (temporary files, not
 * yet in place); the rate they have after. Slow never gives null: it's slowed
 * at half the files' own rate when the frames can't be made (or it throws).
 */
export async function smoothInPlace(files: string[], slow = false): Promise<number | null> {
  const made = (await smoothInto(files, slow)) ?? (slow && files.length ? await slowAtOwnRate(files) : null);
  if (!made) return null;
  for (let i = 0; i < made.outs.length; i++) await fs.rename(made.outs[i], files[i]);
  return made.fps;
}

/** What a file is, to tell whether it was replaced while its smooth copy was made. */
async function stamp(file: string): Promise<string | null> {
  try {
    const st = await fs.stat(file);
    return `${st.ino}:${st.size}:${st.mtimeMs}`;
  } catch {
    return null;
  }
}

export type SmoothOutcome = 'smooth' | 'kept' | 'missing';

/**
 * A moving photo's loops, made before loops were smooth, at LOOP_FPS. The new
 * files go over the old ones only while the loops are still the photo's and
 * the files the ones that were read; then the store says the new rate.
 */
export function smoothPhoto(id: string): Promise<SmoothOutcome> {
  return oneAtATime(`smooth:${id}`, async (): Promise<SmoothOutcome> => {
    const motion = (await readStore()).find((p) => p.id === id)?.motion;
    if (!motion?.loops.length) return 'missing';
    if (!needsSmoothing(motion)) return 'smooth';
    const files = motion.loops.map((l) => path.join(IMG_DIR, path.basename(l.mp4)));
    const before = await Promise.all(files.map(stamp));
    if (before.some((s) => s === null)) return 'missing';
    const made = await renderQueue(() => smoothInto(files));
    if (!made) return 'kept';
    console.log(`[loops] ${id}: ${made.fps} fps`);
    try {
      const swapped = await setLoopsFps(id, motion, made.fps, async () => {
        const now = await Promise.all(files.map(stamp));
        if (now.some((s, i) => s !== before[i])) return false;
        for (let i = 0; i < made.outs.length; i++) await fs.rename(made.outs[i], files[i]);
        return true;
      });
      return swapped ? 'smooth' : 'missing';
    } finally {
      await Promise.all(made.outs.map((f) => fs.rm(f, { force: true })));
    }
  });
}

const cannot = new Set<string>();

/**
 * Start making a photo's loops smooth, unless macOS couldn't already while the
 * server runs (so a Mac that can't isn't asked again on every page). The same
 * photo asked twice at once waits its turn, then finds them smooth.
 */
export function smoothSoon(id: string): boolean {
  if (cannot.has(id)) return false;
  void smoothPhoto(id).then(
    (outcome) => { if (outcome === 'kept') cannot.add(id); },
    (err) => {
      cannot.add(id);
      console.warn('[loops] failed for', id, err);
    },
  );
  return true;
}
