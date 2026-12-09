import type { APIRoute } from 'astro';
import { makeCover } from '../../../lib/motion/cover';
import { isToken } from '../../../lib/motion/recipe';

export const prerender = false;

// The cover video of a moving photo: { id, seek? } → { ok, cover }. Made the first time
// the photo is a cover (some seconds), then kept in the manifest (lib/motion/cover.ts).
// `seek`: it plays as you scroll, so a keyframe every 4 frames (re-encoded once if made before).
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id, seek } = (await request.json()) as { id?: unknown; seek?: unknown };
    if (!isToken(id)) return json({ ok: false, error: 'Not a photo' }, 400);
    const outcome = await makeCover(id, { seek: seek === true });
    switch (outcome.status) {
      case 'ok': return json({ ok: true, cover: outcome.cover });
      case 'missing': return json({ ok: false, error: 'Not a moving photo' }, 404);
      case 'unavailable': return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
    }
  } catch (err) {
    console.error('[cover] failed', err);
    return json({ ok: false, error: 'Couldn’t make the cover' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
