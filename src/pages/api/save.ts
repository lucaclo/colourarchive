import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import path from 'node:path';
import { readStore } from '../../lib/manifest';
import { PHOTOS_DIR } from '../../lib/paths';
import { numbered, savedJpeg, savedName } from '../../lib/save-photo';
import { zipParts } from '../../lib/zip';

export const prerender = false;

// Save (#192): POST { ids } answers with the photo as a full-size JPEG without its
// location, or with several as one zip, numbered in the order given. The untouched
// original, location and all, is /api/original; this is the one to send to people.

export const POST: APIRoute = async ({ request }) => {
  const body = await request.json().catch(() => null);
  const ids: unknown = body?.ids;
  if (!Array.isArray(ids) || !ids.length) return json('Expected a list of photo ids', 400);
  try {
    const byId = new Map((await readStore()).map((p) => [p.id, p]));
    const photos = ids.flatMap((id) => byId.get(id) ?? []);
    if (photos.length !== ids.length) return json('Not in the archive', 404);
    const files = photos.map((p) => path.join(PHOTOS_DIR, p.filename));
    const names = photos.map(savedName);
    const make = async (i: number) => savedJpeg(await fs.readFile(files[i]));
    if (photos.length === 1) return file(new Uint8Array(await make(0)), 'image/jpeg', names[0]);

    // Known before the first byte goes out, while an answer can still say so.
    await Promise.all(files.map((f) => fs.access(f)));
    const parts = zipParts(numbered(names).map((name, i) => ({ name, data: () => make(i) })));
    const zip = new ReadableStream<Uint8Array>({
      async pull(out) {
        const { done, value } = await parts.next();
        if (done) out.close();
        else out.enqueue(value);
      },
      async cancel() { await parts.return(undefined); },
    });
    return file(zip, 'application/zip', 'Photos.zip');
  } catch (err) {
    console.error('[save] failed', err);
    return json('Couldn’t save', 500);
  }
};

const file = (body: BodyInit, type: string, name: string) => new Response(body, {
  headers: { 'content-type': type, 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`, 'cache-control': 'no-store' },
});

const json = (error: string, status: number) =>
  new Response(JSON.stringify({ ok: false, error }), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
