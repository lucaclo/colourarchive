import type { APIRoute } from 'astro';
import { readStore } from '../../lib/manifest';
import { markSeen } from '../../lib/seen';

export const prerender = false;

// The photo viewer says which photo it opened (navigator.sendBeacon, { id }).
export const POST: APIRoute = async ({ request }) => {
  const id = String(((await request.json().catch(() => null)) as { id?: unknown } | null)?.id ?? '');
  if (!/^[A-Za-z0-9_-]{4,80}$/.test(id)) return new Response(null, { status: 400 });
  if (!(await readStore()).some((p) => p.id === id)) return new Response(null, { status: 404 });
  try {
    await markSeen(id);
    return new Response(null, { status: 204 });
  } catch (err) {
    console.error('[seen] could not write', err);
    return new Response(null, { status: 500 });
  }
};
