/**
 * The photo behind "Colour Archive" on the home page, picked by hand (a photo's id in
 * `cover.json`). None until one is picked, and none again if the photo leaves the
 * archive: the cover is then the page's own black. `scroll`: a moving cover plays as
 * you scroll rather than on its own (lib/ui/cover-motion.ts); `title`, how a moving one treats its
 * title (lib/cover-title.ts). Both stay when the photo changes.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fieldsOf, titleOf, type CoverTitle } from './cover-title';
import { COVER_PATH } from './paths';

export interface HomeCover { id: string | null; scroll: boolean; title: CoverTitle }

export async function readHomeCoverChoice(file = COVER_PATH): Promise<HomeCover> {
  try {
    const raw = JSON.parse(await fs.readFile(file, 'utf8')) ?? {};
    return { id: typeof raw.id === 'string' ? raw.id : null, scroll: raw.scroll === true, title: titleOf(raw) };
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.error('[cover] could not read', err);
    return { id: null, scroll: false, title: titleOf({}) };
  }
}

export async function readHomeCover(file = COVER_PATH): Promise<string | null> {
  return (await readHomeCoverChoice(file)).id;
}

async function write(next: HomeCover, file: string): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify({ id: next.id, ...(next.scroll ? { scroll: true } : {}), ...fieldsOf(next.title) }));
  await fs.rename(tmp, file);
}

export async function writeHomeCover(id: string | null, file = COVER_PATH): Promise<void> {
  await write({ ...(await readHomeCoverChoice(file)), id }, file);
}

/** Plays as you scroll, on or off; the photo stays. */
export async function writeHomeScroll(scroll: boolean, file = COVER_PATH): Promise<void> {
  await write({ ...(await readHomeCoverChoice(file)), scroll }, file);
}

/** How a moving cover treats its title; the photo stays. */
export async function writeHomeTitle(title: Partial<CoverTitle>, file = COVER_PATH): Promise<CoverTitle> {
  const now = await readHomeCoverChoice(file);
  const next = { ...now.title, ...title };
  await write({ ...now, title: next }, file);
  return next;
}
