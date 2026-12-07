/**
 * Issue #173: kept spots with a picture and the next good light, soonest
 * first, from the Mac's cache. Runs against a throwaway dev server (never the
 * real archive), in WebKit at 390 px and Chromium at 1440 px:
 *
 *   COLOUR_ARCHIVE_DATA=<throwaway> COLOUR_ARCHIVE_INBOX=off npx astro dev --port 4461 --host 127.0.0.1
 *   E2E_ORIGIN=http://127.0.0.1:4461 E2E_DATA=<throwaway> node --import tsx --test tests/round15-kept-light.e2e.ts
 *
 * The cache is seeded in E2E_DATA with fresh readings, so no forecast is read;
 * Esri and the reference photo are routed to fixture images. Public places
 * only. Shots go in design-shots/round-15 (git-ignored).
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium, webkit, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { SIZES, ORIGIN, DATA } from './r13';
import { isoDateIn, shiftIsoDate } from '../src/lib/scout/daylight';
import { spotKey } from '../src/lib/scout/push-plan';
import { latToTileY, lonToTileX } from '../src/lib/scout/terrain';

const PHONE: BrowserContextOptions = { ...SIZES.phone, viewport: { width: 390, height: 664 } };
const DESK: BrowserContextOptions = { ...SIZES.desk };
const SCOUT = '/scout?at=22.2759,114.1455&tz=Asia/Hong_Kong&n=Victoria%20Peak&r=4';
const HK = 'Asia/Hong_Kong';
const PHOTO_URL = 'https://upload.wikimedia.org/fixture/clock-tower.jpg';

// Kept order: the clock tower (no light, a reference photo), Repulse Bay
// (lit tomorrow, satellite from an ancestor tile, slow), Victoria Peak (lit
// today, satellite tile of its own).
const CLOCK = { name: 'Tsim Sha Tsui clock tower', lat: 22.2935, lon: 114.1694, timeZone: HK, savedAt: 3, note: 'From the ferry pier\nsecond line', photos: [{ url: PHOTO_URL, credit: 'Fixture', source: 'manual' }] };
const BAY = { name: 'Repulse Bay', lat: 22.2364, lon: 114.1966, timeZone: HK, savedAt: 2, note: 'Low tide', frame: { sensor: 'ff', focalLengthMm: 24, orientation: 'landscape', bearing: 160, tiltDeg: 0 } };
const PEAK = { name: 'Victoria Peak', lat: 22.27594, lon: 114.14551, timeZone: HK, savedAt: 1 };
const SPOTS = [CLOCK, BAY, PEAK];

const tileAt = (s: { lat: number; lon: number }, z: number) => ({ z, x: Math.floor(lonToTileX(s.lon, z)), y: Math.floor(latToTileY(s.lat, z)) });
const BAY16 = tileAt(BAY, 16);
const BAY15 = tileAt(BAY, 15);
const PEAK16 = tileAt(PEAK, 16);

// Fixture pictures, each a colour that says where it came from.
const PEAK_RGB = [40, 110, 90];
const QUADRANTS = [[200, 40, 40], [40, 160, 60], [40, 70, 200], [220, 200, 40]]; // NW, NE, SW, SE
const BAY_RGB = QUADRANTS[(BAY16.y % 2) * 2 + (BAY16.x % 2)];
let peakTile: Buffer;
let ancestorTile: Buffer;
let photo: Buffer;

const CACHE = path.join(DATA, '.archive', 'scout.next-light.json');
let seededAt = 0;

/** A cache entry read ten minutes ago: fresh for another 2 h 50 m. */
function seedCache() {
  const now = Date.now();
  seededAt = now - 10 * 60_000;
  const today = isoDateIn(new Date(now), HK);
  const tomorrow = shiftIsoDate(today, 1);
  const H = 3600_000;
  const entry = (s: typeof SPOTS[number], events: { iso: string; event: string; when: number; verdict: string }[]) => ({
    spot: { key: spotKey(s.lat, s.lon), name: s.name, lat: s.lat, lon: s.lon, timeZone: HK },
    askedAt: seededAt, readAt: seededAt, events,
  });
  const store = {
    [spotKey(CLOCK.lat, CLOCK.lon)]: entry(CLOCK, [
      { iso: today, event: 'sunset', when: now + H, verdict: 'blocked' },
      { iso: tomorrow, event: 'sunrise', when: now + 12 * H, verdict: 'bare' },
    ]),
    [spotKey(BAY.lat, BAY.lon)]: entry(BAY, [
      { iso: today, event: 'sunset', when: now + 30 * 60_000, verdict: 'bare' },
      { iso: tomorrow, event: 'sunrise', when: now + 20 * H, verdict: 'lit' },
    ]),
    [spotKey(PEAK.lat, PEAK.lon)]: entry(PEAK, [
      { iso: today, event: 'sunset', when: now + 30 * 60_000, verdict: 'lit' },
      { iso: tomorrow, event: 'sunrise', when: now + 12 * H, verdict: 'lit' },
    ]),
  };
  fs.mkdirSync(path.dirname(CACHE), { recursive: true });
  fs.writeFileSync(CACHE, JSON.stringify(store, null, 2));
}

