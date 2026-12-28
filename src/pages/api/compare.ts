import type { APIRoute } from 'astro';
import { addPick, serve } from '../../lib/compare/rounds';

export const prerender = false;

// Compare grades (#231, 0.4; lib/compare/rounds.ts). On the Mac only: the
// rounds and the picks stay in its data folder.
//   GET   the newest round's next pair: { round, pair, left, right, sides,
//         preload, done, total }; { round, done, total } once every pair is
//         picked; 404 with no round.
//   POST  { round, pair, left, right, pick }: one pick, added to the round's
//         choices.jsonl; answers with what GET would answer next.
// Writes come from this app only (src/middleware.ts).

export const GET: APIRoute = async () => {
  try {
    const served = await serve();
    return served ? json({ ok: true, ...served }) : json({ ok: false, error: 'Nothing to compare' }, 404);
  } catch (err) {
    console.error('[compare] read failed', err);
    return json({ ok: false, error: 'Couldn’t read the round' }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Not valid JSON' }, 400);
  }
  try {
    const added = await addPick(body);
    if (!added.ok) return json({ ok: false, error: added.error }, added.status);
    const served = await serve();
    return json({ ok: true, ...(served ?? {}) });
  } catch (err) {
    console.error('[compare] pick failed', err);
    return json({ ok: false, error: 'Couldn’t save' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
