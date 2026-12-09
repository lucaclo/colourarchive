import type { APIRoute } from 'astro';
import { createReadStream } from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { hasFfmpeg } from '../../../lib/motion/ffmpeg';
import { canMakeFrames } from '../../../lib/motion/smooth';
import { addClip, dropStaging, proxyFile, MAX_CLIP_BYTES } from '../../../lib/motion/store';

export const prerender = false;

// A clip for a moving photo (lib/motion/store.ts).
//   POST    the raw file as the body; x-file-name is its name, encodeURIComponent'd.
//           The reply's `frames` says whether this Mac can make the frames in
//           between, so the maker offers Slow (lib/motion/smooth.ts).
//   GET     ?token=… the proxy the page brushes on
//   DELETE  ?token=… drop it from staging

export const POST: APIRoute = async ({ request }) => {
  try {
    if (!(await hasFfmpeg())) return json({ ok: false, error: 'Moving photos need ffmpeg' }, 503);
    if (Number(request.headers.get('content-length')) > MAX_CLIP_BYTES) return json({ ok: false, error: 'Too large' }, 413);
    if (!request.body) return json({ ok: false, error: 'Not a clip we can read' }, 400);
    const frames = canMakeFrames(); // asked while the clip comes in
    const outcome = await addClip(request.body, nameOf(request.headers.get('x-file-name')));
    switch (outcome.status) {
      case 'too-large': return json({ ok: false, error: 'Too large' }, 413);
      case 'unreadable': return json({ ok: false, error: 'Not a clip we can read' }, 400);
      case 'too-short': return json({ ok: false, error: 'Too short' }, 400);
      case 'pq': return json({ ok: false, error: 'HDR10 clips aren’t supported yet' }, 400);
    }
    const { status: _status, ...clip } = outcome;
    return json({ ok: true, ...clip, frames: await frames });
  } catch (err) {
    console.error('[motion] clip failed', err);
    return json({ ok: false, error: 'Couldn’t add this clip' }, 500);
  }
};

export const GET: APIRoute = async ({ url }) => {
  const found = await proxyFile(url.searchParams.get('token'));
  if (!found) return json({ ok: false, error: 'Clip not found' }, 404);
  return new Response(Readable.toWeb(createReadStream(found.file)) as ReadableStream, {
    headers: { 'content-type': 'video/mp4', 'content-length': String(found.size), 'cache-control': 'no-store' },
  });
};

export const DELETE: APIRoute = async ({ url }) => {
  try {
    if (!(await dropStaging(url.searchParams.get('token')))) return json({ ok: false, error: 'Clip not found' }, 404);
    return json({ ok: true });
  } catch (err) {
    console.error('[motion] clip delete failed', err);
    return json({ ok: false, error: 'Couldn’t remove this clip' }, 500);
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

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
