import type { APIRoute } from 'astro';
import { nextLights } from '../../../lib/next-light';
import { startPush } from '../../../lib/push';

export const prerender = false;

// Issue #173. POST { spots: PushSpot[] } (the page's kept spots) answers each
// one's next good light from this Mac's cache: { lights: { [key]: { iso,
// event, when } | null }, read }, where `read` counts the spots whose forecast
// was read for this request (only those not read in three hours).
export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { spots?: unknown };
    if (!Array.isArray(body?.spots)) return json({ ok: false, error: 'spots are needed.' }, 400);
    startPush();
    return json(await nextLights(body.spots));
  } catch (err) {
    console.error('[scout/next-light] failed', err);
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
