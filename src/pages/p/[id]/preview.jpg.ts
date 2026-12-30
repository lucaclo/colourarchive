import type { APIRoute } from 'astro';
import { previewJpeg } from '../../../lib/link-preview';
import { readManifest } from '../../../lib/manifest';

// The picture a shared link to one photo shows (S11, lib/link-preview.ts):
// prerendered beside its page, one per published photo, so it exists once the
// photo is published and never before.
export const prerender = true;

export async function getStaticPaths() {
  // Only the published copy needs them (and dev, which draws them on request):
  // the Mac's own server build would spend a minute and a half on previews no
  // one asks it for, and CI, which has no photos, would warn once per photo.
  if (import.meta.env.PUBLIC_STATIC !== 'true' && !import.meta.env.DEV) return [];
  const manifest = await readManifest();
  return manifest.chapters.flatMap((c) => c.photos.map((p) => ({ params: { id: p.id } })));
}

export const GET: APIRoute = async ({ params }) => {
  const manifest = await readManifest();
  const photo = manifest.chapters.flatMap((c) => c.photos).find((p) => p.id === params.id);
  if (!photo) return new Response(null, { status: 404 });
  const jpeg = await previewJpeg(photo);
  return new Response(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg' } });
};
