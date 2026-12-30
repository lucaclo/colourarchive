/**
 * Round 21 links. S11: each photo's own page (`/p/<id>`), which previews as the
 * photo and opens it in the viewer, and the viewer's Copy link. S8: Directions
 * from a kept spot and from the day plan, with "Be there by". #175: Similar on
 * the published copy, in the Mac's order at the slider's default, no slider.
 *
 * Two servers on the same throwaway archive (never the real one): the Mac's dev
 * server, and dist/client of a public build of it served as Netlify serves it.
 *
 *   COLOUR_ARCHIVE_DATA=<throwaway> COLOUR_ARCHIVE_INBOX=off npx astro dev --port 4449 --strictPort
 *   CI=true PUBLIC_STATIC=true COLOUR_ARCHIVE_DATA=<throwaway> npm run build
 *   python3 -m http.server 4451 --bind 127.0.0.1 --directory dist/client
 *   E2E_ORIGIN=http://localhost:4449 E2E_STATIC=http://127.0.0.1:4451 E2E_DATA=<throwaway> \
 *     [E2E_SHOTS=<dir>] node --import tsx --test tests/round21-links.e2e.ts
 *
 * Without E2E_STATIC the published test is skipped. Strings, not functions, for
 * anything run in the page (tsx's `__name`).
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { devices, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { DATA, ORIGIN, launch, open, type Opened } from './r13';

const STATIC = process.env.E2E_STATIC ?? '';
const SHOTS = process.env.E2E_SHOTS ?? '';
/** The published origin, as astro.config.mjs gives Astro.site. */
const SITE = (process.env.SITE_URL ?? 'https://colourarchive.netlify.app').replace(/\/$/, '');

const UA = {
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
};
const DESK: BrowserContextOptions = { viewport: { width: 1440, height: 900 } };
const PHONE: BrowserContextOptions = { ...devices['iPhone 16 Pro'], viewport: { width: 402, height: 874 } };
const CLIP: BrowserContextOptions = { permissions: ['clipboard-read', 'clipboard-write'] };

let browser: Browser;
let opened: Opened[] = [];
before(async () => {
  assert.ok(!DATA.includes('Pictures/Colour Archive'), 'never the real archive');
  browser = await launch();
});
afterEach(async () => {
  const problems = opened.flatMap((o) => o.problems);
  await Promise.all(opened.map((o) => o.ctx.close()));
  opened = [];
  assert.deepEqual(problems, []);
});
after(async () => { await browser?.close(); });

