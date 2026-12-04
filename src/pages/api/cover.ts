import type { APIRoute } from 'astro';
import { photosById } from '../../lib/albums';
import { writeHomeCover } from '../../lib/home-cover';
import { readManifest } from '../../lib/manifest';

export const prerender = false;

// The home page's cover (lib/home-cover.ts): { id }, a photo's, or null for none.
// Writes come from this app only (src/middleware.ts).
export const POST: APIRoute = async ({ request }) => {
  try {
    const id = (await request.json())?.id;
    if (id !== null && !photosById(await readManifest()).has(id)) return json({ ok: false, error: 'That photo isn’t in the archive' }, 400);
    await writeHomeCover(id);
    return json({ ok: true, id });
  } catch (err) {
    console.error('[cover] change failed', err);
    return json({ ok: false, error: 'Couldn’t save' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
