import type { APIRoute } from 'astro';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NoProfileError, PROOF_DIR, proofBook } from '../../../lib/book-proof';
import { isTrimId } from '../../../lib/book-pages';

export const prerender = false;

// The proof on Blurb's paper (book-proof.ts, #170).
//
// POST ?trim=<id> proofs the saved book and streams newline-delimited JSON:
//   { type: 'progress', done, total }            one per page
//   { type: 'done', ok: true, pages: [{ n, src, marks: [{ kind, reason }] }] }
//   { type: 'done', ok: false, error, code? }    code 'no-profile' without Blurb's profile
// GET ?file=<sha1>.jpg serves one proofed page.

export const POST: APIRoute = async ({ url }) => {
  const trimParam = url.searchParams.get('trim');
  const trim = isTrimId(trimParam) ? trimParam : undefined;
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => {
        try { controller.enqueue(encoder.encode(JSON.stringify(obj) + '\n')); } catch { /* client went away */ }
      };
      try {
        const pages = await proofBook(trim, ({ done, total }) => send({ type: 'progress', done, total }));
        send({ type: 'done', ok: true, pages: pages.map((p) => ({ n: p.n, src: `/api/book/proof?file=${p.file}`, marks: p.marks })) });
      } catch (err) {
        if (err instanceof NoProfileError) send({ type: 'done', ok: false, error: err.message, code: 'no-profile' });
        else {
          console.error('[book/proof] failed', err);
          send({ type: 'done', ok: false, error: err instanceof Error ? err.message : String(err) });
        }
      } finally {
        try { controller.close(); } catch { /* already closed */ }
      }
    },
  });
  return new Response(stream, {
    headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' },
  });
};

const NAME = /^[0-9a-f]{40}\.jpg$/;

export const GET: APIRoute = async ({ url }) => {
  const name = url.searchParams.get('file') || '';
  if (!NAME.test(name)) return new Response('Not found', { status: 404 });
  const file = path.join(PROOF_DIR, name);
  let size: number;
  try { size = (await fs.promises.stat(file)).size; } catch { return new Response('Not found', { status: 404 }); }
  const body = Readable.toWeb(fs.createReadStream(file)) as unknown as ReadableStream<Uint8Array>;
  // Named by content, so a proofed page never changes under its name.
  return new Response(body, { headers: { 'content-type': 'image/jpeg', 'content-length': String(size), 'cache-control': 'private, max-age=31536000, immutable' } });
};
