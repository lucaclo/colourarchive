import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { isToken } from '../../../lib/motion/recipe';
import { seekTime } from '../../../lib/motion/render';
import { stillMask } from '../../../lib/motion/still-mask';
import { oneAtATime, proxyFile, readStaged } from '../../../lib/motion/store';

export const prerender = false;

// The subject of a staged clip's frame, for the maker's Subject and Rest
// buttons: { token, at } → a white PNG whose alpha is the subject, the whole
// frame of the proxy the page brushes on (lib/motion/still-mask.ts).
//   200  image/png
//   204  no subject in that frame
//   404  no such clip
//   501  the helper can't run here (not a Mac, no Command Line Tools)
export const POST: APIRoute = async ({ request }) => {
  let token: unknown;
  let at: unknown;
  try {
    ({ token, at } = (await request.json()) as { token?: unknown; at?: unknown });
  } catch {
    return json({ ok: false, error: 'Clip not found' }, 404);
  }
  if (!isToken(token)) return json({ ok: false, error: 'Clip not found' }, 404);
  try {
    return await oneAtATime(token, async () => {
      const [staged, proxy] = await Promise.all([readStaged(token), proxyFile(token)]);
      if (!staged || !proxy) return json({ ok: false, error: 'Clip not found' }, 404);
      const t = seekTime(Number.isFinite(at) ? Number(at) : 0, { duration: staged.duration, fps: staged.probe.fps });
      const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-subject-'));
      try {
        const out = path.join(dir, 'subject.png');
        const made = await stillMask(proxy.file, out, { at: t });
        if (made.status === 'unavailable') return json({ ok: false, error: 'Needs the Command Line Tools' }, 501);
        if (made.stats.subject === 0) return new Response(null, { status: 204 });
        const png = await fs.readFile(out);
        return new Response(png, {
          headers: { 'content-type': 'image/png', 'content-length': String(png.length), 'cache-control': 'no-store' },
        });
      } finally {
        await fs.rm(dir, { recursive: true, force: true });
      }
    });
  } catch (err) {
    console.error('[motion] subject failed', err);
    return json({ ok: false, error: 'Couldn’t find the subject' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
