import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import { imagePath } from '../../../lib/compare/rounds';

export const prerender = false;

// One of a Compare round's renders (lib/compare/rounds.ts): ?round=&file=.
// Only a file inside that round's folder that one of its pairs names; any
// other path is refused. A round's files never change (its address carries
// when the round was made).
export const GET: APIRoute = async ({ url }) => {
  const file = await imagePath(url.searchParams.get('round'), url.searchParams.get('file'));
  if (!file) return new Response('Not found', { status: 404 });
  try {
    const buf = await fs.readFile(file);
    return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
};
