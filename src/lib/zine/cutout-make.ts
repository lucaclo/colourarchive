/**
 * A zine cut-out (#218), made on the Mac: a photo's subject alone as a PNG with
 * transparency, at print size, trimmed to the subject, kept with the zine's
 * other files (zine-store.ts) under a `cut-…` key.
 *
 * The subject is lifted here with stillMask at the size it prints, not taken
 * from the photo's cover mask (cover-mask.ts): that one is 1280 px wide, short
 * of 300 dpi across a page, and it is null when the subject fills more than
 * half the picture, which is a cover's rule (a facade would hide the title) and
 * no reason to refuse a cut-out. A cut-out's own rule is only that there is a
 * subject: at least 1% of the picture.
 *
 * Two lifts: a quick one at the mask's usual width finds the subject and how
 * wide it is, then the photo is lifted again wide enough that the subject alone
 * comes out at print size (cutout.ts liftWidth), when the photo has the pixels.
 */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { PHOTOS_DIR, ZINE_PHOTOS_DIR } from '../paths';
import { readStore } from '../manifest';
import { maskSource } from '../motion/cover-mask';
import { STILL_MASK_WIDTH, stillMask } from '../motion/still-mask';
import { oneAtATime, renderQueue } from '../motion/store';
import { cutoutPath, isPhotoKey, photoPath, newCutoutKey } from '../zine-store';
import { MIN_SUBJECT, cleanEdge, coverage, liftWidth, printWidth, trimBox } from './cutout';

export type CutoutSource = { kind: 'archive' | 'local'; id: string };

export type CutoutOutcome =
  | { status: 'ok'; key: string; w: number; h: number }
  | { status: 'none' }
  | { status: 'missing' }
  | { status: 'unavailable' };

const NONE_FILE = (dir: string) => path.join(dir, 'no-subject.json');

