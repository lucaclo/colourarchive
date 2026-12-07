import type { APIRoute } from 'astro';
import { saveBookCuration } from '../../lib/book';

export const prerender = false;

// The book editor's save — issue #82. The editor reads the book when its page
// is rendered (with the file's version in `#book-savebar`'s data-version), so
// there is no GET here (#118). POST merges a save into the file (fields absent
// keep their saved value) only when it names the version on disk: a stale tab
// gets 409 and the current version, and nothing is written. See
// saveBookCuration in src/lib/book.ts.

export const POST: APIRoute = async ({ request }) => {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: 'Expected a JSON object.' }, 400);
  }
  try {
    const result = await saveBookCuration(body);
    if (result.status === 400) return json({ ok: false, error: result.error }, 400);
    if (result.status === 409) return json({ ok: false, conflict: true, error: 'Changed elsewhere', version: result.version }, 409);
    return json({ ok: true, version: result.version });
  } catch (err) {
    console.error('[book] save failed', err);
    return json({ ok: false, error: err instanceof Error ? err.message : String(err) }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
