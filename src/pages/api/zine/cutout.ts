import type { APIRoute } from 'astro';
import { coverHelper } from '../../../lib/motion/cover';
import { isToken } from '../../../lib/motion/recipe';
import { makeCutout, noSubjects } from '../../../lib/zine/cutout-make';
import { isPhotoKey } from '../../../lib/zine-store';

export const prerender = false;

// Zine cut-outs (#218, lib/zine/cutout-make.ts).
// GET: { ok, available, none } — whether this Mac can lift a subject (the cover
// helper), and the photos already tried with nothing found, to grey in the picker.
// POST { kind: 'archive' | 'local', id } → { ok, key, w, h }: the PNG is then at
// /api/zine/photo/<key>. Nothing found: 422 { none: true }.

export const GET: APIRoute = async () => {
  try {
    const [bin, none] = await Promise.all([coverHelper(), noSubjects()]);
    return json({ ok: true, available: Boolean(bin), none });
  } catch (err) {
    console.error('[zine] cut-out state failed', err);
    return json({ ok: false, available: false, none: [] }, 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  let body: { kind?: unknown; id?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ ok: false, error: 'Expected a JSON object.' }, 400);
  }
  const { kind, id } = body;
  const src = kind === 'archive' && isToken(id) ? { kind, id } as const : kind === 'local' && isPhotoKey(id) ? { kind, id } as const : null;
  if (!src) return json({ ok: false, error: 'Not a photo' }, 400);
  try {
    const made = await makeCutout(src);
    switch (made.status) {
      case 'ok': return json({ ok: true, key: made.key, w: made.w, h: made.h });
      case 'none': return json({ ok: false, none: true, error: 'No subject found' }, 422);
      case 'missing': return json({ ok: false, error: 'Not in the archive' }, 404);
      case 'unavailable': return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
    }
  } catch (err) {
    console.error('[zine] cut-out failed', err);
    return json({ ok: false, error: 'Couldn’t lift the subject' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
