import { createHash, randomUUID } from 'node:crypto';
import { constants as fsConstants, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { ReadableStream as NodeReadableStream } from 'node:stream/web';
import { IMG_DIR, PHOTOS_DIR, imgUrl } from '../paths';
import { readStore, setMotion } from '../manifest';
import type { Motion } from '../types';
import { expectedLoopTags, loopName } from './loops';
import { probeClip, type Probe } from './probe';
import { isToken, normaliseRecipe, MIN_LOOP, SLOW, type LoopPlan, type Recipe } from './recipe';
import { makeProxy, outputFps, renderLoop, PROXY_SECONDS } from './render';
import { smoothInPlace } from './smooth';

// Where a moving photo's clip lives. A clip arrives into staging, named by
// the first 16 hex characters of its sha256, and waits there while the page
// brushes on its proxy. When it's made, the clip, its mask and its recipe are
// cloned into .motion/<photo id> before the still is ingested. They stay
// after the photo is removed, so a restore can render the loops again, and
// go only when Removed is emptied.
//
// Beside Photos/.trash in the app's folder; under the git-ignored photos/ in
// development. Defined here, not in paths.ts, to keep it with what uses it.

export const MOTION_DIR = path.join(PHOTOS_DIR, '.motion');
export const STAGING_DIR = path.join(MOTION_DIR, '.staging');
export const MAX_CLIP_BYTES = 4 * 1024 ** 3;
const STALE_MS = 24 * 60 * 60 * 1000;

/** A clip waiting in staging (its clip.json). */
export interface StagedClip {
  /** As the person's file was called. */
  name: string;
  /** The clip's file name in its staging folder. */
  clip: string;
  probe: Probe;
  /** The proxy's length (the first minute at most): what a recipe is clamped to. */
  duration: number;
  trimmed: boolean;
  createdAt: string;
}

/** A made moving photo's recipe.json, in .motion/<id>. */
export interface KeptRecipe {
  recipe: Recipe;
  duration: number;
  name: string;
  clip: string;
  probe: Pick<Probe, 'duration' | 'width' | 'height' | 'fps' | 'hdr' | 'capturedAt' | 'make' | 'model'>;
  createdAt: string;
}

export const stagingDir = (token: unknown): string | null => (isToken(token) ? path.join(STAGING_DIR, token) : null);
export const keptDir = (id: unknown): string | null => (isToken(id) ? path.join(MOTION_DIR, id) : null);

const exists = (file: string) => fs.access(file).then(() => true, () => false);
const round3 = (n: number) => Math.round(n * 1000) / 1000;

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8')) as T;
  } catch {
    return null;
  }
}

/** The extension a clip keeps on disk: its own when it's a plain one. */
export function clipExt(name: string): string {
  const ext = path.extname(name).toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : '.bin';
}

/** One at a time, in order; one failure doesn't stop the next. */
function serial() {
  let chain: Promise<unknown> = Promise.resolve();
  return <T>(fn: () => Promise<T>): Promise<T> => {
    const run = chain.then(fn, fn);
    chain = run.catch(() => {});
    return run;
  };
}
/** ffmpeg's heavy work, process-wide: a make's still and loops, a restore's loops. */
export const renderQueue = serial();
/** Proxies, in their own line, so a preview doesn't wait behind a 4K render. */
export const proxyQueue = serial();

// One job per token at a time: the same clip sent twice, made twice, or
// dropped while it's being made.
const busy = new Map<string, Promise<unknown>>();
export function oneAtATime<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const run = (busy.get(key) ?? Promise.resolve()).then(fn, fn);
  const tail = run.catch(() => {});
  busy.set(key, tail);
  void tail.then(() => {
    if (busy.get(key) === tail) busy.delete(key);
  });
  return run;
}

/** Staging folders, cut-off uploads and a crashed make's leftovers, untouched for a day. */
export async function sweepStaging(now = Date.now()): Promise<number> {
  let names: string[];
  try {
    names = await fs.readdir(STAGING_DIR);
  } catch {
    return 0;
  }
  let swept = 0;
  for (const name of names) {
    if (!name.startsWith('.incoming-') && !name.startsWith('.tmp-') && !isToken(name)) continue;
    const file = path.join(STAGING_DIR, name);
    try {
      if (now - (await fs.stat(file)).mtimeMs < STALE_MS) continue;
      await fs.rm(file, { recursive: true, force: true });
      swept++;
    } catch {}
  }
  return swept;
}

