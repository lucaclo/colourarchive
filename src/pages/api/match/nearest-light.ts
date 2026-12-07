import type { APIRoute } from 'astro';
import path from 'node:path';

import { readInspStore } from '../../../lib/inspiration';
import { imgUrl } from '../../../lib/paths';
import { looksFor, photoLookRequest } from '../../../lib/match/looks';
import { nearestLight, toneOf } from '../../../lib/match/light-fit';

export const prerender = false;

// "Different light": which references on your own board were taken in light
// nearer yours (round 18, I3). Measured from the board's derivatives through
// the same cached look signatures "Already in the archive" uses, so after the
// first time this is a file read.
//
// GET ?key=<0..1>&spread=<0..1>&than=<distance>&not=<id>&not=<id>…
export const GET: APIRoute = async ({ url }) => {
  const key = Number(url.searchParams.get('key'));
  const spread = Number(url.searchParams.get('spread'));
  const thanRaw = Number(url.searchParams.get('than'));
  const than = Number.isFinite(thanRaw) && thanRaw > 0 ? thanRaw : Infinity;
  if (!(key >= 0 && key <= 1 && spread > 0 && spread <= 1)) return json({ ok: false, error: 'No tone to compare.' }, 400);
  const not = new Set(url.searchParams.getAll('not'));
  try {
    const board = (await readInspStore()).filter((p) => !not.has(p.id));
    const looks = await looksFor(board.map(photoLookRequest).filter((r): r is { id: string; imagePath: string } => r != null));
    const toneById = new Map(looks.signatures.map((s) => [s.id, toneOf(s)]));
    const near = nearestLight({ key, spread }, board.map((p) => ({ id: p.id, tone: toneById.get(p.id) ?? null })), than);
    const byId = new Map(board.map((p) => [p.id, p]));
    return json({
      ok: true,
      near: near.map(({ id }) => {
        const p = byId.get(id)!;
        const small = [...p.derivatives].sort((a, b) => a.width - b.width)[0];
        return { id, name: p.filename, thumb: small ? imgUrl(path.basename(small.avif)) : null };
      }),
    });
  } catch (err) {
    console.error('[match/nearest-light] failed', err);
    return json({ ok: false, error: 'Could not read the board.' }, 500);
  }
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
