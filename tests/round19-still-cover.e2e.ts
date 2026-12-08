/**
 * #209: a still photo as the cover puts its title behind its subject. The Mac lifts
 * the subject once (POST /api/cover/mask) and the cover lays the photo again over
 * the title, cut to the subject (lib/ui/cover-still.ts). A photo with no subject
 * keeps the title in front. Needs the throwaway server and the Command Line Tools;
 * see tests/r13.ts. The three pictures come from the throwaway's own Inspiration.
 *
 *   E2E_ORIGIN=http://localhost:4441 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-still-cover.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';

const PICS = {
  person: { id: '818a53de97c1232b', file: 'Greg-Girard-001-Tokyo-1976.818a53de97c1232b.jpg' }, // a figure, 3.5%
  building: { id: '4dcc897807f397b8', file: 'DSC00424-2.4dcc897807f397b8.jpg' }, // a roof, 31%
  none: { id: 'b4490759aa4afe19', file: 'DSC06160.b4490759aa4afe19.jpg' }, // nothing lifted
};
const IDS = Object.values(PICS).map((p) => p.id);
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const LAYER = '.cover > .cover-depth.cover-still';

let browser: Browser;
let api: APIRequestContext;
let homeBefore: string | null = null;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const IMG = () => path.join(DATA, '.archive/public/img');
// The pictures are on the throwaway's Inspiration board too, under the same ids, so
// removing them from the archive takes the board's AVIFs with them: kept and put back.
const KEPT = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-still-cover-'));
const boardFiles = () => fs.readdirSync(IMG()).filter((n) => IDS.some((id) => n.startsWith(`${id}-`)) && n.endsWith('.avif'));
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)) });

/** Take the test's photos out (their masks with them), then their originals from the trash. */
async function cleanUp() {
  const store: { id: string }[] = JSON.parse(fs.readFileSync(STORE(), 'utf8'));
  for (const p of store.filter((s) => IDS.includes(s.id))) {
    assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
    assert.equal(fs.existsSync(path.join(DATA, '.archive/public/img', `${p.id}-cover-mask.png`)), false, 'its mask went with it');
  }
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => IDS.some((id) => n.includes(id))) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

const setHome = async (id: string | null) => assert.equal((await post('/api/cover', { id })).status(), 200);

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    homeBefore = JSON.parse(fs.readFileSync(path.join(DATA, '.archive/cover.json'), 'utf8')).id ?? null;
  } catch {}
  for (const n of boardFiles()) fs.copyFileSync(path.join(IMG(), n), path.join(KEPT, n));
  await cleanUp();
  for (const { id, file } of Object.values(PICS)) {
    const r = await api.post('/api/upload', {
      headers: { origin: ORIGIN },
      multipart: { photos: { name: file, mimeType: 'image/jpeg', buffer: fs.readFileSync(path.join(DATA, 'Inspiration', file)) } },
      timeout: 300_000,
    });
    const body = await r.json();
    assert.equal(body.results?.[0]?.id, id, `uploaded ${file}: ${JSON.stringify(body).slice(0, 200)}`);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  await setHome(homeBefore).catch(() => {});
  await cleanUp();
  for (const n of fs.readdirSync(KEPT)) fs.copyFileSync(path.join(KEPT, n), path.join(IMG(), n));
  fs.rmSync(KEPT, { recursive: true, force: true });
  await api?.dispose();
  await browser?.close();
});

/** Every /api/cover/mask request the page has made (its fetches, from the start). */
const maskRequests = (page: Page): Promise<string[]> =>
  page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => n.endsWith('/api/cover/mask')));

async function layerOn(page: Page, id: string) {
  await page.waitForSelector(`.cover.has-depth > .cover-depth.cover-still.on`, { timeout: 30_000 });
  await page.waitForTimeout(700); // its fade
  return page.locator(LAYER).evaluate((el, want) => {
    const cs = getComputedStyle(el);
    const mask = cs.getPropertyValue('mask-image') || cs.getPropertyValue('-webkit-mask-image');
    const img = el.querySelector('img');
    const under = document.querySelector<HTMLImageElement>('#cover-photo .photo');
    return {
      opacity: cs.opacity,
      hidden: el.getAttribute('aria-hidden'),
      pointer: cs.pointerEvents,
      mask: mask.includes(`/img/${want}-cover-mask.png`),
      sameSrc: Boolean(img?.currentSrc) && img?.currentSrc === under?.currentSrc,
      scrim: getComputedStyle(el, '::after').backgroundImage === getComputedStyle(document.getElementById('cover-photo')!, '::after').backgroundImage,
      layerZ: cs.zIndex,
      kickerZ: getComputedStyle(document.querySelector('.cover-kicker')!).zIndex,
      count: document.querySelectorAll('.cover-still').length,
    };
  }, id);
}

