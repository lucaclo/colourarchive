/**
 * #216: a still cover breathes. Its photo pushes in by 4% toward its subject over 20 s
 * and back, and the subject layer over the title (#209) moves with it exactly: one
 * animation on both, about one origin (lib/ui/cover-still.ts, `.cover.breathe`).
 * Off under Reduce Motion, off for a moving cover. Needs the throwaway server and the
 * Command Line Tools (the mask); see tests/r13.ts and tests/round19-still-cover.e2e.ts.
 *
 *   E2E_ORIGIN=http://localhost:4445 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-breathe.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import { alphaCentroid, coverPoint } from '../src/lib/ui/cover-still';

const PICS = {
  person: { id: '818a53de97c1232b', file: 'Greg-Girard-001-Tokyo-1976.818a53de97c1232b.jpg' }, // a figure
  none: { id: 'b4490759aa4afe19', file: 'DSC06160.b4490759aa4afe19.jpg' }, // nothing lifted
};
const IDS = Object.values(PICS).map((p) => p.id);
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const LAYER = '.cover > .cover-depth.cover-still';
const PHOTO = '#cover-photo .photo';
const PHONE = { viewport: { width: 390, height: 844 } };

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
const KEPT = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-breathe-'));
const boardFiles = () => fs.readdirSync(IMG()).filter((n) => IDS.some((id) => n.startsWith(`${id}-`)) && n.endsWith('.avif'));
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)) });

/** Take the test's photos out (their masks with them), then their originals from the trash. */
async function cleanUp() {
  const store: { id: string }[] = JSON.parse(fs.readFileSync(STORE(), 'utf8'));
  for (const p of store.filter((s) => IDS.includes(s.id))) {
    assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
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
  // Masks made up front, as the cover would the first time.
  for (const id of IDS) assert.equal((await post('/api/cover/mask', { id })).status(), 200, `mask for ${id}`);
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

/** The cover's breath, as the page has it: its animations, and the photo's and the layer's transforms. */
const breath = (page: Page) =>
  page.evaluate(([photoSel, layerSel]) => {
    const photo = document.querySelector(photoSel)!;
    const layer = document.querySelector(layerSel);
    const anims = document.getAnimations().filter((a) => a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe')) as CSSAnimation[];
    const p = getComputedStyle(photo);
    const l = layer && getComputedStyle(layer);
    return {
      count: anims.length,
      states: [...new Set(anims.map((a) => a.playState))],
      times: [...new Set(anims.map((a) => Math.round(Number(a.currentTime))))],
      on: document.querySelector('.cover')!.classList.contains('breathe'),
      at: document.querySelector<HTMLElement>('.cover')!.style.getPropertyValue('--breathe-at'),
      photo: p.transform,
      photoOrigin: p.transformOrigin,
      willChange: p.willChange,
      layer: l?.transform ?? null,
      layerOrigin: l?.transformOrigin ?? null,
      scrim: layer ? getComputedStyle(layer, '::after').transform : null,
      box: getComputedStyle(document.getElementById('cover-photo')!).transform,
      size: { w: document.getElementById('cover-photo')!.clientWidth, h: document.getElementById('cover-photo')!.clientHeight },
    };
  }, [PHOTO, LAYER]);

const scaleOf = (matrix: string | null) => (matrix && matrix !== 'none' ? Number(matrix.slice(7).split(',')[0]) : 1);
const originOf = (o: string) => o.split(' ').map((v) => Number.parseFloat(v));

/** Every breath animation sought to `ms` and held there. */
const seek = (page: Page, ms: number) =>
  page.evaluate((t) => {
    for (const a of document.getAnimations()) {
      if (a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe')) {
        a.pause();
        a.currentTime = t;
      }
    }
  }, ms);

/** Where the mask says the figure is, in the cover box's pixels (the full-size mask, read here, not by the page). */
async function figureAt(id: string, w: number, h: number) {
  const { data, info } = await sharp(path.join(IMG(), `${id}-cover-mask.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const c = alphaCentroid(data, info.width, info.height);
  assert.ok(c, 'the mask has a subject');
  const p = coverPoint(c, info.width, info.height, w, h);
  return { x: p.x * w, y: p.y * h };
}

async function personCover(page: Page) {
  await page.waitForSelector(`.cover.has-depth.breathe > .cover-depth.cover-still.on`, { timeout: 30_000 });
  await page.waitForFunction(() => {
    const at = document.querySelector<HTMLElement>('.cover')?.style.getPropertyValue('--breathe-at');
    return at && at !== '50.00% 50.00%';
  }, null, { timeout: 10_000 });
  await page.waitForTimeout(700); // the layer's fade
}

/**
 * Pixels that differ between the cover with its subject layer and without it (title
 * hidden): where the layer sits exactly on the photo, it adds nothing.
 */
async function doubled(page: Page) {
  const clip = await page.locator('#cover-photo').boundingBox();
  assert.ok(clip);
  await page.addStyleTag({ content: '.cover h1 { visibility: hidden !important; }' });
  const shoot = async (layer: boolean) => {
    await page.locator(LAYER).evaluate((el, show) => { (el as HTMLElement).style.visibility = show ? '' : 'hidden'; }, layer);
    await page.waitForTimeout(150);
    const png = await page.screenshot({ clip });
    return sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const on = await shoot(true);
  const off = await shoot(false);
  await page.locator(LAYER).evaluate((el) => { (el as HTMLElement).style.visibility = ''; });
  let bad = 0;
  for (let i = 0; i < on.data.length; i += 3) {
    const d = Math.max(Math.abs(on.data[i] - off.data[i]), Math.abs(on.data[i + 1] - off.data[i + 1]), Math.abs(on.data[i + 2] - off.data[i + 2]));
    if (d > 12) bad++;
  }
  return bad / (on.data.length / 3);
}

test('a still cover with a person breathes toward the figure, the subject layer on it', async (t) => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/'));
  await personCover(o.page);
  await o.page.waitForTimeout(2_000); // a couple of seconds in: --ease-io starts slowly, so just past 1

  const b = await breath(o.page);
  assert.equal(b.on, true);
  assert.equal(b.count, 4, 'both images in the box, the layer and its scrim');
  assert.deepEqual(b.states, ['running']);
  assert.equal(b.times.length, 1, `one point in the breath for all: ${b.times}`);
  assert.ok(scaleOf(b.photo) > 1.0005 && scaleOf(b.photo) <= 1.04, `photo scaled: ${b.photo}`);
  assert.equal(b.layer, b.photo, 'the layer moves with the photo');
  assert.equal(b.layerOrigin, b.photoOrigin, 'about the same point');
  assert.equal(b.box, 'none', 'the box (and its scrim) stays put');
  assert.ok(Math.abs(scaleOf(b.scrim) * scaleOf(b.layer) - 1) < 1e-3, `the layer's scrim scaled back: ${b.scrim}`);
  assert.equal(b.willChange, 'transform');

  // The origin is the figure, not the middle.
  const [ox, oy] = originOf(b.photoOrigin);
  const fig = await figureAt(PICS.person.id, b.size.w, b.size.h);
  assert.ok(Math.abs(ox - fig.x) < 0.05 * b.size.w && Math.abs(oy - fig.y) < 0.05 * b.size.h, `origin ${ox},${oy} near the figure ${fig.x},${fig.y}`);
  assert.ok(Math.hypot(ox - b.size.w / 2, oy - b.size.h / 2) > 0.1 * b.size.w, 'not the centre');
  t.diagnostic(`2 s in: ${b.photo}; origin ${b.photoOrigin}; the mask's figure ${fig.x.toFixed(1)}px ${fig.y.toFixed(1)}px`);

  // Sped up, it stays in step.
  await o.page.evaluate(() => {
    for (const a of document.getAnimations()) if (a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe')) a.playbackRate = 20;
  });
  await o.page.waitForTimeout(600);
  const fast = await breath(o.page);
  assert.equal(fast.layer, fast.photo);

  // At the peak of the push-in: the layer still lies exactly on the photo.
  await seek(o.page, 19_999);
  const peak = await breath(o.page);
  assert.ok(Math.abs(scaleOf(peak.photo) - 1.04) < 1e-3, `peak ${peak.photo}`);
  assert.equal(peak.layer, peak.photo);
  await o.page.screenshot({ path: path.join(SHOTS, 'breathe-peak-1440.png') });
  const aligned = await doubled(o.page);
  assert.ok(aligned < 0.002, `layer on the photo: ${(aligned * 100).toFixed(3)}% of pixels differ`);
  // And the check would see a slip: the layer about another point.
  await o.page.locator(LAYER).evaluate((el) => { (el as HTMLElement).style.transformOrigin = '30% 30%'; });
  const slipped = await doubled(o.page);
  assert.ok(slipped > aligned * 5 && slipped > 0.002, `a slipped layer shows: ${(slipped * 100).toFixed(3)}%`);
  t.diagnostic(`pixels differing with the layer on vs off at the peak: ${(aligned * 100).toFixed(3)}%; slipped: ${(slipped * 100).toFixed(3)}%`);
  // At rest, for comparison with the peak.
  await o.page.locator(LAYER).evaluate((el) => { (el as HTMLElement).style.transformOrigin = ''; });
  await o.page.addStyleTag({ content: '.cover h1 { visibility: visible !important; }' });
  await seek(o.page, 0);
  await o.page.screenshot({ path: path.join(SHOTS, 'breathe-rest-1440.png') });
  assert.deepEqual(o.problems, []);
});

test('on a phone, at the peak, the subject layer is on the photo', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'phone', '/', { context: PHONE }));
  await personCover(o.page);
  await seek(o.page, 19_999);
  const peak = await breath(o.page);
  assert.ok(Math.abs(scaleOf(peak.photo) - 1.04) < 1e-3, `peak ${peak.photo}`);
  assert.equal(peak.layer, peak.photo);
  const [ox, oy] = originOf(peak.photoOrigin);
  const fig = await figureAt(PICS.person.id, peak.size.w, peak.size.h);
  assert.ok(Math.abs(ox - fig.x) < 0.05 * peak.size.w && Math.abs(oy - fig.y) < 0.05 * peak.size.h, `origin ${ox},${oy} near the figure ${fig.x},${fig.y}`);
  await o.page.screenshot({ path: path.join(SHOTS, 'breathe-peak-390.png') });
  const aligned = await doubled(o.page);
  assert.ok(aligned < 0.002, `layer on the photo: ${(aligned * 100).toFixed(3)}% of pixels differ`);
  assert.deepEqual(o.problems, []);
});

test('held while the cover is off screen', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/'));
  await personCover(o.page);
  await o.page.evaluate(() => window.scrollTo(0, document.querySelector('.cover')!.getBoundingClientRect().bottom + scrollY + 400));
  await o.page.waitForFunction(() => document.querySelector('.cover')?.classList.contains('breathe-paused'), null, { timeout: 5_000 });
  assert.deepEqual((await breath(o.page)).states, ['paused']);
  await o.page.evaluate(() => window.scrollTo(0, 0));
  await o.page.waitForFunction(() => !document.querySelector('.cover')?.classList.contains('breathe-paused'), null, { timeout: 5_000 });
  const b = await breath(o.page);
  assert.deepEqual(b.states, ['running']);
  assert.equal(b.times.length, 1, 'still in step');
  assert.deepEqual(o.problems, []);
});

test('a still with no subject breathes about its centre', async () => {
  await setHome(PICS.none.id);
  const o = track(await open(browser, 'desk', '/'));
  await o.page.waitForSelector('.cover.breathe #cover-photo .photo.on', { timeout: 30_000 });
  await o.page.waitForTimeout(1_500);
  const b = await breath(o.page);
  assert.equal(b.count, 2, 'the box’s two images, no layer');
  assert.equal(b.at, '50.00% 50.00%');
  const [ox, oy] = originOf(b.photoOrigin);
  assert.ok(Math.abs(ox - b.size.w / 2) < 1 && Math.abs(oy - b.size.h / 2) < 1);
  assert.ok(scaleOf(b.photo) > 1.0002);
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: nothing breathes, and turning it on stops it', async () => {
  await setHome(PICS.person.id);
  const reduced = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await reduced.page.waitForSelector(`.cover.has-depth > .cover-depth.cover-still.on`, { timeout: 30_000 });
  await reduced.page.waitForTimeout(1_500);
  let b = await breath(reduced.page);
  assert.equal(b.count, 0);
  assert.equal(b.photo, 'none');
  assert.equal(b.layer, 'none');

  const live = track(await open(browser, 'desk', '/'));
  await personCover(live.page);
  assert.equal((await breath(live.page)).count, 4);
  await live.page.emulateMedia({ reducedMotion: 'reduce' });
  await live.page.waitForTimeout(300);
  b = await breath(live.page);
  assert.equal(b.count, 0, 'stopped live');
  assert.equal(b.photo, 'none');
  assert.equal(b.layer, 'none');
  assert.deepEqual([...reduced.problems, ...live.problems], []);
});

test('a moving cover never breathes', async () => {
  await setHome(PICS.person.id);
  const o = track(await open(browser, 'desk', '/'));
  await personCover(o.page);
  const moving = await o.page.locator('.archive .frame[data-loops]').first().getAttribute('data-id');
  assert.ok(moving, 'the throwaway has a moving photo');
  await o.page.click('#brand');
  await o.page.getByRole('menuitem', { name: 'Cover', exact: true }).click();
  await o.page.locator(`#album-picker .pk-item[data-id="${moving}"]`).click();
  await o.page.waitForFunction(() => !document.querySelector('.cover-still'), null, { timeout: 10_000 });
  await o.page.waitForTimeout(1_500);
  const b = await breath(o.page);
  assert.equal(b.on, false);
  assert.equal(b.count, 0);
  assert.equal(b.at, '');
  assert.equal(b.photo, 'none');
  assert.deepEqual(o.problems, []);
});
