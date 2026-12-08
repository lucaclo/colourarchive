/**
 * #211, the moving-photo maker's Subject and Rest: the brush becomes the still
 * frame's subject, or everything but it, found by the Mac (POST
 * /api/motion/subject). Needs the throwaway server, ffmpeg and the cover helper
 * (a Mac with the Command Line Tools); see tests/r13.ts.
 *
 * The brushed mask is read where the page sends it: Add's request to
 * /api/motion/make, which this test answers itself, so nothing is made.
 *
 *   E2E_ORIGIN=http://localhost:4443 E2E_DATA=<throwaway data dir> \
 *     E2E_SHOTS=<folder for the shots> node --import tsx --test tests/round19-subject.e2e.ts
 *
 * The subject clip is a slow zoom on a still with a figure: E2E_SUBJECT_STILL,
 * or the throwaway archive's Greg Girard (Inspiration).
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import AxeBuilder from '@axe-core/playwright';
import type { Browser, Page } from 'playwright';
import { DATA, launch, open, type Opened } from './r13';

const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const SUBJECT_CLIP = path.join(CLIPS, 'round19-subject.mp4');
const BLANK_CLIP = path.join(CLIPS, 'round19-blank.mp4');
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';
const SHOTS = process.env.E2E_SHOTS ?? path.resolve('design-shots/round-19');
const STILL = process.env.E2E_SUBJECT_STILL ?? path.join(DATA, 'Inspiration', 'Greg-Girard-001-Tokyo-1976.818a53de97c1232b.jpg');

let browser: Browser;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const ffmpeg = (...args: string[]) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  fs.mkdirSync(CLIPS, { recursive: true });
  if (!fs.existsSync(SUBJECT_CLIP)) {
    assert.ok(fs.existsSync(STILL), `a still with a figure: ${STILL}`);
    // Four seconds of a slow zoom on the figure: a real video, the subject where it was.
    ffmpeg(
      '-loop', '1', '-i', STILL,
      '-vf', "scale=2400:-2,zoompan=z='1+0.0006*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1200x812:fps=30,format=yuv420p",
      '-t', '4', '-c:v', 'libx264', '-movflags', '+faststart', SUBJECT_CLIP,
    );
  }
  if (!fs.existsSync(BLANK_CLIP)) {
    // Flat grey: nothing for Vision to lift.
    ffmpeg('-f', 'lavfi', '-i', 'color=c=0x808080:s=640x360:r=30:d=3', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', BLANK_CLIP);
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  await browser?.close();
});

type Gray = { data: Buffer; w: number; h: number };

/** Clip in, maker ready. */
async function openMaker(page: Page, clip: string) {
  await page.setInputFiles('#file', clip);
  await page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
}

/** Cancel: the maker closes and drops its staging copy. */
async function cancel(page: Page) {
  const dropped = page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().includes('/api/motion/clip?token='));
  await page.locator(`${DIALOG} .mm-cancel`).click();
  assert.equal((await dropped).status(), 200);
  await page.waitForSelector(DIALOG, { state: 'hidden', timeout: 5_000 });
}

/** Press Subject or Rest; the route's PNG (its alpha, at the brush's size) once it's drawn. */
async function press(page: Page, label: 'Subject' | 'Rest'): Promise<Buffer> {
  // Passed through as it is, keeping the bytes the page was given.
  let got: { status: number; type: string; png: Buffer } | null = null;
  await page.route('**/api/motion/subject', async (route) => {
    const res = await route.fetch();
    const png = await res.body();
    got = { status: res.status(), type: res.headers()['content-type'] ?? '', png };
    await route.fulfill({ response: res, body: png });
  });
  await page.locator(`${DIALOG} .mm-tools .btn`, { hasText: new RegExp(`^${label}$`) }).click();
  await page.waitForFunction(() => !document.querySelector('.mm-tools .btn[aria-busy="true"]'), null, { timeout: 30_000 });
  await page.unroute('**/api/motion/subject');
  const reply = got as { status: number; type: string; png: Buffer } | null;
  assert.ok(reply, `${label}: asked the Mac`);
  assert.equal(reply.status, 200, `${label}: the subject came back`);
  assert.match(reply.type, /^image\/png/);
  assert.ok(reply.png.length > 0, 'a PNG');
  return reply.png;
}

