/**
 * Issue #222: a placed photo's card names the light on its subject, asks once
 * which way you faced when it doesn't know, and Plan again finds the same
 * light. Runs against a throwaway dev server (never the real archive), in
 * Chromium with Metal:
 *
 *   COLOUR_ARCHIVE_DATA=<throwaway> COLOUR_ARCHIVE_INBOX=off npx astro dev --port 4448 --host 127.0.0.1
 *   E2E_ORIGIN=http://127.0.0.1:4448 E2E_DATA=<throwaway> node --import tsx --test tests/round19-subject-light.e2e.ts
 *
 * The fixture rewrites the throwaway's placements and two photos' capture
 * times. The places are made up, at sea (40° N, 40° W), never a real one.
 * Shots go in design-shots/round-19 (git-ignored).
 *
 * The hand calculation for photo A, 1 June 2026 09:00 at −03:00 = 12:00 UTC:
 *   solar time 12:00 − 40°/15 h + 2.1 min (equation of time) = 09:22.1,
 *   hour angle −39.47°, declination 22.09°;
 *   altitude = asin(sin40·sin22.09 + cos40·cos22.09·cos39.47) = asin(0.7898) = 52.2°;
 *   azimuth: cos A = (sin22.09 − sin52.2·sin40) / (cos52.2·cos40) = −0.280, so A = 106.3° (morning, east).
 *   Facing 45°, 35 mm on full frame: 54.3° across. Subject mask centroid x = 0.9:
 *   atan(0.8·tan27.15°) = 22.3° right, so the subject is at 67.3°.
 *   Sun 106.3 − 67.3 = 39.0° off the line to the subject: within 45°, "Sun behind them".
 *   (Centred, it would be 61.3° off: side light. The mask decides it.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { SIZES, ORIGIN, DATA } from './r13';
import { sunPosition } from '../src/lib/scout/sun';
import { subjectBearing, subjectLight, photoHfov } from '../src/lib/scout/subject-light';
import { sameLightAhead } from '../src/lib/scout/relight';
import { decodePlanAgain } from '../src/lib/scout/share';
import AxeBuilder from '@axe-core/playwright';

/** WCAG 2.2 A and AA on one part of the page: no serious or critical finding. */
async function axeClean(page: Page, selector: string) {
  const { violations } = await new AxeBuilder({ page }).include(selector).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  assert.deepEqual(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`), [], selector);
}

const A = '2ab913bca95ec4be'; // 35 mm, landscape
const B = 'c3c9da2aecb2dbb0';
const PLACE_A = { lat: 40, lon: -40 };
const PLACE_B = { lat: 40.02, lon: -40 };
const HEADING_A = 45;
const TAKEN_A = '2026-06-01T09:00:00.000Z';
const TAKEN_B = '2026-06-01T09:30:00.000Z';
const OFFSET = '-03:00';

const ARCHIVE = path.join(DATA, '.archive');
const LOCATIONS = path.join(ARCHIVE, 'photos.locations.json');
const MASK = `${A}-cover-mask.png`;

const DESK: BrowserContextOptions = { ...SIZES.desk };
const PHONE: BrowserContextOptions = { ...SIZES.phone, viewport: { width: 390, height: 664 } };

let browser: Browser;

type StoredPhoto = { id: string; exif: Record<string, unknown>; coverMask?: unknown };
/** Scout's map, which the page hands to tests as `window.scout.map()`. */
type ScoutWindow = { scout?: { map?: () => MapLibreMap } };

function patchJson<T>(file: string, edit: (value: T) => void) {
  const value = JSON.parse(fs.readFileSync(file, 'utf8'));
  edit(value);
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA names the throwaway server’s data folder');
  assert.ok(!DATA.includes('Pictures/Colour Archive'), 'never the real archive');
  // A mask with its subject in columns 340–379 of 400: centroid x = 360/400 = 0.9.
  const raw = Buffer.alloc(400 * 225 * 4, 255);
  for (let y = 0; y < 225; y++) for (let x = 0; x < 400; x++) if (x < 340 || x >= 380) raw[(y * 400 + x) * 4 + 3] = 0;
  await sharp(raw, { raw: { width: 400, height: 225, channels: 4 } }).png().toFile(path.join(ARCHIVE, 'public', 'img', MASK));
  const exif = (p: StoredPhoto) => {
    if (p.id === A) Object.assign(p.exif, { capturedAt: TAKEN_A, offset: OFFSET });
    if (p.id === B) Object.assign(p.exif, { capturedAt: TAKEN_B, offset: OFFSET });
  };
  patchJson(path.join(ARCHIVE, 'src', 'data', 'photos.json'), (photos: StoredPhoto[]) => {
    for (const p of photos) {
      exif(p);
      if (p.id === A) p.coverMask = { png: `/img/${MASK}`, width: 400, height: 225 };
      if (p.id === B) p.coverMask = null;
    }
  });
  let seen = 0;
  patchJson(path.join(ARCHIVE, 'src', 'data', 'manifest.json'), (m: { chapters: { photos: StoredPhoto[] }[] }) => {
    for (const c of m.chapters) {
      for (const p of c.photos) {
        if (p.id !== A && p.id !== B) continue;
        exif(p);
        seen++;
      }
    }
  });
  assert.equal(seen, 2, 'both test photos are in the throwaway manifest');
  // Only the made-up places; B has no heading, so its card asks.
  fs.writeFileSync(LOCATIONS, JSON.stringify({ [A]: { ...PLACE_A, heading: HEADING_A }, [B]: PLACE_B }, null, 2));
  browser = await chromium.launch({ args: ['--use-angle=metal', '--ignore-gpu-blocklist'] });
});
after(async () => {
  await browser?.close();
});

const shot = (page: Page, name: string) => {
  fs.mkdirSync('design-shots/round-19', { recursive: true });
  return page.screenshot({ path: `design-shots/round-19/222-${name}.png` });
};

async function openScout(context: BrowserContextOptions, query = `at=${PLACE_A.lat + 0.01},${PLACE_A.lon}`) {
  const ctx = await browser.newContext({ ...context, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.route(`${ORIGIN}/img/**`, (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.slice('/img/'.length));
    const file = path.join(ARCHIVE, 'public', 'img', name);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fallback();
  });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    // A 502 from the forecast is the weather service, not this.
    if (r.url().startsWith(ORIGIN) && r.status() >= 500 && !r.url().includes('/api/scout/weather')) problems.push(`${r.status()} ${r.url().slice(ORIGIN.length)}`);
  });
  await page.goto(`${ORIGIN}/scout?${query}`, { waitUntil: 'load', timeout: 60_000 });
  await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  await page.waitForFunction(() => Boolean((window as unknown as ScoutWindow).scout?.map?.()?.isStyleLoaded()), null, { timeout: 30_000 });
  return { ctx, page, problems };
}

/** Both made-up places in view, north up and flat, and the pin of `id` tapped. */
async function openCard(page: Page, id: string) {
  // Scout flies to the link's place on its own; let that finish, then hold the camera still.
  await page.waitForTimeout(1500);
  const up = (page.viewportSize()?.width ?? 1440) < 600 ? 170 : 0;
  await page.evaluate(([lat, lon, dy]) => new Promise<void>((done) => {
    const map = (window as unknown as ScoutWindow).scout!.map!();
    map.stop();
    map.jumpTo({ center: [lon, lat], zoom: 13, bearing: 0, pitch: 0 });
    // On a phone the panel covers the lower half: the places sit higher.
    if (dy) map.panBy([0, dy], { duration: 0 });
    map.once('idle', () => done());
    map.triggerRepaint();
  }), [PLACE_A.lat + 0.01, PLACE_A.lon, up]);
  const pin = page.locator(`.mine-pin:has(img[src*="${id}"])`);
  await pin.waitFor({ state: 'visible', timeout: 20_000 });
  await pin.click();
  await page.locator('.mine-card').waitFor({ state: 'visible' });
  return pin;
}

test('a photo with a heading names the light on its subject, as worked by hand', async () => {
  // The same arithmetic as the header, in code: the subject at x = 0.9.
  const sun = sunPosition(PLACE_A.lat, PLACE_A.lon, new Date('2026-06-01T12:00:00Z'));
  assert.ok(Math.abs(sun.azimuth - 106.3) < 0.2 && Math.abs(sun.altitude - 52.2) < 0.2, `${sun.azimuth} ${sun.altitude}`);
  const hfov = photoHfov({ sensor: 'ff', focalLengthMm: 35 }, 6350, 3572);
  assert.equal(subjectLight(sun, subjectBearing(HEADING_A, 0.9, hfov)), 'Sun behind them');
  assert.equal(subjectLight(sun, subjectBearing(HEADING_A, null, hfov)), 'Side light from the right');

  const { ctx, page, problems } = await openScout(DESK);
  await openCard(page, A);
  const line = page.locator('.mine-card .mine-card-light');
  await assert.doesNotReject(line.waitFor({ state: 'visible', timeout: 10_000 }));
  assert.equal(await line.textContent(), 'Sun behind them');
  assert.equal(await page.locator('.mine-card .mine-card-ask').count(), 0, 'a known heading is not asked for');
  await shot(page, 'card-1440');

  // Plan again: the same light on the subject, at the photo's altitude.
  await page.locator('.mine-card button', { hasText: 'Plan again' }).click();
  await page.waitForURL(/pb=/, { timeout: 15_000 });
  const plan = decodePlanAgain(new URL(page.url()).search);
  assert.ok(plan?.bearing !== undefined && Math.abs(plan.bearing - 67.3) < 0.3, `bearing to the subject ${plan?.bearing}`);
  const when = page.locator('#replan-when');
  await page.waitForFunction(() => Boolean(document.getElementById('replan-when')?.textContent), null, { timeout: 30_000 });
  const text = (await when.textContent()) ?? '';
  const expected = sameLightAhead(PLACE_A.lat, PLACE_A.lon, new Date('2026-06-01T12:00:00Z'), new Date(), undefined, { bearing: plan!.bearing! });
  if (expected.kind !== 'light') return assert.fail(`expected a light match, got ${expected.kind}`);
  assert.equal(subjectLight(sunPosition(PLACE_A.lat, PLACE_A.lon, expected.at), plan!.bearing!), 'Sun behind them');
  assert.ok(text.startsWith('Sun behind them on '), text);
  assert.ok(text.endsWith(`${expected.altitude.toFixed(0)}° up.`), text);
  await shot(page, 'plan-again-1440');
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('a photo without a heading asks once, and a drag on the map answers it', async () => {
  const { ctx, page, problems } = await openScout(DESK);
  const pin = await openCard(page, B);
  assert.equal(await page.locator('.mine-card .mine-card-light').isVisible(), false);
  const ask = page.locator('.mine-card .mine-card-ask button');
  assert.equal(await ask.textContent(), 'Which way were you facing?');
  await shot(page, 'ask-1440');
  await axeClean(page, '.mine-popup');
  await ask.click();
  const overlay = page.locator('.mine-facing');
  await overlay.waitFor({ state: 'visible' });
  await axeClean(page, '.mine-facing');
  // Drag due east (screen right, north up) from the photo's place.
  const box = (await pin.boundingBox())!;
  const from = await page.evaluate(([lat, lon]) => {
    const map = (window as unknown as ScoutWindow).scout!.map!();
    const p = map.project([lon, lat]);
    const r = map.getContainer().getBoundingClientRect();
    return { x: r.left + p.x, y: r.top + p.y };
  }, [PLACE_B.lat, PLACE_B.lon]);
  assert.ok(Math.abs(from.x - (box.x + box.width / 2)) < 30, `the drag starts on the photo’s pin: ${JSON.stringify({ from, box })}`);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(from.x + 16 * i, from.y, { steps: 2 });
  await shot(page, 'drag-1440');
  await page.mouse.up();
  await overlay.waitFor({ state: 'detached' });

  const line = page.locator('.mine-card .mine-card-light');
  await line.waitFor({ state: 'visible', timeout: 10_000 });
  // Saved with the placement, in the throwaway's private file.
  let saved: number | undefined;
  for (let i = 0; i < 20 && saved === undefined; i++) {
    saved = JSON.parse(fs.readFileSync(LOCATIONS, 'utf8'))[B]?.heading;
    if (saved === undefined) await page.waitForTimeout(150);
  }
  assert.ok(saved !== undefined && Math.abs(saved - 90) < 3, `heading ${saved}`);
  // Hand: 12:30 UTC there, the sun about 112° and 58° up; facing ~90°, the subject centred
  // (its mask is null): ~22° off, "Sun behind them". Checked with the saved heading.
  const sun = sunPosition(PLACE_B.lat, PLACE_B.lon, new Date('2026-06-01T12:30:00Z'));
  assert.equal(subjectLight(sun, saved!), 'Sun behind them');
  assert.equal(await line.textContent(), 'Sun behind them');
  assert.equal(await page.locator('.mine-card .mine-card-ask').count(), 0);
  await shot(page, 'answered-1440');

  // Asked once: a fresh page knows it.
  await page.reload({ waitUntil: 'load' });
  await page.waitForFunction(() => Boolean((window as unknown as ScoutWindow).scout?.map?.()?.isStyleLoaded()), null, { timeout: 30_000 });
  await openCard(page, B);
  await page.locator('.mine-card .mine-card-light').waitFor({ state: 'visible', timeout: 10_000 });
  assert.equal(await page.locator('.mine-card .mine-card-ask').count(), 0);
  assert.deepEqual(problems, []);
  await ctx.close();
});

test('the card on a phone', async () => {
  const { ctx, page, problems } = await openScout(PHONE);
  await openCard(page, A);
  await page.locator('.mine-card .mine-card-light').waitFor({ state: 'visible', timeout: 10_000 });
  assert.equal(await page.locator('.mine-card .mine-card-light').textContent(), 'Sun behind them');
  await shot(page, 'card-390');
  await axeClean(page, '.mine-popup');
  assert.deepEqual(problems, []);
  await ctx.close();
});
