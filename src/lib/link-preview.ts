// A photo's own link preview (S11, `/p/<id>/preview.jpg`): the picture a
// message or a post shows when someone shares the photo's link. 1200 × 630,
// the size link cards are drawn at; the photo whole inside it (letterboxed,
// never cropped), on the dark ground the viewer puts behind that photo:
// photo-tint.ts's VIEWER_TINT from the same swatches the frame carries, or the
// viewer's plain dark for a photo with no colour to give. A JPEG, since some
// crawlers still don't unfurl AVIF. Nothing but pixels: no place, no name.

import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { oklchToHex } from './colour-search';
import { IMG_DIR } from './paths';
import type { Photo } from './types';
import { parseSwatchAttr, tintFrom, VIEWER_TINT } from './ui/photo-tint';

export const PREVIEW_W = 1200;
export const PREVIEW_H = 630;
/** The viewer's ground with no tint: `color-mix(in oklab, var(--bg) 96%, #000)` (global.css `.lb-room`). */
export const PLAIN_GROUND = '#0f0e0d';

type Previewed = Pick<Photo, 'id' | 'width' | 'height' | 'palette' | 'derivatives'>;

/** The frame's `data-swatches` (index.astro), which the viewer tints from. */
export const swatchAttr = (p: Pick<Photo, 'palette'>): string =>
  (p.palette ?? []).map((s) => `${oklchToHex(s)}:${s.share}`).join(',');

/** The ground behind the photo: the viewer's own, for this photo. */
export function previewGround(p: Pick<Photo, 'palette'>): string {
  return tintFrom(parseSwatchAttr(swatchAttr(p)), VIEWER_TINT)?.base ?? PLAIN_GROUND;
}

/** The photo's box inside the card: as large as fits, its own shape, centred. */
export function fitInside(width: number, height: number, boxW = PREVIEW_W, boxH = PREVIEW_H) {
  const k = Math.min(boxW / width, boxH / height);
  const w = Math.min(boxW, Math.max(1, Math.round(width * k)));
  const h = Math.min(boxH, Math.max(1, Math.round(height * k)));
  return { width: w, height: h, left: Math.floor((boxW - w) / 2), top: Math.floor((boxH - h) / 2) };
}

/** The smallest derivative at least as wide as the box it fills, else the largest. */
export function sourceFor(p: Previewed): string | null {
  const need = fitInside(p.width, p.height).width;
  const sizes = [...p.derivatives].sort((a, b) => a.width - b.width);
  const pick = sizes.find((d) => d.width >= need) ?? sizes.at(-1);
  return pick ? path.join(IMG_DIR, path.basename(pick.avif)) : null;
}

/** The card as JPEG bytes. With no file to draw from (CI's fixture), the ground alone. */
export async function previewJpeg(p: Previewed, file: string | null = sourceFor(p)): Promise<Buffer> {
  const ground = previewGround(p);
  const card = sharp({ create: { width: PREVIEW_W, height: PREVIEW_H, channels: 3, background: ground } });
  const source = file ? await fs.readFile(file).catch(() => null) : null;
  if (!source) {
    console.warn(`[link-preview] no picture for ${p.id}; its card is the ground alone.`);
    return card.jpeg({ quality: 86, mozjpeg: true }).toBuffer();
  }
  const box = fitInside(p.width, p.height);
  const photo = await sharp(source).rotate().resize(box.width, box.height, { fit: 'fill' }).toColourspace('srgb').toBuffer();
  return card
    .composite([{ input: photo, left: box.left, top: box.top }])
    .jpeg({ quality: 86, mozjpeg: true })
    .toBuffer();
}
