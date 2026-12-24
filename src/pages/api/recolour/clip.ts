import type { APIRoute } from 'astro';
import path from 'node:path';
import { MAX_CLIP_BYTES } from '../../../lib/motion/store';
import { CANT_OPEN_CLIP, ClipRefused, saveClip } from '../../../lib/recolour/clips';
import { forgetImport, sweepOnce } from '../../../lib/recolour/imports';
import { fail, json } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour (#228): a clip imported for the preview and the LUT only. POST the
// raw file as the body, its name in x-file-name (encodeURIComponent'd), as
// /api/motion/clip takes one. Only its frames are kept, in the Mac's temp
// folder, never the archive (D1); /api/recolour/forget deletes them when the
// sheet closes, and /api/recolour/source?token=…&frame=k answers each.

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  // Refused before the body is read (in the built server; Astro dev reads the whole body first).
  if (Number(request.headers.get('content-length')) > MAX_CLIP_BYTES) return fail('Too large', 413);
  if (!request.body) return fail('No clip', 400);
  try {
    const clip = await saveClip(request.body, nameOf(request.headers.get('x-file-name')));
    // The sheet closed while the frames were made: nobody will forget them, so drop them now.
    if (request.signal.aborted) {
      await forgetImport(clip.token).catch(() => {});
      return fail('Gone', 499);
    }
    return json({ ok: true, ...clip });
  } catch (err) {
    if (err instanceof ClipRefused) return fail(err.message, err.status);
    console.error('[recolour] clip failed', err);
    return fail(CANT_OPEN_CLIP, 500);
  }
};

/** The file's own name, or a plain one when the header is missing or odd. */
function nameOf(header: string | null): string {
  try {
    const name = path.basename(decodeURIComponent(header ?? '')).trim();
    return name && name.length <= 255 ? name : 'clip';
  } catch {
    return 'clip';
  }
}
