/**
 * The photo behind "Colour Archive" on the home page, picked by hand (a photo's id in
 * `cover.json`). None until one is picked, and none again if the photo leaves the
 * archive: the cover is then the page's own black. `scroll`: a moving cover plays as
 * you scroll rather than on its own (lib/ui/cover-motion.ts); it stays when the photo changes.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { COVER_PATH } from './paths';

export interface HomeCover { id: string | null; scroll: boolean }

export async function readHomeCoverChoice(file = COVER_PATH): Promise<HomeCover> {
  try {
    const { id, scroll } = JSON.parse(await fs.readFile(file, 'utf8')) ?? {};
    return { id: typeof id === 'string' ? id : null, scroll: scroll === true };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[cover] could not read', err);
    return { id: null, scroll: false };
  }
}

export async function readHomeCover(file = COVER_PATH): Promise<string | null> {
  return (await readHomeCoverChoice(file)).id;
}

async function write(next: HomeCover, file: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(next.scroll ? next : { id: next.id }));
  await fs.rename(tmp, file);
}

export async function writeHomeCover(id: string | null, file = COVER_PATH): Promise<void> {
  await write({ ...(await readHomeCoverChoice(file)), id }, file);
}

/** Plays as you scroll, on or off; the photo stays. */
export async function writeHomeScroll(scroll: boolean, file = COVER_PATH): Promise<void> {
  await write({ ...(await readHomeCoverChoice(file)), scroll }, file);
}
