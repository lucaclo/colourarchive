import type { APIRoute } from 'astro';
import { sweepOnce } from '../../../lib/recolour/imports';
import { presetAnswer } from '../../../lib/recolour/preset';
import { fail, findSource, json, readRequest } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour (#227, W2): POST { id | token, swatches, strength, bias?, light?, centres?, ownLight?, kind?, dry? }.
// Sliders (kind absent or "sliders") answers the Lightroom preset fitted to the recoloured photo,
// with Match's distance and word for how close it gets: { ok, filename, xmp, distance, word }.
// Profile ("profile") answers a preset carrying the grade's own table: { ok, xmp, filename, word: '' }.
// Dry answers the word alone, no file: { ok, word } ('' for a profile). See presetAnswer.

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  const req = readRequest(await request.json().catch(() => null));
  if ('error' in req) return fail(req.error, 400);
  const source = await findSource(req.ref);
  if (!source) return fail('Not found', 404);
  try {
    return json(await presetAnswer(req, source));
  } catch (err) {
    console.error('[recolour] preset failed', err);
    return fail('Couldn’t recolour', 500);
  }
};
