/**
 * The photo behind "Colour Archive" on the home page, picked by hand (a photo's id in
 * `cover.json`). None until one is picked, and none again if the photo leaves the
 * archive: the cover is then the page's own black.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { COVER_PATH } from './paths';

export async function readHomeCover(file = COVER_PATH): Promise<string | null> {
  try {
    const { id } = JSON.parse(await fs.readFile(file, 'utf8')) ?? {};
    return typeof id === 'string' ? id : null;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[cover] could not read', err);
    return null;
  }
}

export async function writeHomeCover(id: string | null, file = COVER_PATH): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ id }));
  await fs.rename(tmp, file);
}
