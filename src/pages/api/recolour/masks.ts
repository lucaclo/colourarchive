import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readInspStore } from '../../../lib/inspiration';
import { INSPIRATION_DIR } from '../../../lib/paths';
import { isToken, openImport } from '../../../lib/recolour/imports';
import { MasksUnavailable, masksFor, masksHelper } from '../../../lib/recolour/masks';
import { fail, findSource } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour's masks (#231 W8): where the sky, people and plants are. GET
// ?id=<archive photo>, ?token=<import> or ?board=<Inspiration picture>
// answers a PNG at the sheet's picture's size (R sky, G people, B plants,
// soft), with `x-masks: {"sky":…,"people":…,"plants":…}`, each matte's share
// of the picture. Made on this Mac (lib/recolour/masks.ts) and kept; the first
// ever waits for the model to download. 501 where there's no Swift.

const share = (v: number): number => Math.round(v * 10000) / 10000;

export const GET: APIRoute = async ({ url }) => {
  const id = url.searchParams.get('id');
  const token = url.searchParams.get('token');
  const board = url.searchParams.get('board');
  if (!id && token === null && !board) return fail('Expected a photo id, token or board picture', 400);

  let file: string;
  let preview = false;
  if (token !== null) {
    const imp = isToken(token) ? await openImport(token) : null;
    if (!imp) return fail('Not found', 404);
    file = imp.preview;
    preview = true;
  } else if (board) {
    const picture = (await readInspStore()).find((p) => p.id === board);
    if (!picture) return fail('Not found', 404);
    file = path.join(INSPIRATION_DIR, picture.filename);
    if (!(await fs.access(file).then(() => true, () => false))) return fail('Not found', 404);
  } else {
    const source = await findSource({ id: id! });
    if (!source) return fail('Not found', 404);
    file = source.file;
  }

  if (!(await masksHelper())) return fail('Masks need the Mac', 501);
  try {
    const m = await masksFor(file, { preview });
    return new Response(new Uint8Array(m.png), {
      headers: {
        'content-type': 'image/png',
        'cache-control': 'no-store',
        'x-masks': JSON.stringify({ sky: share(m.sky), people: share(m.people), plants: share(m.plants) }),
      },
    });
  } catch (err) {
    if (err instanceof MasksUnavailable) return fail('Masks need the Mac', 501);
    console.error('[recolour] masks failed', err);
    return fail('Couldn’t make the masks', 500);
  }
};
