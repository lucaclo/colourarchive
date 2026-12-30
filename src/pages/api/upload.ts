import type { APIRoute } from 'astro';
import { ingestBatch, MAX_UPLOAD_BYTES, TOO_BIG_MESSAGE } from '../../lib/ingest-batch';
import { recordArrival } from '../../lib/arrivals';

export const prerender = false;

// Room for the multipart boundary and headers around one file.
const FORM_OVERHEAD = 64 * 1024;

// Local ingest: receive originals and hand them to the shared batch pipeline
// (lib/ingest-batch.ts). Runs entirely on this machine.
export const POST: APIRoute = async ({ request }) => {
  try {
    // Issue #113: the page sends one file per request, so a body bigger than
    // one file under the ceiling is refused before formData() reads it in.
    const length = Number(request.headers.get('content-length'));
    if (length > MAX_UPLOAD_BYTES + FORM_OVERHEAD) {
      return json({ ok: false, error: TOO_BIG_MESSAGE }, 413);
    }
    // A body that isn't a form (or none at all) has no files either.
    const form = await request.formData().catch(() => null);
    const files = form ? form.getAll('photos').filter((f): f is File => f instanceof File) : [];
    if (files.length === 0) {
      return json({ ok: false, error: 'No files' }, 400);
    }
    const results = await ingestBatch(files.map((f) => ({ name: f.name, size: f.size, read: async () => Buffer.from(await f.arrayBuffer()) })));
    // Issue #174: from anywhere but Add & remove itself (the iPad's Shortcut,
    // curl), what this request added is one batch for the page's Arrived strip.
    if (form?.get('from') !== 'page') await recordArrival('share', results.filter((r) => r.status === 'added').map((r) => r.id));
    return json({
      ok: true,
      added: results.filter((r) => r.status === 'added').length,
      results,
    });
  } catch (err) {
    console.error('[upload] failed', err);
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}
