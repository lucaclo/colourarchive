import type { APIRoute } from 'astro';
import fs from 'node:fs/promises';
import { readManifest } from '../../lib/manifest';
import { readGpsLocations, readPlacedLocations } from '../../lib/photo-locations';
import { reverseGeocode } from '../../lib/scout/geocode';
import { groupShoots } from '../../lib/shoots';
import { ROLLS_PATH } from '../../lib/paths';

export const prerender = false;

// By shoot's places, on the Mac only (round 21, L3): sheet key → the place its first
// placed frame names (" · Kyoto"), and for a roll named by hand, that name, which
// then stands alone as its title does (api/rolls.ts). Places and roll names are
// private (photos.locations.json, photos.rolls.json), so the page asks for them here
// and the published copy never has them.

async function readNames(): Promise<Record<string, string>> {
  try { return JSON.parse(await fs.readFile(ROLLS_PATH, 'utf8')); } catch { return {}; }
}

export const GET: APIRoute = async () => {
  const [manifest, names, placed, gps] = await Promise.all([readManifest(), readNames(), readPlacedLocations(), readGpsLocations()]);
  const photos = manifest.chapters.flatMap((c) => c.photos);
  const sheets = groupShoots(photos.map((p) => ({ id: p.id, filename: p.filename, medium: p.medium, camera: p.exif.camera, software: p.exif.software, capturedAt: p.exif.capturedAt })));
  const out: Record<string, { place?: string; name?: string }> = {};
  for (const sheet of sheets) {
    const name = sheet.kind === 'film' ? names[sheet.key]?.trim() : '';
    if (name) { out[sheet.key] = { name }; continue; }
    const at = sheet.ids.map((id) => placed[id] ?? gps[id]).find(Boolean);
    if (!at) continue;
    const p = await reverseGeocode(at.lat, at.lon, 10);
    if (p.kind !== 'point') out[sheet.key] = { place: p.name };
  }
  return new Response(JSON.stringify({ ok: true, sheets: out }), { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
};
