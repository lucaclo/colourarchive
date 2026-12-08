import type { APIRoute } from 'astro';
import { isToken } from '../../../lib/motion/recipe';
import { smoothSoon } from '../../../lib/motion/smooth';

export const prerender = false;

// A moving photo whose loops were made under 50 fps has started playing: { id } → 202,
// and its loops are made again at 60 fps behind it (lib/motion/smooth.ts); where macOS
// can't, not asked again while the server runs. The page doesn't wait; the next visit
// gets the new files.
export const POST: APIRoute = async ({ request }) => {
  try {
    const { id } = (await request.json()) as { id?: unknown };
    if (!isToken(id)) return json({ ok: false, error: 'Not a photo' }, 400);
    return json({ ok: true, started: smoothSoon(id) }, 202);
  } catch {
    return json({ ok: false, error: 'Not a photo' }, 400);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
