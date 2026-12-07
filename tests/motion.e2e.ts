/**
 * Moving photos, end to end: a clip opens the maker on Add & remove, a brushed
 * stroke and Add make the photo, and its loop plays in the Archive and the
 * viewer (still under Reduce Motion). Needs the throwaway server and ffmpeg;
 * see tests/r13.ts.
 *
 *   E2E_ORIGIN=https://localhost:4410 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/motion.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';

const NAME = 'motion-e2e';
const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const CLIP = path.join(CLIPS, `${NAME}.mp4`);
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';

let browser: Browser;
let made = ''; // the id of the photo the first test makes
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const ours = (): { id: string; filename: string }[] =>
  JSON.parse(fs.readFileSync(STORE(), 'utf8')).filter((p: { filename: string }) => p.filename.startsWith(`${NAME}.`));

/** Take the test's photo out again, then its original from the trash, so a rerun starts clean. */
async function cleanUp() {
  const api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    for (const p of ours()) {
      const r = await api.post('/api/remove', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ id: p.id })) });
      assert.equal(r.status(), 200, `removed ${p.id}`);
    }
    const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(`${NAME}.`)) : [];
    if (names.length) {
      await api.post('/api/removed/empty', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ names })) });
    }
  } finally {
    await api.dispose();
  }
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  if (!fs.existsSync(CLIP)) {
    fs.mkdirSync(CLIPS, { recursive: true });
    // Five seconds that move everywhere, so any brushed part shows it.
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=5',
      '-vf', 'scroll=horizontal=0.004', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', CLIP,
    ]);
  }
  await cleanUp();
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  await cleanUp();
  await browser?.close();
});

/** Zigzag over the right half of the stage. */
async function brushRightHalf(page: Page) {
  const box = await page.locator(`${DIALOG} canvas`).boundingBox();
  assert.ok(box, 'the stage has a canvas');
  const at = (fx: number, fy: number): [number, number] => [box.x + box.width * fx, box.y + box.height * fy];
  await page.mouse.move(...at(0.55, 0.1));
  await page.mouse.down();
  for (const fy of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    await page.mouse.move(...at(0.55, fy), { steps: 5 });
    await page.mouse.move(...at(0.95, fy), { steps: 10 });
  }
  await page.mouse.up();
}

/** A video's time now and a little later, and whether it is playing. */
async function advances(page: Page, selector: string): Promise<{ playing: boolean; moved: boolean }> {
  const video = page.locator(selector);
  const t1 = await video.evaluate((v: HTMLVideoElement) => v.currentTime);
  await page.waitForTimeout(700);
  const [t2, paused] = await video.evaluate((v: HTMLVideoElement) => [v.currentTime, v.paused] as const);
  return { playing: !paused, moved: Math.abs(t2 - t1) > 0.05 };
}

const frameOf = (id: string) => `.frame[data-id="${id}"]`;

async function scrollToFrame(page: Page, id: string) {
  await page.locator(frameOf(id)).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(400);
}

test('Add & remove: a clip opens the maker; a stroke and Add make a moving photo', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', CLIP);
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  const add = o.page.locator(`${DIALOG} .btn-primary`);
  assert.equal((await add.textContent())?.trim(), 'Add');
  assert.equal(await add.isDisabled(), true, 'Add waits for a stroke');
  assert.equal((await o.page.locator(`${DIALOG} .mm-len`).textContent())?.trim(), '4.0 s', 'the loop starts at 0–4 s');

  await brushRightHalf(o.page);
  assert.equal(await add.isDisabled(), false, 'something is brushed');

  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 180_000 });
  await add.click();
  await o.page.waitForSelector(`${DIALOG} .btn-primary[aria-busy="true"]`, { timeout: 5_000 });
  // Busy while it makes, never disabled: Add keeps its word and its focus (round 18, Q6).
  assert.equal(await add.isDisabled(), false, 'busy, not disabled');
  assert.equal((await add.textContent())?.trim(), 'Add');
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  const [row] = body.results;
  assert.equal(row.status, 'added', `a new photo: ${JSON.stringify(row)}`);
  assert.ok(!row.replaced, 'not a re-make');
  made = row.id;

  await o.page.waitForSelector(DIALOG, { state: 'hidden', timeout: 10_000 });
  await o.page.locator(`figure.cell[data-id="${made}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  await o.page.locator(`#results li[data-id="${made}"]`).waitFor({ state: 'visible', timeout: 10_000 });
  assert.equal((await o.page.locator('#status-text').textContent())?.trim(), '1 added');
  assert.deepEqual(o.problems, []);
});

