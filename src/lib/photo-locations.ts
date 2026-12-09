/**
 * Hand-placed photo locations — the file behind Scout's "your photos" layer.
 *
 * Its own git-ignored file for the reason `LOCATIONS_PATH` gives: where
 * someone shoots is private, and the overrides and manifest are committed to
 * a public repository. Same read-modify-write posture as `notes.ts`.
 */
import fs from 'node:fs/promises';
import { GPS_PATH, LOCATIONS_PATH, PLACE_DISMISSED_PATH } from './paths';
import { parseHeadings, parsePlacedLocations, type PlacedLocations } from './scout/mine';
import type { LatLon } from './scout/geo';

async function readLocationsFile(): Promise<unknown> {
  try {
    return JSON.parse(await fs.readFile(LOCATIONS_PATH, 'utf8'));
  } catch {
    return {};
  }
}

export async function readPlacedLocations(): Promise<PlacedLocations> {
  return parsePlacedLocations(await readLocationsFile());
}

/** Headings set on Scout (issue #222), by id: on a placement, or on their own for a GPS-placed photo. */
export async function readPlacedHeadings(): Promise<Record<string, number>> {
  return parseHeadings(await readLocationsFile());
}

async function writeTo(file: string, value: unknown): Promise<void> {
  const tmp = `${file}.${process.pid}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(value, null, 2));
  await fs.rename(tmp, file);
}
/** Placements, plus a bare `{ heading }` for a heading whose photo has no placement. */
const write = (placed: PlacedLocations, headings: Record<string, number>) => {
  const out: Record<string, unknown> = { ...placed };
  for (const [id, heading] of Object.entries(headings)) out[id] = { ...(placed[id] ?? {}), heading };
  return writeTo(LOCATIONS_PATH, out);
};

let writeChain: Promise<unknown> = Promise.resolve();
function serialized(fn: () => Promise<void>): Promise<void> {
  const run = writeChain.then(fn, fn);
  writeChain = run.catch(() => {});
  return run;
}

/** Place one photo, or (with `null`) forget its placement — it then falls
 *  back to its GPS, if it has any. */
export function setPlacedLocation(id: string, at: LatLon | null, via?: 'phone'): Promise<void> {
  return serialized(async () => {
    const raw = await readLocationsFile();
    const placed = parsePlacedLocations(raw);
    const headings = parseHeadings(raw);
    // A move keeps the heading; removing the placement takes it too.
    if (at) placed[id] = { lat: at.lat, lon: at.lon, ...(via ? { via } : {}) };
    else {
      delete placed[id];
      delete headings[id];
    }
    await write(placed, headings);
  });
}

/** Which way the camera faced for one photo (issue #222), or (with `null`) forget it. */
export function setPlacedHeading(id: string, heading: number | null): Promise<void> {
  return serialized(async () => {
    const raw = await readLocationsFile();
    const placed = parsePlacedLocations(raw);
    const headings = parseHeadings(raw);
    if (heading === null) delete headings[id];
    else headings[id] = heading;
    for (const p of Object.values(placed)) delete p.heading;
    await write(placed, headings);
  });
}

/** GPS from the photos' own EXIF, by id (issue #139). */
export async function readGpsLocations(): Promise<PlacedLocations> {
  try {
    return parsePlacedLocations(JSON.parse(await fs.readFile(GPS_PATH, 'utf8')));
  } catch {
    return {};
  }
}

/** Record GPS read at ingest. */
export function addGpsLocations(found: Record<string, LatLon & { heading?: number }>): Promise<void> {
  if (Object.keys(found).length === 0) return Promise.resolve();
  return serialized(async () => {
    const gps = await readGpsLocations();
    for (const [id, at] of Object.entries(found)) gps[id] = { lat: at.lat, lon: at.lon, ...(at.heading !== undefined ? { heading: at.heading } : {}) };
    await writeTo(GPS_PATH, gps);
  });
}

/** Ids whose place suggestion was turned down. */
export async function readDismissedPlaces(): Promise<Set<string>> {
  try {
    const raw = JSON.parse(await fs.readFile(PLACE_DISMISSED_PATH, 'utf8'));
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : []);
  } catch {
    return new Set();
  }
}

export function dismissPlace(id: string): Promise<void> {
  return serialized(async () => {
    const ids = await readDismissedPlaces();
    ids.add(id);
    await writeTo(PLACE_DISMISSED_PATH, [...ids]);
  });
}