/** What Add would send: the brushed mask, white on black, at the proxy's size. Nothing is made. */
async function brushedMask(page: Page): Promise<Gray> {
  let sent: { mask?: string } | null = null;
  await page.route('**/api/motion/make', (route) => {
    sent = route.request().postDataJSON();
    return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Brush where it moves' }) });
  });
  const add = page.locator(`${DIALOG} .btn-primary`);
  assert.equal(await add.isDisabled(), false, 'something is brushed, with no stroke by hand');
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/motion/make'));
  await add.click();
  await reply;
  await page.unroute('**/api/motion/make');
  const mask = (sent as { mask?: string } | null)?.mask ?? '';
  assert.match(mask, /^data:image\/png;base64,/);
  const { data, info } = await sharp(Buffer.from(mask.split(',')[1], 'base64')).removeAlpha().extractChannel(0).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** The route's PNG's alpha, drawn as the maker draws it: over the whole brush, cover. */
async function alphaAt(png: Buffer, w: number, h: number): Promise<Gray> {
  const { data, info } = await sharp(png).ensureAlpha().resize(w, h, { fit: 'cover' }).extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  return { data, w: info.width, h: info.height };
}

/** The box round the pixels that pass `on`. */
function box(g: Gray, on: (v: number) => boolean): [number, number, number, number] {
  let [x0, y0, x1, y1] = [g.w, g.h, -1, -1];
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      if (!on(g.data[y * g.w + x])) continue;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
    }
  }
  return [x0, y0, x1, y1];
}

/** Intersection over union of two masks, each pixel in when it passes its test. */
function iou(a: Gray, inA: (v: number) => boolean, b: Gray, inB: (v: number) => boolean): number {
  let both = 0;
  let either = 0;
  for (let i = 0; i < a.data.length; i++) {
    const x = inA(a.data[i]);
    const y = inB(b.data[i]);
    if (x && y) both++;
    if (x || y) either++;
  }
  return either ? both / either : 1;
}

/**
 * The farthest any disagreement lies from the subject's edge, in pixels: for
 * each pixel where the brush (`inA`) and the mask (`inB`) differ, the distance
 * to the nearest pixel of the mask on the other side of its edge (up to `max`).
 */
function worstMiss(a: Gray, inA: (v: number) => boolean, b: Gray, inB: (v: number) => boolean, max = 10): number {
  let worst = 0;
  for (let y = 0; y < a.h; y++) {
    for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x;
      const want = inB(b.data[i]);
      if (inA(a.data[i]) === want) continue;
      let d = max + 1;
      for (let dy = -max; dy <= max; dy++) {
        for (let dx = -max; dx <= max; dx++) {
          const xx = x + dx;
          const yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= a.w || yy >= a.h) continue;
          if (inB(b.data[yy * a.w + xx]) !== want) d = Math.min(d, Math.max(Math.abs(dx), Math.abs(dy)));
        }
      }
      worst = Math.max(worst, d);
    }
  }
  return worst;
}

const on = (v: number) => v >= 128;
const off = (v: number) => v < 128;
const near = (a: number[], b: number[], px: number) => a.every((v, i) => Math.abs(v - b[i]) <= px);

test('Subject brushes the still’s subject; Rest is its inverse; Clear empties it', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await openMaker(o.page, SUBJECT_CLIP);
  const add = o.page.locator(`${DIALOG} .btn-primary`);
  assert.equal(await add.isDisabled(), true, 'nothing brushed yet');
  for (const label of ['All', 'Clear', 'Subject', 'Rest']) {
    const b = o.page.locator(`${DIALOG} .mm-tools .btn`, { hasText: new RegExp(`^${label}$`) });
    const r = await b.boundingBox();
    assert.ok(r && r.height >= 36, `${label} is at least --hit tall: ${JSON.stringify(r)}`);
  }

  // Subject: the brush is the figure, to within a few pixels.
  const png = await press(o.page, 'Subject');
  await o.page.mouse.move(5, 5); // the cursor ring off the buttons, the brush's tint still on
  await o.page.screenshot({ path: path.join(SHOTS, 'subject-1440.png') });
  const subject = await brushedMask(o.page);
  const alpha = await alphaAt(png, subject.w, subject.h);
  const figure = box(alpha, on);
  assert.ok(figure[2] > figure[0] && figure[3] > figure[1], `the route found a figure: ${figure}`);
  assert.ok(near(box(subject, on), figure, 3), `brushed box ${box(subject, on)} ≈ the subject’s ${figure}`);
  const subjectIou = iou(subject, on, alpha, on);
  assert.ok(subjectIou >= 0.97, `the brush covers the subject: IoU ${subjectIou.toFixed(4)}`);
  const subjectMiss = worstMiss(subject, on, alpha, on);
  assert.ok(subjectMiss <= 3, `every difference is within 3 px of the subject’s edge: ${subjectMiss} px`);

  // Rest: everything but the figure.
  const restPng = await press(o.page, 'Rest');
  const rest = await brushedMask(o.page);
  const restAlpha = await alphaAt(restPng, rest.w, rest.h);
  assert.ok(near(box(rest, off), box(restAlpha, on), 3), `the unbrushed box ${box(rest, off)} ≈ the subject’s ${box(restAlpha, on)}`);
  const restIou = iou(rest, on, restAlpha, off);
  assert.ok(restIou >= 0.99, `the brush is everything but the subject: IoU ${restIou.toFixed(4)}`);
  const restMiss = worstMiss(rest, on, restAlpha, off);
  assert.ok(restMiss <= 3, `every difference is within 3 px of the subject’s edge: ${restMiss} px`);
  const inverse = iou(rest, on, subject, off);
  assert.ok(inverse >= 0.99, `Rest is Subject’s inverse: IoU ${inverse.toFixed(4)}`);
  console.log(`subject box ${figure}, brushed ${box(subject, on)}; IoU subject ${subjectIou.toFixed(4)}, rest ${restIou.toFixed(4)}, inverse ${inverse.toFixed(4)}; worst miss ${subjectMiss} px, ${restMiss} px`);

  // Clear: nothing brushed, so Add waits again.
  await o.page.locator(`${DIALOG} .mm-clear`).click();
  assert.equal(await add.isDisabled(), true, 'Clear empties the brush');
  await cancel(o.page);
  assert.deepEqual(o.problems, []);
});

