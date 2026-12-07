/**
 * A kept spot's picture when it has no reference photo (issue #173): one
 * satellite tile at the pin, from Scout's own source with its ancestor rule
 * (never Esri's grey placeholder), drawn small to a canvas and kept as a blob
 * URL for the page's life. No map render per row.
 */

import { latToTileY, lonToTileX, quadrantIn, TILE_SIZE } from '../terrain';
import { fetchEsriTile, findImagery } from './satellite-protocol';

const ZOOM = 16;
/** Twice the 40 px box, for a sharp picture on a 2× screen. */
const OUT = 80;

const crops = new Map<string, Promise<string | null>>();
/** The crops already made, so a list drawn again shows them at once. */
const made = new Map<string, string | null>();

async function crop(lat: number, lon: number): Promise<string | null> {
  const tile = { z: ZOOM, x: Math.floor(lonToTileX(lon, ZOOM)), y: Math.floor(latToTileY(lat, ZOOM)) };
  const found = await findImagery(tile, fetchEsriTile);
  if (!found) return null;
  const image = await createImageBitmap(new Blob([found.bytes]));
  const canvas = document.createElement('canvas');
  canvas.width = OUT;
  canvas.height = OUT;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  // From an ancestor, the quadrant this tile would have been.
  const square = found.levels === 0
    ? { x: 0, y: 0, size: image.width }
    : quadrantIn(tile, found.levels, image.width || TILE_SIZE);
  context.drawImage(image, square.x, square.y, square.size, square.size, 0, 0, OUT, OUT);
  image.close?.();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return blob ? URL.createObjectURL(blob) : null;
}

/** The satellite picture for the spot keyed `key`, or null where there's none. Never rejects. */
export function satellitePicture(key: string, lat: number, lon: number): Promise<string | null> {
  let work = crops.get(key);
  if (!work) {
    work = crop(lat, lon)
      .catch((err) => {
        console.warn('[scout] kept spot picture', err);
        return null;
      })
      .then((url) => {
        made.set(key, url);
        return url;
      });
    crops.set(key, work);
  }
  return work;
}

/** The crop for `key` if it's made: a URL, null for none, undefined while it's still coming. */
export const knownPicture = (key: string): string | null | undefined => made.get(key);
