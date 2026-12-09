// The subject of a moving cover, brushed by hand: what the title slides out from
// behind when Vision's own steady subject isn't the right one, or there's none (a dark
// pagoda Vision never lifts). The page sends a PNG whose alpha is what was brushed, the
// whole frame; it's kept as `<id>-cover-brush.png`, white, at most BRUSH_MAX wide.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { IMG_DIR, imgUrl } from '../paths';
import { readStore, setCoverBrush } from '../manifest';

export const brushName = (id: string): string => `${id}-cover-brush.png`;
export const BRUSH_MAX = 2048;
/** The most a brushed PNG may be, as sent. */
export const BRUSH_BYTES = 8 * 1024 * 1024;

/** `data:image/png;base64,…` as bytes; null when it isn't one, or is too big. */
export function pngOfDataUrl(v: unknown): Buffer | null {
  if (typeof v !== 'string') return null;
  const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(v);
  if (!m || (m[1].length * 3) / 4 > BRUSH_BYTES) return null;
  return Buffer.from(m[1], 'base64');
}

export type BrushOutcome =
  | { status: 'ok'; brush: { png: string; width: number; height: number } | null }
  | { status: 'missing' }
  | { status: 'bad'; error: string };

/** Keeps `png` as photo `id`'s brushed subject, or with null takes it away. */
export async function saveCoverBrush(id: string, png: Buffer | null): Promise<BrushOutcome> {
  const photo = (await readStore()).find((p) => p.id === id);
  if (!photo?.motion) return { status: 'missing' };
  const at = path.join(IMG_DIR, brushName(id));
  if (!png) {
    if (!(await setCoverBrush(id, null))) return { status: 'missing' };
    await fs.rm(at, { force: true });
    return { status: 'ok', brush: null };
  }
  let alpha: { data: Buffer; info: sharp.OutputInfo };
  try {
    alpha = await sharp(png, { limitInputPixels: 64e6 })
      .resize({ width: BRUSH_MAX, withoutEnlargement: true })
      .ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  } catch {
    return { status: 'bad', error: 'Not a picture' };
  }
  const { width, height } = alpha.info;
  if (!alpha.data.some((v) => v > 127)) return { status: 'bad', error: 'Nothing brushed' };
  const white = await sharp({ create: { width, height, channels: 3, background: '#fff' } })
    .joinChannel(alpha.data, { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9 }).toBuffer();
  const part = `${at}.${process.pid}.part`;
  await fs.writeFile(part, white);
  await fs.rename(part, at);
  // A ?v= of its own: brushed again, it's the same name.
  const brush = { png: `${imgUrl(brushName(id))}?v=${Date.now().toString(36)}`, width, height };
  if (!(await setCoverBrush(id, brush))) {
    await fs.rm(at, { force: true });
    return { status: 'missing' };
  }
  return { status: 'ok', brush };
}
