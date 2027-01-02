import type { APIRoute } from 'astro';
import { keepArrivals, pendingBatches, readArrivals } from '../../lib/arrivals';
import { readStore } from '../../lib/manifest';

export const prerender = false;

// Add & remove's Arrived strip (#174, lib/arrivals.ts).
//   GET                      the batches not yet kept, newest first
//   POST { keep: [ids] }     Keep all: those batches are seen, and leave the strip

export const GET: APIRoute = async () => {
  const present = new Set((await readStore()).map((p) => p.id));
  return json({ ok: true, batches: pendingBatches(await readArrivals(), present) });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = (await request.json()) as { keep?: unknown };
    const keep = Array.isArray(body.keep) ? body.keep.filter((x): x is string => typeof x === 'string') : [];
    if (keep.length === 0) return json({ ok: false, error: 'Nothing to keep' }, 400);
    return json({ ok: true, kept: await keepArrivals(keep) });
  } catch (err) {
    console.error('[arrivals] failed', err);
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
