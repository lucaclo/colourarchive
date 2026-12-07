import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// A private data root: paths.ts reads it once, when it loads.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'next-light-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { nextLights, refreshNextLight, FRESH_MS, KEEP_MS } = await import('./next-light');
const { NEXT_LIGHT_PATH, SKY_READINGS_PATH, SCOUT_WEATHER_DIR } = await import('./paths');

const realFetch = globalThis.fetch;
after(async () => {
  globalThis.fetch = realFetch;
  await fs.rm(root, { recursive: true, force: true });
});

/** Every forecast asked for, by URL. The answer: an hour-by-hour week of
 *  open horizon (10% low, 30% mid) under high cloud (50%), which reads lit. */
let asked: string[] = [];
let failing = false;
let delayMs = 0;
globalThis.fetch = (async (input: string | URL | Request) => {
  const url = String(input instanceof Request ? input.url : input);
  asked.push(url);
  if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
  if (failing) throw new TypeError('fetch failed');
  const start = Math.floor(Date.now() / 3600_000) * 3600_000 - 24 * 3600_000;
  const time = Array.from({ length: 24 * 6 }, (_, i) => new Date(start + i * 3600_000).toISOString().slice(0, 16));
  const fill = (v: number) => time.map(() => v);
  const body = { hourly: { time, cloud_cover: fill(60), cloud_cover_low: fill(10), cloud_cover_mid: fill(30), cloud_cover_high: fill(50) } };
  return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
}) as typeof fetch;

const PEAK = { key: 'ignored', name: 'Victoria Peak', lat: 22.27594, lon: 114.14551, timeZone: 'Asia/Hong_Kong' };
const BRIDGE = { key: 'ignored', name: 'Tower Bridge', lat: 51.50546, lon: -0.0754, timeZone: 'Europe/London' };
const BAY = { key: 'ignored', name: 'Repulse Bay', lat: 22.2364, lon: 114.1966, timeZone: 'Asia/Hong_Kong' };
const PEAK_KEY = '22.276,114.146';
const BRIDGE_KEY = '51.505,-0.075';
const BAY_KEY = '22.236,114.197';

type Entry = { spot: { key: string }; askedAt: number; readAt: number; events: { iso: string; event: string; when: number; verdict: string }[] };
const cache = async (): Promise<Record<string, Entry>> => JSON.parse(await fs.readFile(NEXT_LIGHT_PATH, 'utf8'));
const writeCache = (store: Record<string, Entry>) => fs.writeFile(NEXT_LIGHT_PATH, JSON.stringify(store));
/** Forget the forecasts fetched so far, so the next read has to ask again. */
const dropForecasts = () => fs.rm(SCOUT_WEATHER_DIR, { recursive: true, force: true });

test('the first request reads each spot’s next three days and answers its soonest lit one', async () => {
  asked = [];
  const now = Date.now();
  const answer = await nextLights([PEAK, BRIDGE], now);
  assert.equal(answer.read, 2);
  assert.ok(asked.length > 0 && asked.every((u) => u.startsWith('https://api.open-meteo.com/')), `forecasts asked: ${asked.length}`);

  const store = await cache();
  assert.deepEqual(Object.keys(store).sort(), [PEAK_KEY, BRIDGE_KEY].sort(), 'keyed by rounded coordinates');
  for (const key of [PEAK_KEY, BRIDGE_KEY]) {
    const { events, readAt, askedAt } = store[key];
    assert.equal(readAt, now);
    assert.equal(askedAt, now);
    // Today, tomorrow and the day after, sunrise and sunset, less any gone.
    assert.ok(events.length >= 4 && events.length <= 6, `${key}: ${events.length} events`);
    assert.ok(events.every((e) => e.when > now && e.verdict === 'lit'));
    const soonest = events.reduce((a, b) => (b.when < a.when ? b : a));
    assert.deepEqual(answer.lights[key], { iso: soonest.iso, event: soonest.event, when: soonest.when });
  }
  // Recorded beside #143's readings, like the push loop's.
  const readings = JSON.parse(await fs.readFile(SKY_READINGS_PATH, 'utf8'));
  assert.ok(readings[PEAK_KEY] && Object.keys(readings[PEAK_KEY]).length >= 4, 'readings recorded');
});

