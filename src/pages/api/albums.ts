import type { APIRoute } from 'astro';
import { readManifest } from '../../lib/manifest';
import { albumView, changeAlbums, photosById, readAlbums } from '../../lib/albums';

export const prerender = false;

// Albums (replica/albums/plan.md; src/lib/albums.ts). GET: { ok, albums },
// newest first. POST { op, … }: one change, answered with { ok, album }, or
// { ok, albums } after a delete. Every change but create names its album by
// slug and created, and gets 409 "Changed elsewhere" when the album under
// that slug is another one. Each album comes back as the page sees it: only
// the photos still in the archive, their count, and the cover in use.
// Writes come from this app only (src/middleware.ts).

export const GET: APIRoute = async () => {
  try {
    const [manifest, { albums }] = await Promise.all([readManifest(), readAlbums()]);
    const byId = photosById(manifest);
    return json({ ok: true, albums: albums.map((a) => albumView(a, byId)) });
  } catch (err) {
    console.error('[albums] read failed', err);
    return json({ ok: false, error: 'Couldn’t read the albums' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Expected a JSON object.' }, 400);
  }
  try {
    // create and add keep only photos the archive has now.
    const known = async () => new Set(photosById(await readManifest()).keys());
    const result = await changeAlbums(body, undefined, undefined, known);
    if (result.status !== 200) return json({ ok: false, error: result.error }, result.status);
    const byId = photosById(await readManifest());
    if ('albums' in result) return json({ ok: true, albums: result.albums.map((a) => albumView(a, byId)) });
    return json({ ok: true, album: albumView(result.album, byId) });
  } catch (err) {
    console.error('[albums] change failed', err);
    return json({ ok: false, error: 'Couldn’t save' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
