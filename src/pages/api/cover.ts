import type { APIRoute } from 'astro';
import { photosById } from '../../lib/albums';
import { isMode, isReveal } from '../../lib/cover-title';
import { writeHomeCover, writeHomeScroll, writeHomeTitle } from '../../lib/home-cover';
import { readManifest } from '../../lib/manifest';

export const prerender = false;

// The home page's cover (lib/home-cover.ts): { id }, a photo's, or null for none; or
// { scroll }, whether a moving one plays as you scroll; or { mode?, reveal? }, how a moving
// one treats its title (lib/cover-title.ts). Writes come from this app only
// (src/middleware.ts).
export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    if (body && typeof body === 'object' && !('id' in body) && 'scroll' in body) {
      if (typeof body.scroll !== 'boolean') return json({ ok: false, error: 'Expected true or false' }, 400);
      await writeHomeScroll(body.scroll);
      return json({ ok: true, scroll: body.scroll });
    }
    if (body && typeof body === 'object' && !('id' in body) && ('mode' in body || 'reveal' in body)) {
      if ('mode' in body && !isMode(body.mode)) return json({ ok: false, error: 'Expected auto, front or reveal' }, 400);
      if ('reveal' in body && !isReveal(body.reveal)) return json({ ok: false, error: 'Expected slide, rise or focus' }, 400);
      const title = await writeHomeTitle({ ...(body.mode ? { mode: body.mode } : {}), ...(body.reveal ? { reveal: body.reveal } : {}) });
      return json({ ok: true, title });
    }
    const id = body?.id;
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