let phoneBrowser: Browser;
let deskBrowser: Browser;
before(async () => {
  assert.ok(DATA, 'E2E_DATA names the throwaway server’s data folder');
  assert.ok(!DATA.includes('Pictures/Colour Archive'), 'never the real archive');
  const solid = (rgb: number[], w = 256, h = 256) => sharp({ create: { width: w, height: h, channels: 3, background: { r: rgb[0], g: rgb[1], b: rgb[2] } } }).jpeg({ quality: 92 }).toBuffer();
  peakTile = await solid(PEAK_RGB);
  photo = await solid([200, 116, 58], 320, 240);
  const raw = Buffer.alloc(256 * 256 * 3);
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) raw.set(QUADRANTS[(y >= 128 ? 2 : 0) + (x >= 128 ? 1 : 0)], (y * 256 + x) * 3);
  ancestorTile = await sharp(raw, { raw: { width: 256, height: 256, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
  for (const b of [peakTile, ancestorTile]) assert.notEqual(b.byteLength, 2521, 'a fixture tile isn’t the size of Esri’s placeholder');
  [phoneBrowser, deskBrowser] = await Promise.all([webkit.launch(), chromium.launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist'] })]);
});
after(async () => {
  await Promise.all([phoneBrowser?.close(), deskBrowser?.close()]);
});

const shot = (page: Page, name: string) => {
  fs.mkdirSync('design-shots/round-15', { recursive: true });
  return page.screenshot({ path: `design-shots/round-15/173-${name}.png` });
};

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Scout on the throwaway server with the three spots kept, Esri and the photo routed. */
async function openScout(browser: Browser, context: BrowserContextOptions) {
  const ctx = await browser.newContext({ ...context, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.addInitScript(`try { localStorage.setItem('scout-spots.v1', ${JSON.stringify(JSON.stringify(SPOTS))}) } catch {}`);
  const esri: string[] = [];
  await ctx.route('**/World_Imagery/MapServer/tile/**', async (route) => {
    const m = route.request().url().match(/tile\/(\d+)\/(\d+)\/(\d+)/);
    const [z, y, x] = m ? m.slice(1).map(Number) : [0, 0, 0];
    esri.push(`${z}/${x}/${y}`);
    const headers = { 'access-control-allow-origin': '*', 'content-type': 'image/jpeg' };
    if (z === BAY16.z && x === BAY16.x && y === BAY16.y) {
      // Slow, and Esri's grey placeholder: the picture must come from z15.
      await wait(1500);
      return route.fulfill({ status: 200, headers, body: Buffer.alloc(2521) });
    }
    if (z === BAY15.z && x === BAY15.x && y === BAY15.y) return route.fulfill({ status: 200, headers, body: ancestorTile });
    return route.fulfill({ status: 200, headers, body: peakTile });
  });
  await ctx.route(PHOTO_URL, async (route) => {
    await wait(1500);
    return route.fulfill({ status: 200, headers: { 'content-type': 'image/jpeg' }, body: photo });
  });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.url().startsWith(ORIGIN) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url().slice(ORIGIN.length)}`);
  });
  const asks: { body: { spots: { key: string }[] }; answer: Promise<{ lights: Record<string, unknown>; read: number } | null> }[] = [];
  page.on('request', (r) => {
    if (r.url() === `${ORIGIN}/api/scout/next-light`) {
      asks.push({ body: JSON.parse(r.postData() || '{}'), answer: r.response().then((res) => res!.json()).catch(() => null) });
    }
  });
  await page.goto(ORIGIN + SCOUT, { waitUntil: 'load', timeout: 90_000 });
  await page.locator('#search-button').waitFor({ state: 'visible' });
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  return { ctx, page, problems, esri, asks };
}

/** Open the empty search, where the kept list lives. */
async function openList(page: Page, touch: boolean) {
  if (touch) await page.locator('#search-button').tap(); else await page.locator('#search-button').click();
  await page.locator('#place').fill('');
  await page.locator('#kept-list li').nth(2).waitFor();
}
async function closeList(page: Page, touch: boolean) {
  if (touch) await page.locator('#search-button').tap(); else await page.locator('#search-button').click();
  await page.locator('#kept').waitFor({ state: 'hidden' });
}

type Row = { spot: string; name: string; detail: string; h: number; box: { w: number; h: number }; bg: string; img: { src: string; ok: boolean; rgb: number[] | null } | null };
/** Each kept row, top to bottom: its spot, words, layout sizes (not the
 *  list's entrance transform), and its picture's colour at the centre. */
const rows = (page: Page): Promise<Row[]> => page.evaluate(`[...document.querySelectorAll('#kept-list li')].map((li) => {
  const pic = li.querySelector('.kept-pic');
  const img = pic && pic.querySelector('img');
  let rgb = null;
  if (img && img.complete && img.naturalWidth > 0) {
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      rgb = [...g.getImageData(c.width >> 1, c.height >> 1, 1, 1).data.slice(0, 3)];
    } catch { rgb = null; }
  }
  return {
    spot: li.dataset.spot,
    name: li.querySelector('.nm').textContent,
    detail: li.querySelector('.dt').textContent,
    h: li.offsetHeight,
    box: { w: pic ? pic.offsetWidth : 0, h: pic ? pic.offsetHeight : 0 },
    bg: pic ? getComputedStyle(pic).backgroundColor : '',
    img: img ? { src: img.getAttribute('src'), ok: img.complete && img.naturalWidth > 0, rgb } : null,
  };
})`);

const near = (a: number[] | null | undefined, b: number[], tol = 14) => !!a && a.every((v, i) => Math.abs(v - b[i]) <= tol);

for (const [label, size, touch] of [['phone', PHONE, true], ['desk', DESK, false]] as const) {
  test(`#173 ${label}: a picture and the next good light per spot, soonest first, from the cache`, async () => {
    seedCache();
    const o = await openScout(label === 'phone' ? phoneBrowser : deskBrowser, size);
    const { page } = o;
    try {
      await openList(page, touch);
      const first = await rows(page);
      // Before the slow pictures: the box, in --border, at its full size.
      const border = await page.evaluate(`(() => { const s = document.createElement('span'); s.style.color = 'var(--border)'; document.getElementById('kept').append(s); const c = getComputedStyle(s).color; s.remove(); return c; })()`);
      const bay0 = first.find((r) => r.name === BAY.name)!;
      assert.equal(bay0.img, null, 'Repulse Bay’s picture is still coming: the plain box');
      assert.equal(bay0.bg, border, 'the box is var(--border)');

      // One request, every kept spot, answered from the cache.
      await page.waitForFunction(`document.querySelector('#kept-list li .dt')?.textContent.endsWith('lit')`, null, { timeout: 10_000 });
      assert.equal(o.asks.length, 1, 'one request for the open list');
      assert.deepEqual(o.asks[0].body.spots.map((s) => s.key).sort(), SPOTS.map((s) => spotKey(s.lat, s.lon)).sort());
      const answer1 = await o.asks[0].answer;
      assert.equal(answer1?.read, 0, 'no forecast read on the first open');

      // Soonest first: lit today, lit tomorrow, then the one with none.
      await page.waitForFunction(`[...document.querySelectorAll('#kept-list img')].length === 3 && [...document.querySelectorAll('#kept-list img')].every((i) => i.complete && i.naturalWidth > 0)`, null, { timeout: 15_000 });
      await page.waitForTimeout(200);
      const done = await rows(page);
      assert.deepEqual(done.map((r) => [r.name, r.spot]), [[PEAK.name, '2'], [BAY.name, '1'], [CLOCK.name, '0']], 'data-spot keeps the kept index');
      assert.deepEqual(done.map((r) => r.detail), [
        'Today sunset · lit',
        'Tomorrow sunrise · lit · 24 mm · 160° · Low tide',
        '22.2935°N 114.1694°E · From the ferry pier',
      ]);

      // The pictures: the photo, the satellite tile, and a crop of the ancestor's quadrant.
      const [peak, bay, clock] = done;
      assert.equal(clock.img?.src, PHOTO_URL, 'the reference photo');
      assert.match(peak.img?.src ?? '', /^blob:/, 'a satellite crop');
      assert.ok(near(peak.img?.rgb, PEAK_RGB), `the z16 tile: ${peak.img?.rgb}`);
      assert.match(bay.img?.src ?? '', /^blob:/);
      assert.ok(near(bay.img?.rgb, BAY_RGB), `the ancestor’s quadrant, not the placeholder: ${bay.img?.rgb} vs ${BAY_RGB}`);
      assert.ok(o.esri.includes(`15/${BAY15.x}/${BAY15.y}`), 'went up to z15 for Repulse Bay');
      assert.ok(o.esri.includes(`16/${PEAK16.x}/${PEAK16.y}`));

      // Nothing moved when the pictures and the light arrived.
      for (const r of done) {
        const was = first.find((f) => f.spot === r.spot)!;
        assert.equal(r.h, was.h, `${r.name}: row ${was.h} → ${r.h}`);
        assert.deepEqual(r.box, { w: 40, h: 40 });
        assert.deepEqual(was.box, { w: 40, h: 40 });
      }
      await shot(page, label === 'phone' ? 'phone-390-webkit' : 'desk-1440-chromium');

      // Axe on the open list.
      const axe = await new AxeBuilder({ page })
        .include('#kept')
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
        .analyze();
      assert.deepEqual(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), [], 'axe, WCAG 2.2 A and AA, list open');

      // The answer's own redraw didn't ask again; a second open asks once
      // more, still from the cache.
      assert.equal(o.asks.length, 1, 'still one request after the redraws');
      await closeList(page, touch);
      const asked = page.waitForRequest(`${ORIGIN}/api/scout/next-light`);
      if (touch) await page.locator('#search-button').tap(); else await page.locator('#search-button').click();
      await page.locator('#kept-list li').nth(2).waitFor();
      await asked;
      await page.waitForTimeout(800);
      assert.equal(o.asks.length, 2, 'one more request for the second open');
      const answer2 = await o.asks[1].answer;
      assert.equal(answer2?.read, 0, 'no forecast read on the second open');
      assert.deepEqual(answer2?.lights, answer1?.lights);
      const cache = JSON.parse(fs.readFileSync(CACHE, 'utf8')) as Record<string, { readAt: number }>;
      assert.ok(Object.values(cache).every((e) => e.readAt === seededAt), 'the cache wasn’t read again');
      assert.deepEqual(o.problems, []);
    } finally {
      await o.ctx.close();
    }
  });
}

test('#173 a failed request changes nothing visible', async () => {
  seedCache();
  const o = await openScout(deskBrowser, DESK);
  const { page } = o;
  const said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  try {
    await page.route('**/api/scout/next-light', (route) => route.fulfill({ status: 500, body: 'no' }));
    await openList(page, false);
    await page.waitForTimeout(1500);
    const now = await rows(page);
    assert.deepEqual(now.map((r) => r.name), SPOTS.map((s) => s.name), 'kept order');
    assert.deepEqual(now.map((r) => r.detail), ['22.2935°N 114.1694°E · From the ferry pier', '24 mm · 160° · Low tide', '22.2759°N 114.1455°E'], 'the lines as before');
    assert.ok(said.some((s) => s.includes('[scout] next light')), `the console says why: ${JSON.stringify(said.slice(-5))}`);
    assert.equal(await page.locator('#toast').isVisible(), false, 'no note');
  } finally {
    await o.ctx.close();
  }
});
