/**
 * The kept list's next good light, read on this Mac (issue #173).
 *
 * The page asks for all its kept spots in one request and never calls the
 * forecast itself (the burst #64 and #83 avoided). Each spot's next three
 * days of sunrises and sunsets are read here with the push loop's own
 * reading (push.ts `readingFor`), kept for three hours in NEXT_LIGHT_PATH
 * and recorded beside #143's readings. The push loop's clock refreshes every
 * spot asked for in the last fourteen days, whether or not notifications are
 * on, and forgets the rest.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { NEXT_LIGHT_PATH } from './paths';
import { readingFor } from './push';
import { recordReadings } from './sky-readings';
import { fetchHorizonPair, type HorizonPair } from './scout/weather-client';
import { isoDateIn } from './scout/daylight';
import { skyDays } from './scout/sky-week';
import { spotKey, type PushSpot } from './scout/push-plan';
import { MAX_SPOTS } from './scout/spots';
import type { StoredReading } from './scout/sky-check';
import { nextLit, type LightEvent, type NextLight } from './scout/kept-light';

/** A reading this young is used as it is. */
export const FRESH_MS = 3 * 3600_000;
/** A spot no page has asked about for this long is dropped. */
export const KEEP_MS = 14 * 86_400_000;
/** Today, tomorrow and the day after, in the spot's zone. */
const DAYS = 3;

interface Entry {
  spot: PushSpot;
  askedAt: number;
  /** 0 until first read. */
  readAt: number;
  events: LightEvent[];
}
type Store = Record<string, Entry>;

async function read(): Promise<Store> {
  try {
    const raw = JSON.parse(await fs.readFile(NEXT_LIGHT_PATH, 'utf8'));
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Store) : {};
  } catch {
    return {};
  }
}

