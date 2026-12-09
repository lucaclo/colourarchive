import type { APIRoute } from 'astro';
import { pngOfDataUrl, saveCoverBrush } from '../../../lib/motion/cover-brush';
import { isToken } from '../../../lib/motion/recipe';

export const prerender = false;

// A moving cover's subject brushed by hand (lib/motion/cover-brush.ts):
// { id, png: data URL | null } → { ok, brush: { png, width, height } | null }.
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id, png } = (await request.json()) as { id?: unknown; png?: unknown };
    if (!isToken(id)) return json({ ok: false, error: 'Not a photo' }, 400);
    const bytes = png === null ? null : pngOfDataUrl(png);
    if (png !== null && !bytes) return json({ ok: false, error: 'Expected a PNG' }, 400);
    const outcome = await saveCoverBrush(id, bytes);
    switch (outcome.status) {
      case 'ok': return json({ ok: true, brush: outcome.brush });
      case 'missing': return json({ ok: false, error: 'Not a moving photo' }, 404);
      case 'bad': return json({ ok: false, error: outcome.error }, 400);
    }
  } catch (err) {
    console.error('[cover] brush failed', err);
    return json({ ok: false, error: 'Couldn’t save' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
