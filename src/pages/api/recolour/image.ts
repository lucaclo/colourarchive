import type { APIRoute } from 'astro';
import { hasFfmpeg } from '../../../lib/motion/ffmpeg';
import { sweepOnce } from '../../../lib/recolour/imports';
import { MasksUnavailable, masksFor, masksHelper } from '../../../lib/recolour/masks';
import { requestGrade, requestRegions } from '../../../lib/recolour/preset';
import { recolourJpeg, type Regions } from '../../../lib/recolour/render';
import { withoutPlace } from '../../../lib/save-photo';
import { attachment, fail, findSource, readRequest } from '../../../lib/recolour/source';
import { bakeTable, type Table } from '../../../lib/recolour/table';

export const prerender = false;

// Recolour (#227): POST { id | token, swatches, strength, bias?, light?, centres?, regions? } answers the photo in
// the bar's colours, full size, as a JPEG download: "<name> recoloured.jpg",
// from the original, Exif kept but not where it was taken (as Save, #192: a
// file made to be sent), Software "Colour Archive". On this Mac, through
// ffmpeg's lut3d (the same table the preview shader reads). With `regions`
// (#231 W8), the three region grades blended by the photo's masks, the very
// masks /api/recolour/masks gave the sheet (the same file, the same preview
// flag); 501 where there are none (not a Mac).

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  const req = readRequest(await request.json().catch(() => null));
  if ('error' in req) return fail(req.error, 400);
  if (!(await hasFfmpeg())) return fail('Recolour needs ffmpeg', 501);
  const source = await findSource(req.ref);
  if (!source) return fail('Not found', 404);
  if (req.regions && !(await masksHelper())) return fail('Masks need the Mac', 501);
  try {
    let table: Table;
    let regions: Regions | undefined;
    if (req.regions) {
      // An import's masks are made from its preview, as is; an archive photo's from the photo.
      const masks = await masksFor(source.preview ?? source.file, { preview: source.preview !== undefined });
      const g = requestRegions({ ...req, regions: req.regions });
      table = bakeTable(g.rest, req.strength);
      regions = { people: bakeTable(g.people, req.strength), sky: g.sky && bakeTable(g.sky, req.strength), masks: masks.png };
    } else {
      table = bakeTable(await requestGrade(req, source.file), req.strength);
    }
    const jpeg = withoutPlace(await recolourJpeg(source.file, table, { exif: source.exif, ...(regions ? { regions } : {}) }));
    return new Response(new Uint8Array(jpeg), {
      headers: { 'content-type': 'image/jpeg', 'content-disposition': attachment(`${source.name} recoloured.jpg`), 'cache-control': 'no-store' },
    });
  } catch (err) {
    if (err instanceof MasksUnavailable) return fail('Masks need the Mac', 501);
    console.error('[recolour] image failed', err);
    return fail('Couldn’t recolour', 500);
  }
};
