import type { APIRoute } from 'astro';
import { makeCutout } from '../../../lib/motion/cutout';
import { isToken } from '../../../lib/motion/recipe';

export const prerender = false;

// The cover cut-out of a moving photo: { id } → { ok, cutout }, cutout null when
// there's no subject to lift. Made the first time the photo is a cover (a few
// seconds), then kept in the manifest (lib/motion/cutout.ts).
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id } = (await request.json()) as { id?: unknown };
    if (!isToken(id)) return json({ ok: false, error: 'Not a photo' }, 400);
    const outcome = await makeCutout(id);
    switch (outcome.status) {
      case 'ok': return json({ ok: true, cutout: outcome.cutout });
      case 'missing': return json({ ok: false, error: 'Not a moving photo' }, 404);
      case 'unavailable': return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
    }
  } catch (err) {
    console.error('[cutout] failed', err);
    return json({ ok: false, error: 'Couldn’t lift the subject' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