/** Photos tried for a cut-out where nothing was found, so the picker keeps them greyed. */
export async function noSubjects(dir = ZINE_PHOTOS_DIR): Promise<string[]> {
  try {
    const list: unknown = JSON.parse(await fs.readFile(NONE_FILE(dir), 'utf8'));
    return Array.isArray(list) ? list.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

async function rememberNone(id: string, dir: string) {
  const list = await noSubjects(dir);
  if (list.includes(id)) return;
  await fs.mkdir(dir, { recursive: true });
  const tmp = `${NONE_FILE(dir)}.${randomUUID().slice(0, 8)}.part`;
  await fs.writeFile(tmp, JSON.stringify([...list, id]));
  await fs.rename(tmp, NONE_FILE(dir));
}

/** The photo's largest readable file: the original, else its widest derivative; a device photo's JPEG. */
async function sourceFile(src: CutoutSource, dir: string): Promise<string | null> {
  if (src.kind === 'local') {
    if (!isPhotoKey(src.id)) return null;
    const file = photoPath(src.id, dir);
    return (await readable(file)) ? file : null;
  }
  const photo = (await readStore()).find((p) => p.id === src.id);
  if (!photo) return null;
  const original = path.join(PHOTOS_DIR, photo.filename);
  if (await readable(original)) return original;
  const widest = maskSource(photo);
  return widest && (await readable(widest)) ? widest : null;
}

/** sharp can read it (a RAW original can't be, and falls back to the derivative). */
async function readable(file: string): Promise<boolean> {
  try {
    const m = await sharp(file, { failOn: 'none' }).metadata();
    return Boolean(m.width && m.height);
  } catch {
    return false;
  }
}

/** The photo upright, `width` wide, as a PNG the helper and sharp both read the same way. */
async function upright(file: string, width: number, out: string): Promise<{ w: number; h: number }> {
  const info = await sharp(file, { failOn: 'none' }).rotate().resize({ width, withoutEnlargement: true }).toColorspace('srgb').removeAlpha().png({ compressionLevel: 1 }).toFile(out);
  return { w: info.width, h: info.height };
}

/** A mask PNG's alpha, `w` × `h`. */
async function maskAlpha(png: string, w: number, h: number): Promise<Uint8Array> {
  const buf = await sharp(png).resize(w, h, { fit: 'fill' }).ensureAlpha().extractChannel(3).raw().toBuffer();
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

/** Make a cut-out of a book photo or a device photo. */
export function makeCutout(src: CutoutSource, dir = ZINE_PHOTOS_DIR): Promise<CutoutOutcome> {
  return oneAtATime(`zine-cutout:${src.kind}:${src.id}`, async (): Promise<CutoutOutcome> => {
    const file = await sourceFile(src, dir);
    if (!file) return { status: 'missing' };
    const work = await fs.mkdtemp(path.join(os.tmpdir(), 'zine-cutout-'));
    try {
      const meta = await sharp(file, { failOn: 'none' }).rotate().metadata();
      // .rotate() doesn't change metadata's numbers: a turned photo's width is its height.
      const turned = (meta.orientation ?? 1) >= 5;
      const srcW = (turned ? meta.height : meta.width) ?? 0;

      // A quick look: is there a subject, and how much of the width is it?
      const small = path.join(work, 'small.png');
      const smallSize = await upright(file, Math.min(srcW, STILL_MASK_WIDTH), small);
      const firstMask = path.join(work, 'small-mask.png');
      const first = await renderQueue(() => stillMask(small, firstMask, { width: smallSize.w }));
      if (first.status === 'unavailable') return { status: 'unavailable' };
      const a0 = await maskAlpha(firstMask, first.width, first.height);
      const box0 = trimBox(a0, first.width, first.height, 128, 0, 0);
      if (!first.stats.subject || coverage(a0) < MIN_SUBJECT || !box0) {
        await rememberNone(src.id, dir);
        console.log(`[zine] cut-out ${src.id}: no subject`);
        return { status: 'none' };
      }

      // Lifted again wide enough for the subject to print at 300 dpi, if the photo has it.
      const width = liftWidth(srcW, box0.w / first.width);
      let picture = small;
      let mask = firstMask;
      let size = { w: first.width, h: first.height };
      if (width > first.width * 1.05) {
        picture = path.join(work, 'big.png');
        await upright(file, width, picture);
        mask = path.join(work, 'big-mask.png');
        const again = await renderQueue(() => stillMask(picture, mask, { width }));
        if (again.status === 'unavailable') return { status: 'unavailable' };
        size = { w: again.width, h: again.height };
      }

      const raw = await maskAlpha(mask, size.w, size.h);
      const box = trimBox(raw, size.w, size.h);
      if (!box) {
        await rememberNone(src.id, dir);
        return { status: 'none' };
      }
      const rgb = await sharp(picture).resize(size.w, size.h, { fit: 'fill' }).extract({ left: box.x, top: box.y, width: box.w, height: box.h }).ensureAlpha().raw().toBuffer();
      const rgba = new Uint8Array(rgb.buffer, rgb.byteOffset, rgb.length);
      const cut = new Uint8Array(box.w * box.h);
      for (let y = 0; y < box.h; y++) cut.set(raw.subarray((box.y + y) * size.w + box.x, (box.y + y) * size.w + box.x + box.w), y * box.w);
      cleanEdge(rgba, cut, box.w, box.h);

      const key = newCutoutKey();
      const outW = printWidth(box.w);
      const dest = cutoutPath(key, dir);
      await fs.mkdir(dir, { recursive: true });
      const part = `${dest}.${randomUUID().slice(0, 8)}.part`;
      const info = await sharp(rgba, { raw: { width: box.w, height: box.h, channels: 4 } })
        .resize({ width: outW, withoutEnlargement: true })
        .png({ compressionLevel: 6 })
        .toFile(part);
      await fs.rename(part, dest);
      console.log(`[zine] cut-out ${src.id}: ${info.width}×${info.height} from a ${size.w}px lift`);
      return { status: 'ok', key, w: info.width, h: info.height };
    } finally {
      await fs.rm(work, { recursive: true, force: true });
    }
  });
}