/** Clip in, the same stroke, Add: the result row once the maker has closed. */
async function makeAgain(page: Page): Promise<{ id: string; status: string; replaced?: boolean }> {
  await page.setInputFiles('#file', CLIP);
  await page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  await brushRightHalf(page);
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 180_000 });
  await page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  await page.waitForSelector(DIALOG, { state: 'hidden', timeout: 10_000 });
  return body.results[0];
}

test('Add & remove: the same clip made again replaces the photo: one cell, one row, “Replaced”', async () => {
  assert.ok(made, 'the first test made a photo');
  const o = track(await open(browser, 'desk', '/upload'));
  // Twice in one visit: the cell served with the page, then the row this visit added.
  for (let i = 0; i < 2; i++) {
    const row = await makeAgain(o.page);
    assert.deepEqual([row.id, row.status, row.replaced], [made, 'added', true], `a re-make: ${JSON.stringify(row)}`);
    await o.page.locator(`#results li[data-id="${made}"]`).waitFor({ state: 'visible', timeout: 10_000 });
    assert.equal(await o.page.locator(`figure.cell[data-id="${made}"]`).count(), 1, 'one cell for the photo');
    assert.equal(await o.page.locator(`#results li[data-id="${made}"]`).count(), 1, 'one row for the photo');
    assert.equal((await o.page.locator(`#results li[data-id="${made}"] .note`).textContent())?.trim(), 'Replaced');
    assert.equal((await o.page.locator('#status-text').textContent())?.trim(), '1 added');
  }
  assert.deepEqual(o.problems, []);
});

test('Archive: the moving photo loops once it is on screen', async () => {
  assert.ok(made, 'the first test made a photo');
  const o = track(await open(browser, 'desk', '/'));
  const loops = await o.page.locator(frameOf(made)).getAttribute('data-loops');
  assert.match(loops ?? '', new RegExp(`^\\d+:/img/${made}-loop-\\w+\\.mp4`), 'the frame lists its loops');
  assert.equal(await o.page.locator(`${frameOf(made)} > video.loop`).count(), 0, 'no video before it is on screen');
  await scrollToFrame(o.page, made);
  await o.page.waitForSelector(`${frameOf(made)} > video.loop.on`, { timeout: 30_000 });
  const { playing, moved } = await advances(o.page, `${frameOf(made)} > video.loop`);
  assert.ok(playing && moved, 'its loop plays');
  assert.deepEqual(o.problems, []);
});

test('Archive under Reduce Motion: the still, no playing video', async () => {
  assert.ok(made, 'the first test made a photo');
  const o = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await scrollToFrame(o.page, made);
  await o.page.waitForTimeout(2_000);
  const playing = await o.page.locator(frameOf(made)).evaluate((f) => {
    const v = f.querySelector('video.loop') as HTMLVideoElement | null;
    return Boolean(v && !v.paused && getComputedStyle(v).display !== 'none');
  });
  assert.equal(playing, false);
  assert.deepEqual(o.problems, []);
});

test('Viewer: the loop plays over the photo, and zooming in shows the still', async () => {
  assert.ok(made, 'the first test made a photo');
  const o = track(await open(browser, 'desk', '/'));
  await scrollToFrame(o.page, made);
  await o.page.locator(frameOf(made)).click();
  await o.page.waitForSelector('#lb-loop.on', { timeout: 30_000 });
  const { playing, moved } = await advances(o.page, '#lb-loop');
  assert.ok(playing && moved, 'the viewer’s loop plays');
  const boxes = await o.page.evaluate(() =>
    ['lb-loop', 'lb-img'].map((id) => {
      const r = document.getElementById(id)!.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height];
    }),
  );
  boxes[0].forEach((v, i) => assert.ok(Math.abs(v - boxes[1][i]) <= 1, `#lb-loop sits on #lb-img: ${JSON.stringify(boxes)}`));

  await o.page.locator('#lb-img').dblclick();
  await o.page.waitForSelector('#lb-loop', { state: 'hidden', timeout: 5_000 });
  assert.equal(await o.page.locator('#lb-img').evaluate((el) => el.classList.contains('zoomed')), true);
  await o.page.locator('#lb-img').dblclick();
  await o.page.waitForSelector('#lb-loop.on', { state: 'visible', timeout: 10_000 });
  assert.deepEqual(o.problems, []);
});

test('Add & remove: Cancel closes the maker and drops the staging copy', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', CLIP);
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  const dropped = o.page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/motion/clip?token='));
  await o.page.locator(`${DIALOG} .btn`, { hasText: 'Cancel' }).click();
  assert.equal((await dropped).status(), 200);
  await o.page.waitForSelector(DIALOG, { state: 'hidden', timeout: 5_000 });
  assert.equal(await o.page.locator('#not-added li').count(), 0, 'nothing listed as not added');
  assert.deepEqual(o.problems, []);
});
