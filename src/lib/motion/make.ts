import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { oklchCss } from '../color';
import { hashBuffer } from '../ingest';
import { ingestBatch, type IngestResult } from '../ingest-batch';
import { setMotion } from '../manifest';
import type { Manifest } from '../types';
import { isToken, normaliseRecipe } from './recipe';
import { renderStill } from './render';
import { stillJpeg } from './still';
import { keepFiles, oneAtATime, readStaged, removeStaging, renderLoops, renderQueue, stagingDir, type PendingLoops } from './store';

// Make a moving photo from a staged clip: the still JPEG (which is the photo,
// for everything else in the archive), its loops, then the still through the
// normal ingest pipeline carrying `motion`.

/** An upload row; `replaced` when the photo was already a moving photo and got new loops. */
export type MadeRow = IngestResult & { replaced?: boolean };

export type MakeOutcome =
  | { status: 'ok'; added: number; results: MadeRow[] }
  | { status: 'missing' | 'bad-mask' | 'blank-mask' | 'bad-recipe' }
  | { status: 'failed'; error: string };

const MASK_PREFIX = 'data:image/png;base64,';
const MAX_MASK_BYTES = 32 * 1024 * 1024;
/** Brightest pixel below this: nothing was brushed. */
const BLANK_MAX = 16;

/** The mask as a flat greyscale PNG (transparent counts as black), or why not. */
export async function readMask(dataUrl: unknown): Promise<Buffer | 'bad' | 'blank'> {
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith(MASK_PREFIX)) return 'bad';
  const raw = Buffer.from(dataUrl.slice(MASK_PREFIX.length), 'base64');
  if (raw.length === 0 || raw.length > MAX_MASK_BYTES) return 'bad';
  try {
    if ((await sharp(raw).metadata()).format !== 'png') return 'bad';
    const grey = await sharp(raw).flatten({ background: '#000000' }).toColourspace('b-w').png().toBuffer();
    const { channels } = await sharp(grey).stats();
    return channels[0].max < BLANK_MAX ? 'blank' : grey;
  } catch {
    return 'bad';
  }
}

/** The still's name: the clip's, as a JPEG. */
const stillName = (clipName: string) => `${path.basename(clipName, path.extname(clipName)) || 'moving'}.jpg`;

class Refused extends Error {}

export function makeMotion(body: unknown): Promise<MakeOutcome> {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
  const token = b.token;
  if (!isToken(token)) return Promise.resolve({ status: 'missing' });
  return oneAtATime(token, () => make(token, b));
}

async function make(token: string, b: Record<string, unknown>): Promise<MakeOutcome> {
  const dir = stagingDir(token);
  const staged = await readStaged(token);
  if (!dir || !staged) return { status: 'missing' };
  const mask = await readMask(b.mask);
  if (mask === 'bad') return { status: 'bad-mask' };
  if (mask === 'blank') return { status: 'blank-mask' };
  const plan = normaliseRecipe({ start: b.start, end: b.end, still: b.still, slow: b.slow }, staged.duration);
  if (!plan) return { status: 'bad-recipe' };

  const clip = path.join(dir, staged.clip);
  const maskPng = path.join(dir, 'mask.png');
  let pending: PendingLoops | undefined;
  try {
    await fs.writeFile(maskPng, mask);
    // 1. The still, and the id saveOriginal will give it. 2. Its loops under
    // temporary names. One render at a time across the app.
    const made = await renderQueue(async () => {
      const jpeg = await stillJpeg(await renderStill(clip, plan.still, staged.probe), staged.probe);
      const id = hashBuffer(jpeg);
      const { width = 0 } = await sharp(jpeg).metadata();
      return { jpeg, id, loops: await renderLoops({ id, clip, plan, maskPng, stillWidth: width, probe: staged.probe }) };
    });
    pending = made.loops;
    const { jpeg, id } = made;
    // 3. What a restore needs, kept before the photo exists. If this fails,
    // nothing is ingested.
    const kept = await keepFiles(token, id, plan, staged);
    // 4. The still into the archive carrying the loops, or, when it's already
    // there, the new loops onto it.
    let row: MadeRow;
    try {
      const [result] = await ingestBatch([{ name: stillName(staged.name), read: async () => jpeg, motion: pending.motion }]);
      if (result?.status === 'skipped') {
        const manifest = await setMotion(id, pending.motion);
        if (!manifest) throw new Error(`${id} came back skipped but isn’t in the store`);
        row = replacedRow(result, id, manifest);
      } else if (result?.status === 'added') {
        row = result;
      } else {
        throw new Refused(result?.error ?? 'Couldn’t add this one');
      }
    } catch (err) {
      await kept.undo().catch((e) => console.warn('[motion] couldn’t put back .motion for', id, e));
      throw err;
    }
    await kept.done().catch((e) => console.warn('[motion] old .motion left in staging for', id, e));
    // 5. The new loops over the old, all at once. Staging goes last.
    await pending.commit();
    await removeStaging(token).catch((e) => console.warn('[motion] staging left for', token, e));
    return { status: 'ok', added: 1, results: [row] };
  } catch (err) {
    console.error('[motion] make failed', err);
    await pending?.discard();
    return { status: 'failed', error: err instanceof Refused ? err.message : 'Couldn’t make it' };
  }
}

/** The row for a re-make, filled in from the photo as it stands. */
function replacedRow(result: IngestResult, id: string, manifest: Manifest): MadeRow {
  const chapter = manifest.chapters.find((c) => c.photos.some((p) => p.id === id));
  const photo = chapter?.photos.find((p) => p.id === id);
  if (!chapter || !photo) return { ...result, status: 'added', replaced: true };
  return {
    ...result,
    filename: photo.filename,
    chapterKey: chapter.key,
    chapterName: chapter.name,
    swatch: oklchCss(photo.oklch),
    medium: photo.medium ?? '', // none yet (#109)
    status: 'added',
    replaced: true,
    thumb: photo.derivatives[0]?.avif,
    placeholder: photo.placeholder,
    genre: photo.genre ?? '',
  };
}
