// A still photo's cover mask (`<id>-cover-mask.png`, `photo.coverMask`): its subject,
// lifted once on the Mac the first time the photo is a cover (still-mask.ts), so
// the cover draws the subject again in front of its title (lib/ui/cover-still.ts).
// No subject worth cutting (stillWorthCutting): null, kept, never asked again.
// A moving photo never gets one: its cover video does the job (cover.ts).

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { IMG_DIR, imgUrl } from '../paths';
import { readStore, setCoverMask } from '../manifest';
import type { Photo } from '../types';
import type { MaskStats } from './cover';
import { coverMaskName, stillMask, stillWorthCutting } from './still-mask';
import { oneAtATime, renderQueue } from './store';

export type CoverMask = NonNullable<Photo['coverMask']>;

/** What's kept of a lifted mask: the PNG's record, or null when it isn't worth a cut-out. */
export const maskRecord = (id: string, stats: MaskStats, width: number, height: number): CoverMask | null =>
  stillWorthCutting(stats) ? { png: imgUrl(coverMaskName(id)), width, height } : null;

/** The still's widest derivative: oriented as the page shows it, and quick to read. */
export const maskSource = (photo: Pick<Photo, 'derivatives'>): string | null => {
  const widest = [...photo.derivatives].sort((a, b) => b.width - a.width)[0];
  return widest?.avif ? path.join(IMG_DIR, path.basename(widest.avif)) : null;
};

export type CoverMaskOutcome =
  | { status: 'ok'; mask: CoverMask | null }
  | { status: 'missing' }
  | { status: 'moving' }
  | { status: 'unavailable' };

/** A still's cover mask, made if it hasn't been (about a third of a second). */
export function makeCoverMask(id: string): Promise<CoverMaskOutcome> {
  return oneAtATime(`cover-mask:${id}`, async (): Promise<CoverMaskOutcome> => {
    const photo = (await readStore()).find((p) => p.id === id);
    if (!photo) return { status: 'missing' };
    if (photo.motion) return { status: 'moving' };
    if (photo.coverMask !== undefined) return { status: 'ok', mask: photo.coverMask };
    const src = maskSource(photo);
    if (!src) return { status: 'missing' };

    const name = coverMaskName(id);
    const part = path.join(IMG_DIR, `.${name}.${randomUUID().slice(0, 8)}.part.png`);
    try {
      const made = await renderQueue(() => stillMask(src, part));
      if (made.status === 'unavailable') return { status: 'unavailable' };
      const mask = maskRecord(id, made.stats, made.width, made.height);
      console.log(`[cover] ${id}: still, ${mask ? 'subject' : 'no subject'} (${(made.stats.coverage * 100).toFixed(1)}% covered)`);
      if (mask) await fs.rename(part, path.join(IMG_DIR, name));
      if (!(await setCoverMask(id, mask))) {
        if (mask) await fs.rm(path.join(IMG_DIR, name), { force: true });
        return { status: 'missing' };
      }
      return { status: 'ok', mask };
    } finally {
      await fs.rm(part, { force: true });
    }
  });
}
