import type { APIRoute } from 'astro';
import { MAX_UPLOAD_BYTES, TOO_BIG_MESSAGE } from '../../../lib/ingest-batch';
import { CANT_OPEN, ImportRefused, saveImport, sweepOnce } from '../../../lib/recolour/imports';
import { fail, json } from '../../../lib/recolour/source';

export const prerender = false;

// Recolour (#227): a photo imported for the preview and the exports only. It
// goes to the Mac's temp folder, never the archive (D1); /api/recolour/forget
// deletes it when the sheet closes.

// Room for the multipart boundary and headers around one file.
const FORM_OVERHEAD = 64 * 1024;

export const POST: APIRoute = async ({ request }) => {
  await sweepOnce();
  // Refused before formData() reads it in (in the built server; Astro dev reads the whole body first).
  if (Number(request.headers.get('content-length')) > MAX_UPLOAD_BYTES + FORM_OVERHEAD) return fail(TOO_BIG_MESSAGE, 413);
  const form = await request.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return fail('No file', 400);
  if (file.size > MAX_UPLOAD_BYTES) return fail(TOO_BIG_MESSAGE, 413);
  try {
    return json({ ok: true, ...(await saveImport(Buffer.from(await file.arrayBuffer()), file.name)) });
  } catch (err) {
    if (err instanceof ImportRefused) return fail(err.message, err.status);
    console.error('[recolour] import failed', err);
    return fail(CANT_OPEN, 500);
  }
};