let chain: Promise<unknown> = Promise.resolve();
/** Read, change and write the cache, one change at a time. */
function change<T>(fn: (s: Store) => T): Promise<T> {
  const run = chain.then(async () => {
    const s = await read();
    const out = fn(s);
    await fs.mkdir(path.dirname(NEXT_LIGHT_PATH), { recursive: true });
    const tmp = `${NEXT_LIGHT_PATH}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(s, null, 2));
    await fs.rename(tmp, NEXT_LIGHT_PATH);
    return out;
  });
  chain = run.catch(() => {});
  return run;
}

function zoneOrUtc(timeZone: unknown): string {
  if (typeof timeZone !== 'string' || !timeZone) return 'UTC';
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone });
    return timeZone;
  } catch {
    return 'UTC';
  }
}

/** The spots a page sent, checked: at most MAX_SPOTS, keyed here, one per key. */
export function cleanSpots(spots: unknown): PushSpot[] {
  const out = new Map<string, PushSpot>();
  for (const x of Array.isArray(spots) ? spots : []) {
    if (out.size >= MAX_SPOTS) break;
    const lat = x?.lat, lon = x?.lon;
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const key = spotKey(lat, lon);
    if (!out.has(key)) out.set(key, { key, name: String(x.name ?? 'Kept spot').slice(0, 80), lat, lon, timeZone: zoneOrUtc(x.timeZone) });
  }
  return [...out.values()];
}

type FetchPair = typeof fetchHorizonPair;

/** One forecast pair per place and bearing within a pass: days a week apart often share a bearing. */
function passFetch(): FetchPair {
  const pairs = new Map<string, Promise<HorizonPair>>();
  return (lat, lon, bearing, distanceM) => {
    const key = `${lat},${lon},${bearing},${distanceM}`;
    let pair = pairs.get(key);
    if (!pair) {
      pair = fetchHorizonPair(lat, lon, bearing, distanceM);
      pairs.set(key, pair);
    }
    return pair;
  };
}

/** A spot's coming sunrises and sunsets, read now. Throws when the forecast can't be had. */
async function readSpot(spot: PushSpot, now: number, fetchPair: FetchPair): Promise<LightEvent[]> {
  const today = isoDateIn(new Date(now), spot.timeZone);
  const events: LightEvent[] = [];
  const said: StoredReading[] = [];
  for (const event of ['sunrise', 'sunset'] as const) {
    for (const day of skyDays(spot.lat, spot.lon, today, spot.timeZone, event, DAYS)) {
      if (+day.when <= now) continue;
      const got = await readingFor(spot, { event, iso: day.iso, when: day.when }, fetchPair);
      events.push({ iso: day.iso, event, when: +day.when, verdict: got?.verdict ?? 'unknown' });
      // Issue #143: what was said, to check against the photos later.
      if (got && got.verdict !== 'unknown') said.push({ iso: day.iso, event, when: +day.when, verdict: got.verdict, note: got.note });
    }
  }
  if (said.length) await recordReadings(spot, said, now).catch(() => {});
  return events.sort((a, b) => a.when - b.when);
}

/** Reads under way, by spot key, so a page and the loop never read one spot twice at once. */
const inflight = new Map<string, Promise<void>>();

/** Read one spot and keep what came back. A failed read leaves the old entry. Never throws. */
function refreshSpot(spot: PushSpot, now: number, fetchPair: FetchPair): Promise<void> {
  const going = inflight.get(spot.key);
  if (going) return going;
  const run = (async () => {
    try {
      const events = await readSpot(spot, now, fetchPair);
      await change((s) => {
        const entry = s[spot.key];
        if (entry) Object.assign(entry, { readAt: now, events });
      });
    } catch (err) {
      console.warn(`[next-light] couldn’t read ${spot.key}:`, err instanceof Error ? err.message : err);
    } finally {
      inflight.delete(spot.key);
    }
  })();
  inflight.set(spot.key, run);
  return run;
}

const isDue = (entry: Entry, now: number): boolean => !(now - entry.readAt < FRESH_MS);

export interface NextLights {
  lights: Record<string, NextLight | null>;
  /** How many spots' forecasts were read during this request. */
  read: number;
}

/**
 * The next good light for each spot a page keeps. Only spots never read, or
 * read three hours ago or more, are read, one at a time.
 */
export async function nextLights(input: unknown, now = Date.now()): Promise<NextLights> {
  const spots = cleanSpots(input);
  if (!spots.length) return { lights: {}, read: 0 };
  const due = await change((s) => {
    const out: PushSpot[] = [];
    for (const spot of spots) {
      const entry = (s[spot.key] ??= { spot, askedAt: now, readAt: 0, events: [] });
      Object.assign(entry, { spot, askedAt: now });
      if (isDue(entry, now)) out.push(spot);
    }
    return out;
  });
  const fetchPair = passFetch();
  for (const spot of due) await refreshSpot(spot, now, fetchPair);
  const s = await read();
  const lights: Record<string, NextLight | null> = {};
  for (const spot of spots) {
    const events = s[spot.key]?.events;
    lights[spot.key] = Array.isArray(events) ? nextLit(events, now) : null;
  }
  return { lights, read: due.length };
}

/**
 * The push loop's turn (push.ts `startPush`): forget spots no page has asked
 * about in fourteen days and read the rest that are due. Never throws.
 */
export async function refreshNextLight(now = Date.now()): Promise<number> {
  try {
    if (!Object.keys(await read()).length) return 0;
    const due = await change((s) => {
      const out: PushSpot[] = [];
      for (const [key, entry] of Object.entries(s)) {
        if (!entry?.spot || !(now - entry.askedAt <= KEEP_MS)) delete s[key];
        else if (isDue(entry, now)) out.push(entry.spot);
      }
      return out;
    });
    const fetchPair = passFetch();
    for (const spot of due) await refreshSpot(spot, now, fetchPair);
    return due.length;
  } catch (err) {
    console.warn('[next-light] refresh failed', err);
    return 0;
  }
}
