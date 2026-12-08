import type { APIRoute } from 'astro';
import { makeMotion } from '../../../lib/motion/make';

export const prerender = false;

// Make a moving photo from a staged clip: { token, start, end, still, mask, slow? },
// mask a PNG data URL (white moves), slow true for half speed. Answers like /api/upload.
export const POST: APIRoute = async ({ request }) => {
  try {
    const outcome = await makeMotion(await request.json());
    switch (outcome.status) {
      case 'ok': return json({ ok: true, added: outcome.added, results: outcome.results });
      case 'missing': return json({ ok: false, error: 'Clip not found' }, 404);
      case 'bad-mask': return json({ ok: false, error: 'Not a mask we can read' }, 400);
      case 'blank-mask': return json({ ok: false, error: 'Brush where it moves' }, 400);
      case 'bad-recipe': return json({ ok: false, error: 'Not a loop we can make' }, 400);
      case 'failed': return json({ ok: false, error: outcome.error }, 500);
    }
  } catch (err) {
    console.error('[motion] make failed', err);
    return json({ ok: false, error: 'Couldn’t make it' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
