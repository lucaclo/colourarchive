/**
 * Your own photographs, as places.
 *
 * Scout's hotspots are other people's evidence that somewhere is worth a
 * camera. This is the archive's own: where *you* stood. Two sources, in a
 * fixed order of trust:
 *
 * 1. **Placed** — a coordinate you dropped on the map by hand. Wins over
 *    everything, because you were there and the file was not asked.
 * 2. **GPS** — the EXIF position the ingest already reads. None of the
 *    archive's photographs carry one today (the a7C II only geotags through
 *    the phone app, and a film scan never can), but a future shot that does
 *    is pinned with no work.
 *
 * Placements live in their own git-ignored file (`photos.locations.json`),
 * never in the overrides or the manifest: the repository is public, and where
 * someone shoots — including, sooner or later, where they live — is not
 * something a push should publish by accident.
 *
 * Pure: no filesystem, no DOM. The server reads the file and the page draws
 * the pins; both go through here so they agree on what counts as a location.
 */

import { lensOfPhoto } from './kit';
import { encodePlanAgain } from './share';
import { distance, type LatLon } from './geo';

/** Hand placements by photo id. `via: 'phone'` marks one accepted from an
 *  iPhone-photo suggestion (issue #139) rather than tapped onto the map. */
export type PlacedLocations = Record<string, LatLon & { via?: 'phone' }>;

export type MineSource = 'placed' | 'phone' | 'gps';

/** One archive photograph, as Scout needs it. */
export interface MinePhoto {
  id: string;
  /** The smallest AVIF derivative — a pin is 44 px across. */
  thumb: string;
  /** Tiny blurred data URI, shown until `thumb` arrives. */
  placeholder: string;
  /** Dominant colour as CSS, for the pin's ring. */
  colour: string;
  chapter: string;
  capturedAt?: string;
  /** Present only when located. */
  lat?: number;
  lon?: number;
  source?: MineSource;
  /** "Plan again" (issue #160): its lens and moment as a Scout link query. */
  plan?: string;
}

/** A finite coordinate on the planet. Everything else is refused. */
export function isLatLon(value: unknown): value is LatLon {
  if (!value || typeof value !== 'object') return false;
  const { lat, lon } = value as Record<string, unknown>;
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

/** Validated rather than trusted — a hand-editable file, same posture
 *  `notes.ts` takes with its own. A bad entry is dropped, not fatal. */
export function parsePlacedLocations(value: unknown): PlacedLocations {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const placed: PlacedLocations = {};
  for (const [id, entry] of Object.entries(value as Record<string, unknown>)) {
    if (isLatLon(entry)) placed[id] = { lat: entry.lat, lon: entry.lon, ...((entry as { via?: unknown }).via === 'phone' ? { via: 'phone' as const } : {}) };
  }
  return placed;
}

/** What `resolveMinePhotos` needs of a manifest photo — kept structural so
 *  this module never imports the server-side types. */
export interface MineInput {
  id: string;
  placeholder: string;
  derivatives: { width: number; avif: string }[];
  exif: { capturedAt?: string; location?: { lat: number; lon: number }; camera?: string; lens?: string; focalLength?: string; aperture?: string; offset?: string };
  medium?: 'film' | 'digital';
  width?: number;
  height?: number;
}

export interface MineChapterInput {
  name: string;
  colour: string;
  photos: MineInput[];
}

/** How near another photo must be for "Plan again" to show (Luca, 8 Dec). */
export const PLAN_AGAIN_KM = 10;

/** Where each photo was taken, as far as it's known: placed by hand first, then GPS. */
export function placesOf(ids: { id: string; exif: { location?: unknown } }[], placed: PlacedLocations, gpsById: PlacedLocations = {}): Map<string, LatLon> {
  const at = new Map<string, LatLon>();
  for (const p of ids) {
    const where = placed[p.id] ?? gpsById[p.id] ?? (isLatLon(p.exif.location) ? p.exif.location : undefined);
    if (where) at.set(p.id, { lat: where.lat, lon: where.lon });
  }
  return at;
}

/** The photos taken within `km` of another one: the ones "Plan again" shows on. */
export function withNeighbour(places: Map<string, LatLon>, km = PLAN_AGAIN_KM): Set<string> {
  const list = [...places];
  const near = new Set<string>();
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (distance(list[i][1], list[j][1]) <= km * 1000) {
        near.add(list[i][0]);
        near.add(list[j][0]);
      }
    }
  }
  return near;
}

/** Every archive photo, located where it can be, in manifest order. */
export function resolveMinePhotos(chapters: MineChapterInput[], placed: PlacedLocations, gpsById: PlacedLocations = {}): MinePhoto[] {
  const out: MinePhoto[] = [];
  const near = withNeighbour(placesOf(chapters.flatMap((c) => c.photos), placed, gpsById));
  for (const chapter of chapters) {
    for (const photo of chapter.photos) {
      const smallest = [...photo.derivatives].sort((a, b) => a.width - b.width)[0];
      if (!smallest) continue;
      const mine: MinePhoto = {
        id: photo.id,
        thumb: smallest.avif,
        placeholder: photo.placeholder,
        colour: chapter.colour,
        chapter: chapter.name,
      };
      if (photo.exif.capturedAt) mine.capturedAt = photo.exif.capturedAt;
      const lens = photo.medium ? lensOfPhoto({ ...photo.exif, medium: photo.medium, width: photo.width, height: photo.height }) : null;
      if (lens && near.has(photo.id)) mine.plan = encodePlanAgain({ photo: photo.id, lens, taken: photo.exif.capturedAt?.slice(0, 19), offset: photo.exif.offset });
      const hand = placed[photo.id];
      const gps = gpsById[photo.id] ?? (isLatLon(photo.exif.location) ? photo.exif.location : undefined);
      const at = hand ?? gps;
      if (at) {
        mine.lat = at.lat;
        mine.lon = at.lon;
        mine.source = hand ? (hand.via === 'phone' ? 'phone' : 'placed') : 'gps';
      }
      out.push(mine);
    }
  }
  return out;
}

/** The located photos as GeoJSON for a clustered source. `order` is the
 *  photo's index in `photos`, so a cluster can carry its first member as a
 *  number (`clusterProperties` aggregates numbers, not strings). */
export function mineFeatures(photos: MinePhoto[]): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const features: GeoJSON.Feature<GeoJSON.Point>[] = [];
  photos.forEach((photo, order) => {
    if (photo.lat === undefined || photo.lon === undefined) return;
    features.push({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [photo.lon, photo.lat] },
      properties: { id: photo.id, order },
    });
  });
  return { type: 'FeatureCollection', features };
}

/**
 * The photo pin's edge in CSS pixels at a map zoom. Full size (44) from
 * street level in, shrinking to 22 at a whole-globe view, so a pin on the
 * globe marks a place instead of covering a country.
 */
export function minePinSize(zoom: number): number {
  const FAR = 3, NEAR = 12, SMALL = 22, FULL = 44;
  const t = Math.min(1, Math.max(0, (zoom - FAR) / (NEAR - FAR)));
  return Math.round(SMALL + (FULL - SMALL) * t);
}