const noLayer = (page: Page) =>
  page.evaluate(() => ({ layer: document.querySelectorAll('.cover-still').length, depth: document.querySelector('.cover')?.classList.contains('has-depth') }));

const pickHome = async (page: Page, id: string) => {
  await page.click('#brand');
  await page.getByRole('menuitem', { name: 'Cover', exact: true }).click();
  await page.locator(`#album-picker .pk-item[data-id="${id}"]`).click();
};

test('a still with a person as the home cover: its subject goes over the title', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/'));
  const got = await layerOn(o.page, PICS.person.id);
  assert.equal((await maskRequests(o.page)).length, 1, 'asked once, the first time it shows');
  assert.deepEqual(got, {
    opacity: '1', hidden: 'true', pointer: 'none', mask: true, sameSrc: true, scrim: true, layerZ: '2', kickerZ: '3', count: 1,
  });
  assert.equal(await o.page.locator(`.frame[data-id="${PICS.person.id}"]`).getAttribute('data-cover-mask'), `/img/${PICS.person.id}-cover-mask.png`);
  await o.page.screenshot({ path: path.join(SHOTS, 'still-cover-person-1440.png') });
  assert.deepEqual(o.problems, []);

  // Checked once: the page has it and asks no more.
  const again = track(await open(browser, 'desk', '/', { wait: 0 }));
  await layerOn(again.page, PICS.person.id);
  assert.deepEqual(await maskRequests(again.page), [], 'no request for a cover already checked');

  const phone = track(await open(browser, 'phone', '/', { context: { viewport: { width: 390, height: 844 } } }));
  await layerOn(phone.page, PICS.person.id);
  await phone.page.screenshot({ path: path.join(SHOTS, 'still-cover-person-390.png') });
  assert.deepEqual([...again.problems, ...phone.problems], []);
});

test('a photo with no subject keeps its title in front', async () => {
  await setHome(PICS.none.id);
  const o = track(await open(browser, 'desk', '/'));
  await o.page.waitForSelector('#cover-photo .photo.on', { timeout: 30_000 });
  await o.page.waitForFunction((id) => document.querySelector<HTMLElement>(`.frame[data-id="${id}"]`)?.dataset.coverMask === '', PICS.none.id, { timeout: 30_000 });
  await o.page.waitForTimeout(1_000);
  assert.deepEqual(await noLayer(o.page), { layer: 0, depth: false });
  await o.page.screenshot({ path: path.join(SHOTS, 'still-cover-none-1440.png') });

  const again = track(await open(browser, 'phone', '/', { wait: 0, context: { viewport: { width: 390, height: 844 } } }));
  await again.page.waitForSelector('#cover-photo .photo.on', { timeout: 30_000 });
  await again.page.waitForTimeout(1_000);
  assert.equal(await again.page.locator(`.frame[data-id="${PICS.none.id}"]`).getAttribute('data-cover-mask'), '', 'checked: nothing worth cutting');
  assert.deepEqual(await maskRequests(again.page), [], 'not asked again');
  assert.deepEqual(await noLayer(again.page), { layer: 0, depth: false });
  await again.page.screenshot({ path: path.join(SHOTS, 'still-cover-none-390.png') });
  assert.deepEqual([...o.problems, ...again.problems], []);
});

test('switching the cover takes the old subject down', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/'));
  await layerOn(o.page, PICS.person.id);

  await pickHome(o.page, PICS.none.id);
  await o.page.waitForFunction(() => !document.querySelector('.cover-still'), null, { timeout: 10_000 });
  assert.deepEqual(await noLayer(o.page), { layer: 0, depth: false });

  await pickHome(o.page, PICS.building.id);
  const got = await layerOn(o.page, PICS.building.id);
  assert.equal(got.mask, true, 'the new photo’s own mask');
  assert.equal(got.count, 1, 'one layer');

  // A moving photo's own cover takes over: the still's layer goes.
  const moving = await o.page.locator('.archive .frame[data-loops]').first().getAttribute('data-id');
  if (moving) {
    await pickHome(o.page, moving);
    await o.page.waitForFunction(() => !document.querySelector('.cover-still'), null, { timeout: 10_000 });
  }
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion keeps the subject in front: nothing moves', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  const got = await layerOn(o.page, PICS.person.id);
  assert.equal(got.opacity, '1');
  assert.deepEqual(o.problems, []);
});