async function at(origin: string, urlPath: string, context: BrowserContextOptions, size: 'desk' | 'phone' = 'desk'): Promise<Page> {
  // r13's open() reads ORIGIN; another origin is the same steps by hand.
  if (origin === ORIGIN) {
    const o = await open(browser, size, urlPath, { context });
    opened.push(o);
    o.page.setDefaultTimeout(15_000);
    return o.page;
  }
  const ctx = await browser.newContext({ ...context, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => { if (r.url().startsWith(origin) && r.status() >= 500) problems.push(`${r.status()} ${r.url()}`); });
  opened.push({ page, ctx, problems });
  page.setDefaultTimeout(15_000);
  await page.goto(origin + urlPath, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForTimeout(1200);
  return page;
}

const shot = async (page: Page, name: string) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.mouse.move(2, 2); // the ring cursor, out of the way
  await page.waitForTimeout(250);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

const press = (page: Page, selector: string, touch: boolean) => (touch ? page.locator(selector).tap() : page.locator(selector).click());

async function openPhoto(page: Page, n: number, touch: boolean): Promise<string> {
  const frame = page.locator('.frame').nth(n);
  await frame.scrollIntoViewIfNeeded();
  if (touch) await frame.tap(); else await frame.click();
  await page.locator('#lightbox').waitFor({ state: 'visible' });
  await page.waitForTimeout(500);
  return decodeURIComponent(new URL(page.url()).hash.replace('#photo=', ''));
}

/** The throwaway's hand-placed coordinates, in full and to four places. */
function coordinates(): string[] {
  if (!DATA) return [];
  const file = path.join(DATA, '.archive', 'photos.locations.json');
  if (!fs.existsSync(file)) return [];
  const places = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, { lat: number; lon: number }>;
  return Object.values(places).flatMap((p) => [p.lat, p.lon].flatMap((x) => [String(x), x.toFixed(4)]));
}

// ── S11 ──────────────────────────────────────────────────────────────────────

for (const [label, size, touch] of [['desk', DESK, false], ['phone', PHONE, true]] as const) {
  test(`S11 ${label}: Copy link copies <site>/p/<id> and says Copied`, async () => {
    const page = await at(ORIGIN, '/', { ...size, ...CLIP }, label);
    const id = await openPhoto(page, 4, touch);
    assert.ok(id, 'a photo is open');
    const btn = page.locator('#lb-link');
    if (touch) {
      assert.equal(await btn.isVisible(), false, 'on a phone it waits behind More');
      await press(page, '#lb-more', true);
    }
    await btn.waitFor({ state: 'visible' });
    assert.equal((await btn.textContent())?.trim(), 'Copy link');
    await shot(page, `viewer-copy-link-${label}`);
    await press(page, '#lb-link', touch);
    await page.locator('#lb-link.is-done').waitFor();
    assert.equal(await page.evaluate('navigator.clipboard.readText()'), `${SITE}/p/${id}`);
    assert.equal((await btn.locator('.done-b').textContent())?.trim(), 'Copied', 'the button says Copied');
    await page.waitForFunction(`document.getElementById('ca-announce')?.textContent === 'Copied'`);
    await page.waitForTimeout(350); // the tick draws
    await shot(page, `viewer-copied-${label}`);
    // Then it goes back to its word.
    await page.waitForFunction(`!document.querySelector('#lb-link.is-done')`, null, { timeout: 4000 });
    await page.waitForFunction(`document.getElementById('lb-link').textContent.trim() === 'Copy link'`, null, { timeout: 2000 });
  });
}

test('S11 a photo’s own page: its own preview, its name, no place, and it opens the photo', async () => {
  const page = await at(ORIGIN, '/', DESK);
  const located = new Set(DATA ? Object.keys(JSON.parse(fs.readFileSync(path.join(DATA, '.archive', 'photos.locations.json'), 'utf8'))) : []);
  // Photos with a hand-placed place first: the ones a leak would show on.
  const frames = await page.evaluate(`[...document.querySelectorAll('.frame')].map((f) => ({ id: f.dataset.id, name: f.getAttribute('aria-label') }))`) as { id: string; name: string }[];
  const picks = [...frames.filter((f) => located.has(f.id)), ...frames.filter((f) => !located.has(f.id))].slice(0, 3);
  assert.equal(picks.length, 3);
  const coords = coordinates();
  for (const { id, name } of picks) {
    const res = await page.request.get(`${ORIGIN}/p/${id}`);
    assert.equal(res.status(), 200, `/p/${id}`);
    const html = await res.text();
    const meta = (prop: string) => html.match(new RegExp(`<meta (?:property|name)="${prop}" content="([^"]*)"`))?.[1];
    assert.equal(meta('og:image'), `${SITE}/p/${id}/preview.jpg`, 'its own preview');
    assert.equal(meta('og:url'), `${SITE}/p/${id}`);
    assert.equal(meta('og:title'), name.replace(/&/g, '&amp;'), 'named as the Archive names it');
    assert.equal(html.match(/<title>([^<]*)<\/title>/)?.[1], name.replace(/&/g, '&amp;'));
    for (const c of coords) assert.ok(!html.includes(c), `no coordinate (${c}) in /p/${id}`);
    const img = await page.request.get(`${ORIGIN}/p/${id}/preview.jpg`);
    assert.equal(img.headers()['content-type'], 'image/jpeg');
    const size = await sharp(await img.body()).metadata();
    assert.deepEqual([size.width, size.height], [1200, 630], 'a link card’s size');
  }
  // A person is sent on to the photo in the viewer.
  const { id } = picks[0];
  await page.goto(`${ORIGIN}/p/${id}`, { waitUntil: 'load' });
  await page.waitForURL(`${ORIGIN}/#photo=${id}`);
  await page.locator('#lightbox').waitFor({ state: 'visible' });
  assert.equal(await page.locator('#lb-img').getAttribute('data-id'), id, 'that photo, open');
  assert.equal((await page.request.get(`${ORIGIN}/p/0000000000000000`)).status(), 404, 'no page for a photo it doesn’t have');
});

// ── S8 ───────────────────────────────────────────────────────────────────────

const LDN = 'Europe/London';
const SPOTS = [
  { name: 'Tower Bridge', lat: 51.505456, lon: -0.075356, timeZone: LDN, savedAt: 3 },
  { name: 'Primrose Hill', lat: 51.539674, lon: -0.160723, timeZone: LDN, savedAt: 2 },
];
const SCOUT = '/scout?at=51.5079,-0.0877&tz=Europe/London&n=London&d=2026-08-07&t=700&r=4';
const apple = (s: { lat: number; lon: number }) => `https://maps.apple.com/?daddr=${s.lat.toFixed(6)},${s.lon.toFixed(6)}`;
const google = (s: { lat: number; lon: number }) => `https://www.google.com/maps/dir/?api=1&destination=${s.lat.toFixed(6)},${s.lon.toFixed(6)}`;

async function scout(context: BrowserContextOptions, size: 'desk' | 'phone'): Promise<Page> {
  const o = await open(browser, size, SCOUT, { wait: 500, context });
  opened.push(o);
  o.page.setDefaultTimeout(15_000);
  await o.ctx.addInitScript(`try { localStorage.setItem('scout-spots.v1', ${JSON.stringify(JSON.stringify(SPOTS))}) } catch {}`);
  await o.page.reload({ waitUntil: 'load' });
  await o.page.locator('#search-button').waitFor({ state: 'visible' });
  await o.page.waitForTimeout(2500);
  await o.page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  return o.page;
}

async function keptList(page: Page, touch: boolean) {
  await press(page, '#search-button', touch);
  await page.locator('#place').fill('');
  await page.locator('#kept-list li').nth(SPOTS.length - 1).waitFor();
  await page.waitForTimeout(400);
}

const keptLinks = (page: Page) => page.evaluate(`[...document.querySelectorAll('#kept-list li')].map((li) => {
  const a = li.querySelector('.dir-spot');
  return { name: li.querySelector('.nm').textContent, href: a && a.getAttribute('href'), text: a && a.textContent, target: a && a.target };
})`) as Promise<{ name: string; href: string | null; text: string | null; target: string | null }[]>;

async function dayPlan(page: Page, touch: boolean) {
  await press(page, '#sec-plan', touch);
  await page.evaluate(`document.getElementById('fold-plan').open = true`);
  await page.locator('#plan-pick label').first().waitFor();
}

for (const [label, context, size, touch, maps] of [
  ['a Mac', { ...DESK, userAgent: UA.mac }, 'desk', false, apple],
  ['an iPhone', PHONE, 'phone', true, apple],
  ['Windows', { ...DESK, userAgent: UA.windows }, 'desk', false, google],
] as const) {
  test(`S8 on ${label}: Directions on each kept spot, and on the day plan with "Be there by"`, async () => {
    const page = await scout(context, size);
    const shots = label !== 'Windows';
    const tag = size === 'phone' ? '402' : '1440';
    await keptList(page, touch);
    const rows = await keptLinks(page);
    assert.equal(rows.length, SPOTS.length);
    for (const spot of SPOTS) {
      const row = rows.find((r) => r.name === spot.name);
      assert.ok(row, spot.name);
      assert.equal(row.text, 'Directions');
      assert.equal(row.href, maps(spot), `${spot.name} on ${label}`);
      assert.equal(row.target, '_blank');
    }
    if (shots) await shot(page, `scout-kept-directions-${tag}`);

    if (label === 'a Mac') {
      // Opening it leaves the list and the pin where they were.
      const host = new URL(maps(SPOTS[0])).host;
      await page.context().route(`https://${host}/**`, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<title>maps</title>' }));
      const before = await page.locator('#sheet-name').textContent();
      const [popup] = await Promise.all([
        page.waitForEvent('popup'),
        page.locator('#kept-list li', { hasText: SPOTS[0].name }).locator('.dir-spot').click(),
      ]);
      assert.equal(popup.url(), maps(SPOTS[0]));
      await popup.close();
      assert.equal(await page.locator('#kept').isVisible(), true, 'the list stays open');
      assert.equal(await page.locator('#sheet-name').textContent(), before, 'the pin stays put');
      assert.ok(page.url().includes('51.5079'), 'still at the pin');
    }
    await press(page, '#search-button', touch);
    await page.locator('#kept').waitFor({ state: 'hidden' });

    // The day plan: nothing until it has a first stop, then Directions to it and its time.
    await dayPlan(page, touch);
    assert.equal(await page.locator('#plan-directions').isVisible(), false);
    assert.equal(await page.locator('#plan-by').isVisible(), false);
    for (const box of await page.locator('#plan-pick label').all()) { if (touch) await box.tap(); else await box.click(); }
    await page.locator('#plan-stops li').first().waitFor();
    const first = await page.evaluate(`(() => {
      const li = document.querySelector('#plan-stops li');
      return { when: li.querySelector('.plan-when').textContent, where: li.querySelector('.plan-where').firstChild.textContent };
    })()`) as { when: string; where: string };
    const stop = SPOTS.find((s) => s.name === first.where);
    assert.ok(stop, `the first stop is a kept spot: ${first.where}`);
    const go = page.locator('#plan-directions');
    await go.waitFor({ state: 'visible' });
    assert.equal((await go.textContent())?.trim(), 'Directions');
    assert.equal(await go.getAttribute('href'), maps(stop), 'to the first stop');
    const by = page.locator('#plan-by');
    assert.match(first.when, /^\d\d:\d\d–\d\d:\d\d$/);
    assert.equal(await by.textContent(), `Be there by ${first.when.split('–')[0]}`, 'its arrival, as its row gives it');
    // Under Directions.
    const [g, b] = await Promise.all([go.boundingBox(), by.boundingBox()]);
    assert.ok(g && b && b.y >= g.y + g.height - 1, 'the line sits under Directions');
    if (shots) {
      await go.scrollIntoViewIfNeeded();
      await shot(page, `scout-plan-directions-${tag}`);
    }
  });
}

// ── #175 on the published copy ───────────────────────────────────────────────

/** A new load of `url`, even when only its hash differs from the page's. */
async function fresh(page: Page, url: string) {
  await page.goto('about:blank');
  await page.goto(url, { waitUntil: 'load' });
}

/** What the Mac's own "More like this" shows first for `id`, at the slider's default. */
async function macSimilar(page: Page, id: string): Promise<string[]> {
  await fresh(page, `${ORIGIN}/#photo=${id}`);
  await page.locator('#lightbox').waitFor({ state: 'visible' });
  await page.waitForTimeout(400);
  assert.equal(await page.locator('#arc-similar-w').inputValue(), '60', 'the slider at its default');
  await page.locator('#lb-similar').click();
  await page.locator('#arc-similar-grid figure').nth(11).waitFor();
  const ids = await page.locator('#arc-similar-grid figure').evaluateAll((figs) => figs.map((f) => (f as HTMLElement).dataset.id || ''));
  await page.locator('#arc-similar-close').click();
  await page.locator('#arc-similar').waitFor({ state: 'hidden' });
  return ids.slice(0, 12);
}

/** The same, ranked by /api/similar and blended the way the page blends at 60. */
async function apiSimilar(page: Page, id: string): Promise<string[]> {
  const d = await (await page.request.get(`${ORIGIN}/api/similar?ref=${id}`)).json() as { matches: { id: string; comp: number; col: number }[] };
  const v = 0.6;
  return d.matches.map((m) => ({ ...m, score: v * m.comp + (1 - v) * m.col })).sort((a, b) => a.score - b.score).slice(0, 12).map((m) => m.id);
}

for (const [label, size, touch] of [['desk', DESK, false], ['phone', PHONE, true]] as const) {
  test(`#175 ${label}: the published viewer shows Similar in the Mac’s order at the default, with no slider`, { skip: !STATIC && 'no E2E_STATIC' }, async () => {
    const mac = await at(ORIGIN, '/', DESK);
    const pub = await at(STATIC, '/', { ...size, ...CLIP });
    const requests: string[] = [];
    pub.on('request', (r) => { if (r.url().startsWith(STATIC)) requests.push(new URL(r.url()).pathname); });
    const ids = await pub.evaluate(`[...document.querySelectorAll('.frame')].map((f) => f.dataset.id)`) as string[];
    for (const n of [3, 40, 90]) {
      const id = ids[n];
      const want = await macSimilar(mac, id);
      assert.equal(want.length, 12);
      assert.deepEqual(await apiSimilar(mac, id), want, `the Mac's grid is /api/similar at 60 for ${id}`);
      await fresh(pub, `${STATIC}/#photo=${id}`);
      await pub.locator('#lightbox').waitFor({ state: 'visible' });
      await pub.waitForTimeout(400);
      await press(pub, '#lb-similar', touch);
      await pub.locator('#arc-similar').waitFor({ state: 'visible' });
      await pub.locator('#arc-similar-grid figure').nth(11).waitFor();
      const got = await pub.locator('#arc-similar-grid figure').evaluateAll((figs) => figs.map((f) => (f as HTMLElement).dataset.id || ''));
      assert.deepEqual(got, want, `the same twelve in the same order for ${id}`);
      assert.equal(await pub.locator('#arc-similar-w').count(), 0, 'no slider');
      assert.equal(await pub.locator('.arc-similar-controls').count(), 0, 'no slider row');
      if (n === 40) {
        await pub.waitForFunction(`[...document.querySelectorAll('#arc-similar-grid img')].filter((i) => i.parentElement.getBoundingClientRect().top < innerHeight).every((i) => i.complete && i.naturalWidth > 0)`, null, { timeout: 15_000 });
        await pub.waitForTimeout(450);
        await shot(pub, `published-similar-${size === PHONE ? '402' : '1440'}`);
      }
      await press(pub, '#arc-similar-close', touch);
      await pub.locator('#arc-similar').waitFor({ state: 'hidden' });
    }
    assert.deepEqual(requests.filter((p) => p.startsWith('/api/')), [], 'the published page never asks /api');

    // Copy link there too: the same address.
    await fresh(pub, `${STATIC}/`);
    await pub.waitForTimeout(800);
    const id = await openPhoto(pub, 6, touch);
    if (touch) await press(pub, '#lb-more', true);
    await press(pub, '#lb-link', touch);
    await pub.locator('#lb-link.is-done').waitFor();
    assert.equal(await pub.evaluate('navigator.clipboard.readText()'), `${SITE}/p/${id}`);
    // And its page is there, with its own preview.
    const html = await (await pub.request.get(`${STATIC}/p/${id}`)).text();
    assert.ok(html.includes(`<meta property="og:image" content="${SITE}/p/${id}/preview.jpg">`), 'the published page’s preview');
  });
}
