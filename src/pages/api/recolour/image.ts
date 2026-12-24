import type { APIRoute } from 'astro';
import { hasFfmpeg } from '../../../lib/motion/ffmpeg';
import { sweepOnce } from '../../../lib/recolour/imports';
import { requestGrade } from '../../../lib/recolour/preset';
import { recolourJpeg } from '../../../lib/recolour/render';
import { withoutPlace } from '../../../lib/save-photo';
import { attachment, fail, findSource, readRequest } from '../../../lib/recolour/source';
import { bakeTable } from '../../../lib/recolour/table';

export const prerender = false;

// Recolour (#227): POST { id | token, swatches, strength, bias?, light? } answers the photo in
// the bar's colours, full size, as a JPEG download: "<name> recoloured.jpg",
// from the original, Exif kept but not where it was taken (as Save, #192: a
// file made to be sent), Software "Colour Archive". On this Mac, through
// ffmpeg's lut3d (the same table the preview shader reads).

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  const req = readRequest(await request.json().catch(() => null));
  if ('error' in req) return fail(req.error, 400);
  if (!(await hasFfmpeg())) return fail('Recolour needs ffmpeg', 501);
  const source = await findSource(req.ref);
  if (!source) return fail('Not found', 404);
  try {
    const table = bakeTable(await requestGrade(req, source.file), req.strength);
    const jpeg = withoutPlace(await recolourJpeg(source.file, table, { exif: source.exif }));
    return new Response(new Uint8Array(jpeg), {
      headers: { 'content-type': 'image/jpeg', 'content-disposition': attachment(`${source.name} recoloured.jpg`), 'cache-control': 'no-store' },
    });
  } catch (err) {
    console.error('[recolour] image failed', err);
    return fail('Couldn’t recolour', 500);
  }
};