test('Subject shows the busy look after a second, and keeps focus', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await openMaker(o.page, SUBJECT_CLIP);
  await o.page.route('**/api/motion/subject', async (route) => {
    await new Promise((r) => setTimeout(r, 1800));
    await route.continue();
  });
  const btn = o.page.locator(`${DIALOG} .mm-subject`);
  await btn.click();
  assert.equal(await btn.getAttribute('aria-busy'), 'true', 'busy at once');
  assert.equal(await o.page.evaluate(() => document.activeElement?.textContent), 'Subject', 'focus stays on it');
  await o.page.waitForSelector(`${DIALOG} .mm-subject.is-slow .busy-ring`, { timeout: 1_700 });
  await o.page.waitForSelector(`${DIALOG} .mm-subject[aria-busy]`, { state: 'detached', timeout: 30_000 });
  assert.equal(await o.page.locator(`${DIALOG} .btn-primary`).isDisabled(), false, 'it brushed');
  await o.page.unroute('**/api/motion/subject');
  await cancel(o.page);
  assert.deepEqual(o.problems, []);
});

test('No subject: the brush is unchanged and the corner note says so', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await openMaker(o.page, BLANK_CLIP);
  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/subject'), { timeout: 30_000 });
  await o.page.locator(`${DIALOG} .mm-subject`).click();
  assert.equal((await reply).status(), 204);
  const note = o.page.locator(`${DIALOG} .mm-note`);
  await note.waitFor({ state: 'visible', timeout: 5_000 });
  assert.equal((await note.locator('.inbox-note-title').textContent())?.trim(), 'No subject found');
  assert.equal(await o.page.locator(`${DIALOG} .btn-primary`).isDisabled(), true, 'still nothing brushed');
  await cancel(o.page);
  assert.deepEqual(o.problems, []);
});

test('Phone, 390 wide: Subject and Rest fit the tools row; axe finds nothing serious', async () => {
  const o = track(await open(browser, 'phone', '/upload', { context: { viewport: { width: 390, height: 844 } } }));
  await openMaker(o.page, SUBJECT_CLIP);
  await press(o.page, 'Subject');
  await o.page.waitForTimeout(150);
  await o.page.screenshot({ path: path.join(SHOTS, 'subject-390.png') });
  for (const sel of ['.mm-subject', '.mm-rest']) {
    const r = await o.page.locator(`${DIALOG} ${sel}`).boundingBox();
    assert.ok(r && r.x >= 0 && r.x + r.width <= 390, `${sel} is on screen: ${JSON.stringify(r)}`);
    assert.ok(r.height >= 36, `${sel} is at least --hit tall`);
  }
  // Animations off, so axe reads the settled colours.
  await o.page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important}' });
  const result = await new AxeBuilder({ page: o.page })
    .include(DIALOG)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  const serious = result.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  for (const v of result.violations) console.log(`axe [${v.impact}] ${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  assert.deepEqual(serious.map((v) => v.id), [], 'no serious or critical findings in the maker');
  await cancel(o.page);
  assert.deepEqual(o.problems, []);
});
