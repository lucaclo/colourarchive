import type { APIRoute } from 'astro';
import { forgetImport, isToken, sweepOnce } from '../../../lib/recolour/imports';
import { fail, json } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour (#227): POST { token } deletes that import. Sent by sendBeacon when
// the sheet closes, as a Blob of type application/json (a string body would go
// as text/plain). Gone already is fine.

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  const body = await request.json().catch(() => null);
  const token: unknown = body?.token;
  if (!isToken(token)) return fail('Not an import', 400);
  try {
    await forgetImport(token);
    return json({ ok: true });
  } catch (err) {
    console.error('[recolour] forget failed', err);
    return fail('Couldn’t forget it', 500);
  }
};
