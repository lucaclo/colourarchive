import type { APIRoute } from 'astro';
import { readManifest, readStore } from '../lib/manifest';
import { bakeSimilar } from '../lib/similar';

// "More like this" for the published lightbox (issue #175), which has no
// /api/similar to ask: each photo's twelve nearest at the slider's default,
// ranked as the Mac ranks them. Ids only: no embeddings, places or paths.
// Prerendered, so it is fixed at publish like the photographs it names; the
// page asks for it on the first Similar tap, by a name that changes with
// each build (index.astro).
export const prerender = true;

export const GET: APIRoute = async () => {
  const [store, manifest] = await Promise.all([readStore(), readManifest()]);
  const published = manifest.chapters.flatMap((c) => c.photos.map((p) => p.id));
  return new Response(JSON.stringify(bakeSimilar(store, published)), {
    headers: { 'content-type': 'application/json' },
  });
};
