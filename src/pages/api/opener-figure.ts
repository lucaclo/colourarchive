import type { APIRoute } from 'astro';
import { isToken } from '../../lib/motion/recipe';
import { pickOpenerFigure } from '../../lib/opener-figures';

export const prerender = false;

// A chapter's opener figure (lib/opener-figures.ts): { id, on } makes that photo its
// chapter's figure, or with on: false gives the opener back to the one found.
// → { ok, chapter, figure: { id, src, width, height, picked } | null }.
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id, on } = (await request.json()) as { id?: unknown; on?: unknown };
    if (!isToken(id) || typeof on !== 'boolean') return json({ ok: false, error: 'Not a photo' }, 400);
    const outcome = await pickOpenerFigure(id, on);
    switch (outcome.status) {
      case 'ok': return json({ ok: true, chapter: outcome.key, figure: outcome.figure });
      case 'none':
      case 'unclear': return json({ ok: false, error: 'No subject found' }, 422);
      case 'missing': return json({ ok: false, error: 'Not in the archive' }, 404);
      case 'moving': return json({ ok: false, error: 'A moving photo' }, 409);
      case 'unavailable': return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
    }
  } catch (err) {
    console.error('[opener] pick failed', err);
    return json({ ok: false, error: 'Couldn’t save' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
