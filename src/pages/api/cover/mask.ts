import type { APIRoute } from 'astro';
import { makeCoverMask } from '../../../lib/motion/cover-mask';
import { isToken } from '../../../lib/motion/recipe';

export const prerender = false;

// A still photo's cover mask: { id } → { ok, mask: url | null }. Made the first time
// the photo is a cover, then kept on the photo (lib/motion/cover-mask.ts).
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id } = (await request.json()) as { id?: unknown };
    if (!isToken(id)) return json({ ok: false, error: 'Not a photo' }, 400);
    const outcome = await makeCoverMask(id);
    switch (outcome.status) {
      case 'ok': return json({ ok: true, mask: outcome.mask?.png ?? null });
      case 'missing': return json({ ok: false, error: 'Not in the archive' }, 404);
      case 'moving': return json({ ok: false, error: 'A moving photo' }, 409);
      case 'unavailable': return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
    }
  } catch (err) {
    console.error('[cover] mask failed', err);
    return json({ ok: false, error: 'Couldn’t lift the subject' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