export class TooLarge extends Error {}

/** Write the body to `file`, hashing as it goes; the token (TooLarge past `limit`). */
export async function streamToFile(body: ReadableStream<Uint8Array>, file: string, limit = MAX_CLIP_BYTES): Promise<string> {
  const hash = createHash('sha256');
  let bytes = 0;
  const meter = new Transform({
    transform(chunk: Buffer, _enc, done) {
      bytes += chunk.length;
      if (bytes > limit) return done(new TooLarge());
      hash.update(chunk);
      done(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(body as unknown as NodeReadableStream), meter, createWriteStream(file));
  return hash.digest('hex').slice(0, 16);
}

export type ClipReply = {
  token: string; name: string; duration: number; width: number; height: number; fps: number; trimmed: boolean;
};
export type AddClipOutcome = ({ status: 'ok' } & ClipReply) | { status: 'too-large' | 'unreadable' | 'too-short' | 'pq' };

const reply = (token: string, s: StagedClip): ClipReply => ({
  token, name: s.name, duration: s.duration, width: s.probe.width, height: s.probe.height, fps: round3(s.probe.fps), trimmed: s.trimmed,
});

export async function readStaged(token: unknown): Promise<StagedClip | null> {
  const dir = stagingDir(token);
  const staged = dir && (await readJson<StagedClip>(path.join(dir, 'clip.json')));
  if (!dir || !staged || typeof staged.clip !== 'string' || staged.clip !== path.basename(staged.clip)) return null;
  return (await exists(path.join(dir, staged.clip))) ? staged : null;
}

/**
 * Take a clip in: stream it to staging, read it, make its proxy. The same
 * clip again (same bytes) gets the same token and its staging folder back.
 */
export async function addClip(body: ReadableStream<Uint8Array>, name: string): Promise<AddClipOutcome> {
  await fs.mkdir(STAGING_DIR, { recursive: true });
  await sweepStaging();
  const incoming = path.join(STAGING_DIR, `.incoming-${randomUUID()}`);
  let token: string;
  try {
    token = await streamToFile(body, incoming);
  } catch (err) {
    await fs.rm(incoming, { force: true });
    if (err instanceof TooLarge) return { status: 'too-large' };
    throw err;
  }
  return oneAtATime(token, () => stage(token, incoming, name));
}

async function stage(token: string, incoming: string, name: string): Promise<AddClipOutcome> {
  const dir = path.join(STAGING_DIR, token);
  const known = await readStaged(token);
  if (known && (await exists(path.join(dir, 'proxy.mp4')))) {
    await fs.rm(incoming, { force: true });
    const now = new Date();
    await fs.utimes(dir, now, now).catch(() => {});
    return { status: 'ok', ...reply(token, { ...known, name }) };
  }
  // Nothing there, or a folder left half made: start it again.
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const clipFile = `clip${clipExt(name)}`;
  const clip = path.join(dir, clipFile);
  await fs.rename(incoming, clip);
  const refuse = async (status: 'unreadable' | 'too-short' | 'pq'): Promise<AddClipOutcome> => {
    await fs.rm(dir, { recursive: true, force: true });
    return { status };
  };

  const probe = await probeClip(clip);
  if (!probe || !probe.width || !probe.height) return refuse('unreadable');
  if (probe.duration < MIN_LOOP) return refuse('too-short');
  if (probe.hdr === 'pq') return refuse('pq');
  const proxy = path.join(dir, 'proxy.mp4');
  try {
    await proxyQueue(() => makeProxy(clip, `${proxy}.part`, probe));
    await fs.rename(`${proxy}.part`, proxy);
  } catch (err) {
    console.warn('[motion] proxy failed', err instanceof Error ? err.message : err);
    return refuse('unreadable');
  }
  const proxyLength = (await probeClip(proxy))?.duration;
  const staged: StagedClip = {
    name,
    clip: clipFile,
    probe,
    duration: round3(proxyLength || Math.min(probe.duration, PROXY_SECONDS)),
    trimmed: probe.duration > PROXY_SECONDS,
    createdAt: new Date().toISOString(),
  };
  await fs.writeFile(path.join(dir, 'clip.json'), JSON.stringify(staged, null, 2));
  return { status: 'ok', ...reply(token, staged) };
}

/** The proxy the page brushes on. */
export async function proxyFile(token: unknown): Promise<{ file: string; size: number } | null> {
  const dir = stagingDir(token);
  if (!dir) return null;
  const file = path.join(dir, 'proxy.mp4');
  try {
    const st = await fs.stat(file);
    return st.isFile() ? { file, size: st.size } : null;
  } catch {
    return null;
  }
}

/** Drop a clip from staging; a make of it in progress finishes first. */
export function dropStaging(token: unknown): Promise<boolean> {
  if (!isToken(token)) return Promise.resolve(false);
  return oneAtATime(token, () => removeStaging(token));
}

/** The same, for a caller already holding the token's turn (a make). */
export async function removeStaging(token: string): Promise<boolean> {
  const dir = stagingDir(token);
  if (!dir) return false;
  await fs.rm(dir, { recursive: true, force: true });
  return true;
}

export interface LoopsJob {
  id: string;
  clip: string;
  plan: LoopPlan;
  maskPng: string;
  /** The still's width: which loop widths it gets (./loops.ts). */
  stillWidth: number;
  probe: Probe;
}

/** Loops rendered under temporary names, not yet in place. */
export interface PendingLoops {
  motion: Motion;
  /** Rename every one over its final name, in one go. */
  commit(): Promise<void>;
  /** Delete the temporary files; nothing already in place is touched. */
  discard(): Promise<void>;
}

/**
 * Render every loop a still of this width gets, into IMG_DIR under temporary
 * names, then at 60 fps where macOS can (./smooth.ts), at half speed when the
 * plan is slow. Only when all of them are made can they be committed over the
 * final names, so a re-make that fails half way leaves the photo's old loops as
 * they were. On a failure here, only this call's temporary files are deleted.
 */
export async function renderLoops(
  job: LoopsJob,
  render: typeof renderLoop = renderLoop,
  smooth: (files: string[], slow: boolean) => Promise<number | null> = smoothInPlace,
): Promise<PendingLoops> {
  await fs.mkdir(IMG_DIR, { recursive: true });
  const temps: { part: string; file: string }[] = [];
  const discard = () => Promise.all(temps.map((t) => fs.rm(t.part, { force: true }).catch(() => {}))).then(() => {});
  try {
    const loops: Motion['loops'] = [];
    let duration = 0;
    for (const tag of expectedLoopTags(job.stillWidth)) {
      const name = loopName(job.id, tag);
      // A dotfile: never served, never audited. Ending in .mp4 for AVFoundation (./smooth.ts).
      const part = path.join(IMG_DIR, `.${name}.${randomUUID().slice(0, 8)}.part.mp4`);
      temps.push({ part, file: path.join(IMG_DIR, name) });
      const made = await render(
        { clip: job.clip, plan: job.plan, maskPng: job.maskPng, width: tag === 'full' ? job.stillWidth : tag, out: part },
        job.probe,
      );
      loops.push({ width: made.width, mp4: imgUrl(name) });
      duration = made.duration;
    }
    const slow = job.plan.slow === true;
    const smoothed = await smooth(temps.map((t) => t.part), slow);
    if (slow && smoothed === null) throw new Error('couldn’t slow the loops');
    // Kept at the clip's rate when they can't be made smooth.
    const fps = smoothed ?? outputFps(job.probe.fps);
    if (slow) duration = Math.round(duration * SLOW * 1000) / 1000;
    const motion = { loops: loops.sort((a, b) => a.width - b.width), duration, fps };
    const commit = async () => {
      for (const t of temps) await fs.rename(t.part, t.file);
    };
    return { motion, commit, discard };
  } catch (err) {
    await discard();
    throw err;
  }
}

const recipeOf = (plan: LoopPlan, staged: StagedClip): KeptRecipe => {
  const { duration, width, height, fps, hdr, capturedAt, make, model } = staged.probe;
  return {
    recipe: { start: plan.start, end: plan.end, still: plan.still, ...(plan.slow ? { slow: true } : {}) },
    duration: staged.duration,
    name: staged.name,
    clip: staged.clip,
    probe: { duration, width, height, fps, hdr, capturedAt, make, model },
    createdAt: new Date().toISOString(),
  };
};

/** A kept folder put in place: `undo` puts back what was there, `done` lets it go. */
export interface Kept {
  undo(): Promise<void>;
  done(): Promise<void>;
}

/**
 * Before ingest: the clip and mask, cloned from staging (APFS clone, or a
 * copy), and the recipe, into .motion/<id>. Built beside it and swapped in, so
 * a failure leaves the folder that was there before. Staging is left whole.
 */
export async function keepFiles(token: string, id: string, plan: LoopPlan, staged: StagedClip): Promise<Kept> {
  const from = stagingDir(token);
  const to = keptDir(id);
  if (!from || !to) throw new Error(`not a token or id: ${token} ${id}`);
  const pending = path.join(STAGING_DIR, `.tmp-keep-${randomUUID()}`);
  try {
    await fs.mkdir(pending, { recursive: true });
    for (const file of [staged.clip, 'mask.png']) {
      await fs.copyFile(path.join(from, file), path.join(pending, file), fsConstants.COPYFILE_FICLONE);
    }
    await fs.writeFile(path.join(pending, 'recipe.json'), JSON.stringify(recipeOf(plan, staged), null, 2));
    await fs.mkdir(MOTION_DIR, { recursive: true });
  } catch (err) {
    await fs.rm(pending, { recursive: true, force: true });
    throw err;
  }
  const old = (await exists(to)) ? path.join(STAGING_DIR, `.tmp-old-${randomUUID()}`) : null;
  if (old) await fs.rename(to, old);
  try {
    await fs.rename(pending, to);
  } catch (err) {
    if (old) await fs.rename(old, to);
    await fs.rm(pending, { recursive: true, force: true });
    throw err;
  }
  return {
    undo: async () => {
      await fs.rm(to, { recursive: true, force: true });
      if (old) await fs.rename(old, to);
    },
    done: async () => {
      if (old) await fs.rm(old, { recursive: true, force: true });
    },
  };
}

/**
 * A restored photo's loops, rendered again from its kept clip, mask and
 * recipe. Null when it was never a moving photo (or what it needs is gone).
 */
export async function reattachMotion(id: string): Promise<Motion | null> {
  const dir = keptDir(id);
  const kept = dir && (await readJson<KeptRecipe>(path.join(dir, 'recipe.json')));
  if (!dir || !kept || typeof kept.clip !== 'string') return null;
  const photo = (await readStore()).find((p) => p.id === id);
  if (!photo) return null;
  // Still listed with every loop on disk (a removal that stopped half way).
  if (photo.motion?.loops.length && (await Promise.all(photo.motion.loops.map((l) => exists(path.join(IMG_DIR, path.basename(l.mp4)))))).every(Boolean)) {
    return photo.motion;
  }
  const plan = normaliseRecipe(kept.recipe, kept.duration);
  const clip = path.join(dir, path.basename(kept.clip));
  const probe = plan && (await probeClip(clip));
  if (!plan || !probe) return null;
  const pending = await renderQueue(() =>
    renderLoops({ id, clip, plan, maskPng: path.join(dir, 'mask.png'), stillWidth: photo.width, probe }),
  );
  if (!(await setMotion(id, pending.motion))) {
    await pending.discard();
    return null;
  }
  await pending.commit();
  return pending.motion;
}

/** Delete .motion/<id> for good, unless that photo is in the archive. */
export async function forgetMotion(id: string): Promise<boolean> {
  const dir = keptDir(id);
  if (!dir || (await readStore()).some((p) => p.id === id)) return false;
  await fs.rm(dir, { recursive: true, force: true });
  return true;
}