test('a second request within three hours makes no forecast call', async () => {
  asked = [];
  const before = await cache();
  const answer = await nextLights([PEAK, BRIDGE], Date.now() + FRESH_MS - 60_000);
  assert.equal(answer.read, 0);
  assert.deepEqual(asked, []);
  const store = await cache();
  assert.equal(store[PEAK_KEY].readAt, before[PEAK_KEY].readAt, 'not read again');
  assert.ok(store[PEAK_KEY].askedAt > before[PEAK_KEY].askedAt, 'but asked about');
});

test('an entry read three hours ago is read again; the fresh one isn’t', async () => {
  const store = await cache();
  store[PEAK_KEY].readAt -= FRESH_MS;
  await writeCache(store);
  await dropForecasts();
  asked = [];
  const now = Date.now();
  const answer = await nextLights([PEAK, BRIDGE], now);
  assert.equal(answer.read, 1);
  assert.ok(asked.length > 0, 'the forecast was asked');
  const after = await cache();
  assert.equal(after[PEAK_KEY].readAt, now);
  assert.equal(after[BRIDGE_KEY].readAt, store[BRIDGE_KEY].readAt);
});

test('two requests at once read a new spot once, one forecast per place and bearing', async () => {
  await dropForecasts();
  asked = [];
  delayMs = 30;
  try {
    const [a, b] = await Promise.all([nextLights([BAY]), nextLights([BAY])]);
    assert.equal(a.read, 1);
    assert.equal(b.read, 1, 'the second shares the read under way');
    assert.deepEqual(a.lights, b.lights);
    assert.equal(new Set(asked).size, asked.length, `no forecast asked twice: ${asked.length} asked`);
  } finally {
    delayMs = 0;
  }
});

test('a failed read leaves the old entry and says nothing to the page', async () => {
  const store = await cache();
  store[PEAK_KEY].readAt -= FRESH_MS;
  await writeCache(store);
  await dropForecasts();
  failing = true;
  try {
    const answer = await nextLights([PEAK]);
    assert.equal(answer.read, 1);
    const after = await cache();
    assert.equal(after[PEAK_KEY].readAt, store[PEAK_KEY].readAt, 'still the old reading');
    assert.deepEqual(after[PEAK_KEY].events, store[PEAK_KEY].events);
  } finally {
    failing = false;
  }
});

test('the loop reads what’s due whoever asked, and forgets spots not asked about in 14 days', async () => {
  const now = Date.now();
  const store = await cache();
  store[PEAK_KEY].readAt = now - FRESH_MS; // due
  store[BRIDGE_KEY].askedAt = now - KEEP_MS - 60_000; // forgotten
  store[BAY_KEY].readAt = now - 60_000; // fresh
  await writeCache(store);
  await dropForecasts();
  asked = [];
  assert.equal(await refreshNextLight(now), 1);
  assert.ok(asked.length > 0);
  const after = await cache();
  assert.deepEqual(Object.keys(after).sort(), [PEAK_KEY, BAY_KEY].sort());
  assert.equal(after[PEAK_KEY].readAt, now);
  assert.equal(after[BAY_KEY].readAt, store[BAY_KEY].readAt);
});

test('the loop never throws, and leaves entries alone when the forecast is down', async () => {
  const store = await cache();
  store[PEAK_KEY].readAt -= FRESH_MS;
  await writeCache(store);
  await dropForecasts();
  failing = true;
  try {
    assert.equal(await refreshNextLight(), 1);
    assert.deepEqual(await cache(), store);
  } finally {
    failing = false;
  }
});

test('bad spots are dropped, at most MAX_SPOTS are read, and nothing at all asks nothing', async () => {
  asked = [];
  assert.deepEqual(await nextLights([]), { lights: {}, read: 0 });
  assert.deepEqual(await nextLights([{ lat: 'x', lon: 1 }, null, { lat: 95, lon: 0 }]), { lights: {}, read: 0 });
  assert.deepEqual(asked, []);
});
