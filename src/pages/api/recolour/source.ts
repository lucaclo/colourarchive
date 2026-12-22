import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import { isToken, sweepOnce } from '../../../lib/recolour/imports';
import { previewJpeg } from '../../../lib/recolour/render';
import { fail, findSource } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour (#227): the photo to change, preview size. GET ?id=<archive photo>
// or ?token=<import> answers a JPEG, long edge at most 2048 px, sRGB, upright,
// no metadata. An import's was made when it came in.

export const GET: APIRoute = async ({ url }) => {
  await sweepOnce();
  const token = url.searchParams.get('token');
  const id = url.searchParams.get('id');
  if (token === null && !id) return fail('Expected a photo id or token', 400);
  if (token !== null && !isToken(token)) return fail('Not found', 404);
  const source = await findSource(token !== null ? { token } : { id: id! });
  if (!source) return fail('Not found', 404);
  try {
    const jpeg = source.preview ? await fs.readFile(source.preview) : await previewJpeg(source.file);
    return new Response(new Uint8Array(jpeg), {
      headers: { 'content-type': 'image/jpeg', 'cache-control': token !== null ? 'no-store' : 'private, max-age=3600' },
    });
  } catch (err) {
    console.error('[recolour] source failed', err);
    return fail('Can’t open this file', 500);
  }
};
