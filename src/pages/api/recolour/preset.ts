import type { APIRoute } from 'astro';
import { lrTables } from '../../../lib/match/lr-tables-node';
import { sweepOnce } from '../../../lib/recolour/imports';
import { fitPreset, presetXmp, requestGrade, samplePhoto } from '../../../lib/recolour/preset';
import { fail, findSource, json, readRequest } from '../../../lib/recolour/source';
import { bakeTable } from '../../../lib/recolour/table';

export const prerender = false;

// Recolour (#227): POST { id | token, swatches, strength, bias?, light? } answers the Lightroom
// preset fitted to the recoloured photo, with Match's distance and word for how
// close it gets: { ok, filename, xmp, distance, word }.

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  const req = readRequest(await request.json().catch(() => null));
  if ('error' in req) return fail(req.error, 400);
  const source = await findSource(req.ref);
  if (!source) return fail('Not found', 404);
  try {
    const sample = await samplePhoto(source.file);
    const fit = fitPreset(sample, bakeTable(await requestGrade(req, source.file, sample), req.strength), await lrTables());
    return json({
      ok: true,
      filename: `${source.name} recoloured.xmp`,
      xmp: presetXmp(fit.adj, source.name),
      distance: fit.distance,
      word: fit.word,
    });
  } catch (err) {
    console.error('[recolour] preset failed', err);
    return fail('Couldn’t recolour', 500);
  }
};
