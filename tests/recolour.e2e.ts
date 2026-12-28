/**
 * Recolour (#227): a viewer's colour bar on another photo. The Archive's ⓘ →
 * Recolour → already a recolour, on the archive's first photo → Change → the
 * contact sheet → From your archive → preview → hold → Before / after →
 * Strength → Save and Lightroom → Change; the picture whose colours
 * they are, beside it; the picker's keys kept from the viewer; a Save closed
 * before its answer; the Inspiration viewer's ⓘ and bar; an import that leaves
 * nothing behind; a RAW named .jpeg previewed at full size, not its thumbnail;
 * and the preview shader against `lookup` (table.ts). The overhaul (25 Dec):
 * undo and redo, a colour taken from the picture (click and touch), the
 * session kept, From Inspiration, Light, Lightroom's word before Download, and
 * no long task while a colour is dragged (the grade is the worker's).
 *
 * Against a throwaway server only. Every write to /api but Recolour's own is
 * answered here, so opening photos writes nothing; the data folder's files are
 * listed before and after.
 *
 *   E2E_ORIGIN=https://127.0.0.1:4471 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/recolour.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import { DATA, launch, ORIGIN, SIZES } from './r13';
import { recolourTitle } from '../src/lib/match/names';
import { makeGrade, parseSwatches } from '../src/lib/recolour/grade';
import { readSwatches } from '../src/lib/recolour/own';
import { contrast } from '../src/lib/ui/photo-tint';
import { THUMB, fixtureDng } from '../src/lib/raw-fixture';

/** Where the Mac keeps an import until the sheet closes (lib/recolour/imports.ts). */
const IMPORTS = path.join(os.tmpdir(), 'colour-archive-recolour');

let browser: Browser;
let ctx: BrowserContext | null = null;
let problems: string[] = [];
let filesBefore: string[] = [];

function listFiles(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const at = path.join(dir, d.name);
    return d.isDirectory() ? listFiles(at, base) : [path.relative(base, at)];
  }).sort();
}
function sameFiles() {
  assert.deepEqual(listFiles(DATA), filesBefore, 'the data folder holds the same files as before');
}

/** A page on the throwaway server: thumbnails from its own folder, every write but Recolour's answered here. */
async function page(urlPath: string, size: keyof typeof SIZES = 'desk'): Promise<Page> {
  ctx = await browser.newContext({ ...SIZES[size], ignoreHTTPSErrors: true, serviceWorkers: 'block', acceptDownloads: true });
  await ctx.route(`${ORIGIN}/img/**`, (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname.slice('/img/'.length));
    const file = path.join(DATA, '.archive', 'public', 'img', name);
    return fs.existsSync(file) ? route.fulfill({ path: file }) : route.fallback();
  });
  await ctx.route(`${ORIGIN}/api/**`, (route) => {
    const req = route.request();
    if (req.method() === 'GET' || req.method() === 'HEAD' || new URL(req.url()).pathname.startsWith('/api/recolour/')) return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  const p = await ctx.newPage();
  problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('response', (r) => {
    if (r.url().startsWith(ORIGIN) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url().slice(ORIGIN.length)}`);
  });
  await p.goto(ORIGIN + urlPath, { waitUntil: 'load', timeout: 60_000 });
  await p.waitForTimeout(1200);
  await p.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  return p;
}

/** The preview canvas's pixels in a box (fractions of its width), as [mean level, share not black]. */
const READ = `(box) => {
  const gl = document.querySelector('.rc-canvas');
  if (!gl || !gl.width) return null;
  const c = document.createElement('canvas');
  c.width = gl.width; c.height = gl.height;
  const g = c.getContext('2d');
  g.drawImage(gl, 0, 0);
  const x0 = Math.floor(box[0] * gl.width), x1 = Math.max(x0 + 1, Math.floor(box[1] * gl.width));
  const d = g.getImageData(x0, 0, x1 - x0, gl.height).data;
  const levels = [];
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) {
    levels.push(d[i], d[i + 1], d[i + 2]);
    if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
  }
  return { levels, lit: lit / (d.length / 4) };
}`;
type Read = { levels: number[]; lit: number } | null;
const read = (p: Page, box: [number, number]) => p.evaluate(`(${READ})(${JSON.stringify(box)})`) as Promise<Read>;
const meanDiff = (a: Read, b: Read) => {
  assert.ok(a && b && a.levels.length === b.levels.length);
  let s = 0;
  for (let i = 0; i < a.levels.length; i++) s += Math.abs(a.levels[i] - b.levels[i]);
  return s / a.levels.length;
};
const frames = () => new Promise((r) => setTimeout(r, 250));
/**
 * The sheet is drawn over the viewer and under the picker. Not by a click: the
 * viewer is inert under the sheet, so a click goes through it even when it's drawn on top.
 */
const stacked = (p: Page, viewer: string) => p.evaluate(`(() => {
  const z = (id) => Number(getComputedStyle(document.getElementById(id)).zIndex);
  return z(${JSON.stringify(viewer)}) < z('rc-sheet') && z('rc-sheet') < z('album-picker');
})()`) as Promise<boolean>;

/** The archive's first photo, as the sheet opens on it with nothing kept: the page's list, or its frames by rank. */
const firstPhoto = (p: Page) => p.evaluate(`(() => {
  const given = document.getElementById('rc-photos');
  if (given) { const f = JSON.parse(given.textContent)[0]; return { id: f.id, file: f.file ?? '' }; }
  const f = [...document.querySelectorAll('.archive .frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank))[0];
  return { id: f.dataset.id, file: f.dataset.file ?? '' };
})()`) as Promise<{ id: string; file: string }>;
/** The sheet open, its photo landed (the first open is already a recolour) and drawn. */
async function landed(p: Page) {
  await p.waitForSelector('#rc-sheet.has-photo:not(.is-loading)', { timeout: 60_000 });
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  await frames();
}
/** Change: back to no photo, your archive as a contact sheet. */
async function toChange(p: Page) {
  await p.click('#rc-change');
  await p.locator('#rc-empty').waitFor({ state: 'visible' });
}
/** The Archive's most colourful photo in its viewer, and Recolour opened from its bar, its first photo landed. */
async function archiveSheet(p: Page): Promise<string> {
  const sourceId = await p.evaluate(`(() => {
    const chroma = (f) => Number((f.dataset.oklch || '').split('C ')[1]?.split(' ')[0] || 0);
    const all = [...document.querySelectorAll('.archive .frame')].filter((f) => (f.dataset.swatches || '').includes('#'));
    return all.sort((a, b) => chroma(b) - chroma(a))[0]?.dataset.id;
  })()`) as string;
  assert.ok(sourceId, 'a photo with colours');
  await p.locator(`.archive .frame[data-id="${sourceId}"]`).click();
  await p.waitForSelector('#lightbox.show');
  await p.click('#lb-info');
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await landed(p);
  return sourceId;
}
/** Another colourful photo, picked in "From your archive" (after Change, if a photo is there), and drawn. Its id. */
async function pickTarget(p: Page, sourceId: string): Promise<string> {
  await p.waitForSelector('#rc-sheet:not(.is-loading)', { timeout: 60_000 });
  if (await p.locator('#rc-sheet.has-photo').count()) await toChange(p);
  await p.click('#rc-archive');
  await p.waitForSelector('#album-picker:not([hidden])');
  const targetId = await p.evaluate(`(() => {
    const chroma = (b) => Number((b.style.getPropertyValue('--frame-bg').match(/oklch\\(\\S+ (\\S+)/) || [])[1] || 0);
    return [...document.querySelectorAll('#pk-body .pk-item')].filter((b) => b.dataset.id !== ${JSON.stringify(sourceId)})
      .sort((a, b) => chroma(b) - chroma(a))[0]?.dataset.id;
  })()`) as string;
  const source = p.waitForResponse((r) => r.url().includes('/api/recolour/source?id='));
  await p.locator(`#pk-body .pk-item[data-id="${targetId}"]`).click();
  assert.equal((await source).status(), 200);
  await p.waitForSelector('#rc-sheet.has-photo');
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  await frames();
  return targetId;
}
const box = async (p: Page, selector: string) => {
  const b = await p.locator(selector).boundingBox();
  assert.ok(b, `${selector} is laid out`);
  return b;
};
/** What waits for a photo: Strength, Light, Before / after, Save, Lightroom. */
const CONTROLS = ['rc-strength', 'rc-light', 'rc-wipe', 'rc-image', 'rc-lr-open'];
/** The preview's grade is here: no job on its way to the worker (the sheet's `data-grading`), and a frame drawn. */
async function graded(p: Page) {
  await p.waitForFunction('!("grading" in document.getElementById("rc-sheet").dataset)', undefined, { timeout: 30_000 });
  await frames();
}
/** The sheet's entrance over (its panel rises 6 px), so a point measured is where it stays. */
const still = (p: Page) => p.waitForFunction('document.getElementById("rc-sheet").getAnimations({ subtree: true }).every((a) => a.playState !== "running")');
/** Lightroom or LUT, opened from the sheet's foot, the focus inside it. */
async function openCard(p: Page, id: 'rc-lr' | 'rc-lut') {
  await p.click(`#${id}-open`);
  await p.waitForSelector(`#${id}:not([hidden])`);
  await p.waitForFunction(`document.getElementById(${JSON.stringify(id)}).contains(document.activeElement)`);
}
/** The bar's colours, as their radios name them ("#rrggbb, 24%"). */
const labels = (p: Page) => p.locator('#rc-bar > .rc-sw').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label') ?? ''));
/** The page's Inspiration pictures with colours, as Recolour was given them. */
const boardsOn = (p: Page) => p.evaluate('JSON.parse(document.getElementById("rc-boards")?.textContent || "[]")') as Promise<{ id: string; name: string; swatches: string; thumb: string; ar: number }[]>;

before(async () => {
  assert.ok(DATA && fs.existsSync(DATA), 'E2E_DATA names the throwaway data folder');
  filesBefore = listFiles(DATA);
  browser = await launch();
});
afterEach(async () => {
  await ctx?.close();
  ctx = null;
});
after(async () => {
  await browser?.close();
  sameFiles();
});

test('Archive: ⓘ, Recolour, already a recolour, Change, the contact sheet, From your archive, the preview, hold, Before / after, Strength, Save, Lightroom, Change', async () => {
  const p = await page('/');
  const first = await firstPhoto(p);
  const opened = p.waitForResponse((r) => r.url().includes('/api/recolour/source?'));
  const sourceId = await archiveSheet(p);
  // Nothing kept: the first open is already a recolour, of the archive's first photo, as From your archive would.
  assert.equal(new URL((await opened).url()).searchParams.get('id'), first.id, 'the archive’s first photo');
  const drawn = await read(p, [0, 1]);
  assert.ok(drawn && drawn.lit > 0.5, `drawn (${drawn?.lit})`);
  for (const id of CONTROLS) assert.equal(await p.locator(`#${id}`).isEnabled(), true, `${id} on for it`);
  const button = p.locator('#lb-caption .lb-recolour');
  assert.match(await button.getAttribute('data-swatches') ?? '', /^#[0-9a-f]{6}:[\d.]+(,#[0-9a-f]{6}:[\d.]+)*$/i);
  // Right after Copy.
  assert.equal(await p.locator('#lb-caption .lb-copy + .lb-recolour').count(), 1);
  assert.ok(await stacked(p, 'lightbox'), 'over the viewer, under the picker');
  // Full screen, as Match: no card.
  const sheet = await box(p, '#rc-sheet');
  assert.deepEqual([sheet.x, sheet.y, sheet.width, sheet.height], [0, 0, 1440, 900]);
  assert.equal(await p.locator('#rc-title').textContent(), 'Recolour');
  assert.equal(await p.locator('#rc-close.lb-close').count(), 1, 'the viewers’ close');

  // The picture whose colours these are: the viewer's own, beside your frame, its bar under it.
  const viewerSrc = await p.locator('#lb-img').evaluate((i) => (i as HTMLImageElement).currentSrc);
  assert.ok(viewerSrc);
  assert.equal(await p.locator('#rc-source').getAttribute('src'), viewerSrc);
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  assert.equal(await p.locator('#rc-bar > .rc-sw').count(), await p.locator('#lb-caption .lb-swatch').count(), 'its bar, a colour a radio');
  const [frameBox, sourceBox, barBox] = await Promise.all([box(p, '#rc-print'), box(p, '#rc-source'), box(p, '#rc-bar')]);
  assert.ok(sourceBox.x >= frameBox.x + frameBox.width, 'beside your frame');
  assert.ok(frameBox.width > sourceBox.width * 1.5, 'yours the larger');
  assert.ok(barBox.y >= sourceBox.y + sourceBox.height - 1, 'its bar under it, not over it');

  // Change: your archive as a contact sheet on the stage, Import at its head, the rest there but off.
  await toChange(p);
  await still(p);
  assert.equal(await p.locator('#rc-empty.is-contact .rc-empty-head #rc-import').textContent(), 'Import');
  assert.equal(await p.locator('#rc-empty.is-contact .rc-empty-head #rc-archive').textContent(), 'From your archive');
  assert.equal(await p.locator('#rc-contact > .rc-contact-item').count(), await p.locator('.archive .frame').count(), 'every archive photo');
  assert.equal(await p.locator('#rc-mine').isHidden(), true, 'no empty frame');
  for (const id of CONTROLS) assert.equal(await p.locator(`#${id}`).isDisabled(), true, `${id} waits for a photo`);
  assert.equal(await p.locator('#rc-image').textContent(), 'Save');
  assert.equal(await p.locator('#rc-lr-open').textContent(), 'Lightroom');
  assert.equal(await p.locator('#rc-strip').isHidden(), true, 'no strip without a photo');
  // The panel's own layout: where its controls sit in it (the head over it may grow by its sub's line).
  const inPanel = async () => {
    const [panel, strength] = await Promise.all([box(p, '.rc-panel'), box(p, '#rc-strength')]);
    return { x: panel.x, width: panel.width, strength: [strength.x - panel.x, strength.y - panel.y, strength.width] };
  };
  const controlsThen = await inPanel();

  await p.click('#rc-archive');
  await p.waitForSelector('#album-picker:not([hidden])');
  assert.ok(await p.locator('#pk-body .pk-chapter').count() > 1, 'by chapter');
  assert.equal(await p.locator('#pk-body .pk-item').count(), await p.locator('.archive .frame').count(), 'every archive photo');
  assert.equal(await p.locator('#pk-foot').isVisible(), false, 'no cover switches');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#album-picker', { state: 'hidden' });
  await pickTarget(p, sourceId);
  assert.equal(await p.locator('#album-picker').isHidden(), true);
  assert.equal(await p.locator('#rc-empty').isHidden(), true);
  assert.deepEqual(await inPanel(), controlsThen, 'no layout jump');
  for (const id of CONTROLS) assert.equal(await p.locator(`#${id}`).isEnabled(), true);
  const whole = await read(p, [0, 1]);
  assert.ok(whole && whole.lit > 0.5, `the preview draws (${whole?.lit})`);
  // Its caption under it, Change in it; nothing on the photo.
  const [canvas, cap] = await Promise.all([box(p, '.rc-canvas'), box(p, '.rc-mine .rc-cap')]);
  assert.ok(cap.y >= canvas.y + canvas.height - 1, 'the caption under the photo');
  assert.match(await p.locator('.rc-mine .rc-cap').textContent() ?? '', /^\s*Yours\s*·\s*Change\s*Hold for the original\s*$/);
  assert.equal(await p.evaluate(`(() => { const r = document.querySelector('.rc-canvas').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.className; })()`), 'rc-canvas');
  await p.waitForFunction('document.activeElement?.id === "rc-change"');

  // Hold for the original: the press shows it, the release puts the colours back; `\` the same.
  await p.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await p.mouse.down();
  await frames();
  assert.equal(await p.locator('#rc-sheet.is-holding').count(), 1);
  const held = await read(p, [0, 1]);
  assert.ok(meanDiff(whole, held) > 0.5, `held, the original (${meanDiff(whole, held)})`);
  await p.mouse.up();
  await frames();
  assert.equal(meanDiff(whole, await read(p, [0, 1])), 0, 'let go, recoloured again');
  await p.locator('.rc-canvas').focus();
  await p.keyboard.down('\\');
  await frames();
  assert.equal(meanDiff(held, await read(p, [0, 1])), 0, '\\ held, the original');
  await p.keyboard.up('\\');
  await frames();
  assert.equal(await p.locator('#rc-sheet.is-holding').count(), 0);

  // Before / after: the line at 50%, dragged to 30%.
  await p.check('#rc-wipe');
  const line = p.locator('#rc-line');
  await line.waitFor({ state: 'visible' });
  assert.equal(await line.getAttribute('aria-valuenow'), '50');
  const at = await box(p, '#rc-line');
  await p.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await p.mouse.down();
  await p.mouse.move(canvas.x + canvas.width * 0.4, at.y + at.height / 2, { steps: 4 });
  await p.mouse.move(canvas.x + canvas.width * 0.3, at.y + at.height / 2, { steps: 4 });
  await p.mouse.up();
  await frames();
  const now = Number(await line.getAttribute('aria-valuenow'));
  assert.ok(Math.abs(now - 30) <= 2, `the line follows the drag (${now})`);
  // The arrow keys move it too.
  await line.focus();
  await p.keyboard.press('ArrowRight');
  await frames();
  assert.equal(Number(await line.getAttribute('aria-valuenow')), now + 2);
  assert.equal(await p.locator('#lightbox').isVisible(), true, 'the viewer kept its photo');

  // Strength: after (right of the line) changes, before (left) doesn't.
  const leftThen = await read(p, [0, 0.2]);
  const rightThen = await read(p, [0.6, 1]);
  await p.locator('#rc-strength').fill('15');
  await frames();
  const leftNow = await read(p, [0, 0.2]);
  const rightNow = await read(p, [0.6, 1]);
  assert.ok(meanDiff(rightThen, rightNow) > 0.5, `after moves with Strength (${meanDiff(rightThen, rightNow)})`);
  assert.equal(meanDiff(leftThen, leftNow), 0, 'before stays');

  // Save: the full-size JPEG, with the preview's own grade for this photo.
  const sent = p.waitForRequest((r) => r.url().endsWith('/api/recolour/image'));
  const [image] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-image')]);
  const body = JSON.parse((await sent).postData() ?? '{}');
  assert.equal(body.bias?.length, parseSwatches(body.swatches).length, 'one number per swatch');
  assert.ok(body.bias.every(Number.isFinite));
  // And its light map, made from this photo: 65 points from 0 to 1, in order.
  assert.equal(body.light?.length, 65, 'the light map');
  assert.deepEqual([body.light[0], body.light[64]], [0, 1]);
  assert.ok(body.light.every((v: number, i: number, a: number[]) => Number.isFinite(v) && (i === 0 || v >= a[i - 1])), 'in order');
  // And its group centres, made from this photo: two per swatch.
  assert.equal(body.centres?.length, 2 * parseSwatches(body.swatches).length, 'the group centres');
  assert.ok(body.centres.every(Number.isFinite));
  const bare = makeGrade(parseSwatches(body.swatches)).light;
  assert.ok(body.light.some((v: number, i: number) => Math.abs(v - bare[i]) > 0.01), 'made from the photo, not the colours alone');
  assert.match(image.suggestedFilename(), /^.+ recoloured\.jpg$/);
  const jpeg = fs.readFileSync(await image.path());
  assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
  // Lightroom: its card, and Download there gives the .xmp.
  await openCard(p, 'rc-lr');
  const [preset] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-lr-download')]);
  assert.match(preset.suggestedFilename(), /^.+ recoloured\.xmp$/);
  assert.match(fs.readFileSync(await preset.path(), 'utf8'), /<x:xmpmeta/);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lr', { state: 'hidden' });

  // Change: back to the contact sheet.
  await toChange(p);
  assert.equal(await p.locator('#rc-image').isDisabled(), true);
  await p.waitForFunction('document.activeElement?.id === "rc-archive"');

  // Escape closes the sheet, not the viewer under it; focus goes back to Recolour.
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#lightbox').isVisible(), true);
  await p.waitForFunction('document.activeElement?.classList.contains("lb-recolour")');
  assert.equal(await p.locator('.rc-canvas').count(), 0, 'the preview is gone');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Archive: keys in the picker stay out of the viewer under it (#2)', async () => {
  const p = await page('/');
  await archiveSheet(p);
  const photo = () => p.locator('#lb-img').getAttribute('data-id');
  const was = await photo();
  const details = () => p.locator('#lightbox').evaluate((lb) => lb.classList.contains('details'));
  const detailsWas = await details();
  await toChange(p);
  await p.click('#rc-archive');
  await p.waitForSelector('#album-picker:not([hidden])');
  await p.locator('#pk-body .pk-item').nth(3).focus();
  for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowRight', 'i', 'b']) await p.keyboard.press(key);
  await frames();
  assert.equal(await photo(), was, 'the same photo under the sheet');
  assert.equal(await details(), detailsWas, 'its details as they were');
  assert.equal(await p.locator('#lb-caption .lb-recolour').count(), 1, 'Recolour still there to come back to');
  assert.equal(await p.locator('#album-picker').isVisible(), true);
  // Closing the sheet takes the picker it opened with it; focus lands on something shown.
  await p.evaluate(`document.getElementById('rc-close').click()`);
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#album-picker').isHidden(), true, 'the picker went with it');
  await frames();
  assert.equal(await p.evaluate(`(() => { const a = document.activeElement; return Boolean(a && a !== document.body && a.checkVisibility()); })()`), true, 'focus on something shown');
  assert.deepEqual(problems, []);
});

test('Archive: Save pressed, then the sheet closed before the answer: nothing downloads (#5)', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  await pickTarget(p, sourceId);
  // The Image takes its time.
  let answered = false;
  await ctx!.route(`${ORIGIN}/api/recolour/image`, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.fallback().catch(() => {});
    answered = true;
  });
  const downloads: string[] = [];
  p.on('download', (d) => downloads.push(d.suggestedFilename()));
  await p.click('#rc-image');
  await p.waitForTimeout(150);
  await p.click('#rc-close');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  await p.waitForResponse((r) => r.url().endsWith('/api/recolour/image'), { timeout: 120_000 }).catch(() => {});
  await p.waitForTimeout(800);
  assert.ok(answered, 'the answer came');
  assert.deepEqual(downloads, [], 'nothing downloaded');
  assert.equal(await p.locator('.album-note').isVisible().catch(() => false), false, 'no corner note over nothing');
  assert.deepEqual(problems, []);
});

test('Inspiration: ⓘ shows the bar with its colours, Copy and Recolour; Recolour opens the sheet', async () => {
  const p = await page('/inspiration');
  const frame = p.locator('.insp-frame[data-swatches*="#"]').first();
  const swatches = (await frame.getAttribute('data-swatches')) ?? '';
  await frame.locator('img.photo').click();
  await p.waitForSelector('#lb.show');
  const info = p.locator('#lb-info');
  await info.waitFor({ state: 'visible' });
  assert.equal(await info.getAttribute('aria-label'), 'Photo details');
  assert.equal(await p.locator('#lb-bar').isHidden(), true, 'the bar waits for ⓘ');
  // Beside Close, in the band above the picture: never over it.
  const [i, close, stage] = await Promise.all([info.boundingBox(), p.locator('#lb-close').boundingBox(), p.locator('#lb-img').boundingBox()]);
  assert.ok(i && close && stage);
  assert.ok(Math.abs(i.y - close.y) < 2 && i.x < close.x, 'beside Close');
  assert.ok(i.y + i.height <= stage.y, 'above the picture');

  await info.click();
  assert.equal(await info.getAttribute('aria-pressed'), 'true');
  await p.waitForSelector('#lb-bar:not([hidden])');
  assert.equal(await p.locator('#lb-bar .lb-swatch').count(), swatches.split(',').length);
  assert.equal(await p.locator('#lb-bar .lb-copy').textContent(), 'Copy');
  const recolour = p.locator('#lb-bar .lb-copy + .lb-recolour');
  assert.equal(await recolour.textContent(), 'Recolour');
  // Under the source line, under the picture, which makes room for it.
  await p.waitForTimeout(300);
  const [bar, pic] = await Promise.all([p.locator('#lb-bar').boundingBox(), p.locator('#lb-img').boundingBox()]);
  assert.ok(bar && pic && bar.y >= pic.y + pic.height - 1, `under the picture (${bar?.y} vs ${pic && pic.y + pic.height})`);

  const first = await firstPhoto(p);
  await recolour.click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.ok(await stacked(p, 'lb'), 'over the viewer, under the picker');
  await landed(p);
  // The board picture itself, beside your frame, its bar under it.
  const viewerSrc = await p.locator('#lb-img').evaluate((i) => (i as HTMLImageElement).currentSrc);
  assert.equal(await p.locator('#rc-source').getAttribute('src'), viewerSrc);
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  assert.equal(await p.locator('#rc-bar > .rc-sw').count(), swatches.split(',').length);
  // Its title, from the picture's file name and the first photo's.
  const name = (await recolour.getAttribute('data-name')) ?? '';
  const sub = recolourTitle(first.file, name);
  assert.equal(await p.locator('#rc-sub').isVisible(), Boolean(sub));
  if (sub) assert.equal(await p.locator('#rc-sub').textContent(), sub);
  // Change: the contact sheet, built from the archive's photos, and the picker too.
  await toChange(p);
  assert.equal(await p.locator('#rc-archive').textContent(), 'From your archive');
  assert.equal(await p.locator('#rc-import').textContent(), 'Import');
  const given = JSON.parse(await p.locator('#rc-photos').textContent() ?? '[]') as { id: string }[];
  assert.deepEqual(await p.locator('#rc-contact > .rc-contact-item').evaluateAll((b) => b.map((x) => (x as HTMLElement).dataset.id)), given.map((g) => g.id), 'every archive photo, in order');
  await p.click('#rc-archive');
  await p.waitForSelector('#album-picker:not([hidden])');
  assert.ok(await p.locator('#pk-body .pk-chapter').count() > 1, 'by chapter');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#album-picker', { state: 'hidden' });
  assert.equal(await p.locator('#rc-sheet').isVisible(), true, 'the picker closes first');
  // Escape: the sheet, then the bar, then the picture.
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#lb-bar').isVisible(), true);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#lb-bar', { state: 'hidden' });
  assert.equal(await p.locator('#lb').isVisible(), true);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#lb', { state: 'hidden' });
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Import: a JPEG previews, and closing leaves nothing behind', async () => {
  const jpg = fs.readdirSync(path.join(DATA, 'Inspiration')).find((n) => /\.jpe?g$/i.test(n));
  assert.ok(jpg, 'a JPEG in the throwaway Inspiration folder');
  const p = await page('/inspiration');
  await p.locator('.insp-frame[data-swatches*="#"]').first().locator('img.photo').click();
  await p.waitForSelector('#lb.show');
  await p.click('#lb-info');
  await p.click('#lb-bar .lb-recolour');
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await landed(p);
  await toChange(p);
  // Import opens the file chooser at once: no step between.
  const imported = p.waitForResponse((r) => r.url().endsWith('/api/recolour/import'));
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rc-import')]);
  await chooser.setFiles(path.join(DATA, 'Inspiration', jpg));
  const res = await imported;
  assert.equal(res.status(), 200);
  const { token } = (await res.json()) as { token: string };
  assert.ok(token);
  assert.ok(fs.existsSync(path.join(IMPORTS, token)), 'held on the Mac while the sheet is open');
  await p.waitForSelector('#rc-sheet.has-photo');
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  await frames();
  const whole = await read(p, [0, 1]);
  assert.ok(whole && whole.lit > 0.5, `the preview draws (${whole?.lit})`);
  // Its name in the title.
  assert.match(await p.locator('#rc-sub').textContent() ?? '', / in (the|these) colours/);

  const forgot = p.waitForResponse((r) => r.url().endsWith('/api/recolour/forget'));
  await p.click('#rc-close');
  assert.equal((await forgot).ok(), true);
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(fs.existsSync(path.join(IMPORTS, token)), false, 'gone once the sheet closed');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Import: a RAW named .jpeg previews at full size, not its 160 px thumbnail', async () => {
  const p = await page('/inspiration');
  await p.locator('.insp-frame[data-swatches*="#"]').first().locator('img.photo').click();
  await p.waitForSelector('#lb.show');
  await p.click('#lb-info');
  await p.click('#lb-bar .lb-recolour');
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await landed(p);
  await toChange(p);
  const imported = p.waitForResponse((r) => r.url().endsWith('/api/recolour/import'));
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rc-import')]);
  // The GR IV's DNG came named "….jpeg"; the chooser offers RAWs by their own names too.
  const accept = (await p.locator('#rc-file').getAttribute('accept') ?? '').split(',');
  assert.ok(accept.includes('.dng') && accept.includes('.arw'), accept.join(','));
  await chooser.setFiles({ name: '1797971102000_R0002464.jpeg', mimeType: 'image/jpeg', buffer: fixtureDng(600, 400) });
  const res = await imported;
  assert.equal(res.status(), 200);
  const body = (await res.json()) as { token: string; width: number; height: number };
  assert.deepEqual([body.width, body.height], [600, 400], 'the photo, not the thumbnail');
  await p.waitForSelector('#rc-sheet.has-photo');
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  const size = await p.locator('.rc-canvas').evaluate((c: HTMLCanvasElement) => [c.width, c.height]);
  assert.deepEqual(size, [600, 400], `drawn at the photo's own size, not ${THUMB.width} × ${THUMB.height}`);
  await frames();
  const whole = await read(p, [0, 1]);
  assert.ok(whole && whole.lit > 0.5, `the preview draws (${whole?.lit})`);
  if (process.env.E2E_SHOTS) await p.screenshot({ path: path.join(process.env.E2E_SHOTS, 'recolour-raw-import.png') });

  const forgot = p.waitForResponse((r) => r.url().endsWith('/api/recolour/forget'));
  await p.click('#rc-close');
  assert.equal((await forgot).ok(), true);
  assert.equal(fs.existsSync(path.join(IMPORTS, body.token)), false, 'gone once the sheet closed');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Your own colours: from the header with no picture, changed, added, removed, kept; Save sends them', async () => {
  const p = await page('/inspiration');
  await p.evaluate(() => localStorage.removeItem('recolour.own'));
  // The header's Recolour: no picture, your colours as paint chips, the first picked.
  const first = await firstPhoto(p);
  await p.click('.ph-actions [data-rc-own]');
  await p.waitForSelector('#rc-sheet.is-own:not([hidden])');
  await landed(p);
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle(first.file, '', true));
  assert.equal(await p.locator('#rc-source').isVisible(), false, 'no picture');
  const count = () => p.locator('#rc-bar > .rc-sw').count();
  const start = await count();
  assert.ok(start >= 2);
  assert.equal(await p.locator('#rc-chips > .rc-chip').count(), start);
  assert.equal(await p.locator('#rc-bar > .rc-sw[aria-checked="true"]').count(), 1);
  assert.equal(await p.locator('#rc-reset').isHidden(), true, 'nothing to reset to');

  await pickTarget(p, '');
  assert.match(await p.locator('#rc-sub').textContent() ?? '', / in your colours$/);
  const before = await read(p, [0, 1]);
  // A colour changed by its hex: the preview changes, and the bar says so.
  // A tap keeps the focus on the colour, inside the sheet; Enter keeps it in the field.
  await p.locator('#rc-bar > .rc-sw').first().click();
  assert.equal(await p.evaluate('document.activeElement === document.querySelector("#rc-bar > .rc-sw")'), true, 'focus on the colour tapped');
  await p.fill('#rc-hex', '#c0392b');
  await p.locator('#rc-hex').press('Enter');
  assert.equal(await p.evaluate('document.activeElement?.id'), 'rc-hex', 'Enter keeps the focus in the field');
  await frames();
  assert.equal(await p.locator('#rc-bar > .rc-sw').first().getAttribute('aria-label').then((l) => l?.split(',')[0]), '#c0392b');
  assert.equal(await p.locator('#rc-wheel').inputValue(), '#c0392b');
  const red = await read(p, [0, 1]);
  assert.ok(meanDiff(before, red) > 2, `the preview follows the colour (${meanDiff(before, red)})`);
  // The arrow keys move between colours; Amount sets the one picked.
  await p.locator('#rc-bar > .rc-sw').first().focus();
  await p.keyboard.press('ArrowRight');
  assert.equal(await p.evaluate('document.activeElement?.getAttribute("aria-checked")'), 'true');
  assert.equal(await p.locator('#rc-bar > .rc-sw').nth(1).getAttribute('aria-checked'), 'true');
  await p.locator('#rc-amount').fill('60');
  assert.equal(await p.locator('#rc-amount-say').textContent(), '60%');
  assert.match(await p.locator('#rc-bar > .rc-sw').nth(1).getAttribute('aria-label') ?? '', /, 60%$/);
  // Add puts one after it, the focus on its colour; Remove takes it away again.
  await p.click('#rc-add');
  assert.equal(await count(), start + 1);
  assert.equal(await p.locator('#rc-bar > .rc-sw').nth(2).getAttribute('aria-checked'), 'true', 'the new one picked');
  assert.equal(await p.evaluate('document.activeElement?.id'), 'rc-wheel', 'on to choosing it');
  await p.click('#rc-remove');
  assert.equal(await count(), start);

  // Save sends the colours as they stand, with the grade made for them.
  const sent = p.waitForRequest((r) => r.url().endsWith('/api/recolour/image'));
  const [image] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-image')]);
  const body = JSON.parse((await sent).postData() ?? '{}');
  const sw = parseSwatches(body.swatches);
  assert.equal(sw.length, start);
  assert.ok(body.swatches.startsWith('#c0392b:'), body.swatches);
  assert.ok(Math.abs(sw[1].share - 0.6) < 0.01, `Amount sent (${sw[1].share})`);
  assert.equal(body.bias?.length, start, 'one number per swatch');
  assert.match(image.suggestedFilename(), /^.+ recoloured\.jpg$/);

  // Kept in this browser: closed and opened again, your colours are there.
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  await p.click('.ph-actions [data-rc-own]');
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(await p.locator('#rc-bar > .rc-sw').first().getAttribute('aria-label').then((l) => l?.split(',')[0]), '#c0392b');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Eight colours on a 375 px phone: every colour, field and action on screen, nothing sideways', async () => {
  const p = await page('/inspiration', 'phone');
  await p.setViewportSize({ width: 375, height: 812 });
  await p.evaluate(() => localStorage.setItem('recolour.own', '#2f6468:0.2,#d0874a:0.2,#e8dfcc:0.1,#1d1f22:0.1,#aa3322:0.1,#33aa55:0.1,#5544cc:0.1,#ccbb22:0.1'));
  await p.click('.ph-actions [data-rc-own]');
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await pickTarget(p, '');
  // A picture's own colours changed: Reset shows too (here, your own colours have none).
  assert.equal(await p.locator('#rc-bar > .rc-sw').count(), 8);
  assert.equal(await p.locator('#rc-add').isDisabled(), true, 'eight at the most');
  const bar = await box(p, '#rc-bar');
  for (const b of await p.locator('#rc-bar > .rc-sw').all()) {
    const r = await b.boundingBox();
    assert.ok(r && r.x >= bar.x - 0.5 && r.x + r.width <= bar.x + bar.width + 0.5 && r.width >= 23.5, 'each colour whole, a target 24 px wide');
  }
  // Measured against the sheet: Inspiration's own filter row is 4 px too wide at 375 (not the sheet's).
  const W = await p.evaluate('document.getElementById("rc-sheet").clientWidth') as number;
  for (const id of ['rc-wheel', 'rc-hex', 'rc-amount', 'rc-remove', 'rc-add']) {
    const r = await box(p, `#${id}`);
    assert.ok(r.x >= 0 && r.x + r.width <= W, `${id} on screen (${r.x}–${r.x + r.width} of ${W})`);
  }
  assert.equal(await p.evaluate('(() => { const s = document.getElementById("rc-sheet"); return s.scrollWidth <= s.clientWidth; })()'), true, 'no sideways scroll');
  assert.deepEqual(problems, []);
});

test('A picture’s colours changed: your colours; Reset gives the picture’s back', async () => {
  const p = await page('/');
  const first = await firstPhoto(p);
  await archiveSheet(p);
  const name = (await p.locator('#lb-caption .lb-recolour').getAttribute('data-name')) ?? '';
  const swatches = (await p.locator('#lb-caption .lb-recolour').getAttribute('data-swatches')) ?? '';
  const labels = () => p.locator('#rc-bar > .rc-sw').evaluateAll((b) => b.map((x) => x.getAttribute('aria-label')));
  const then = await labels();
  assert.equal(then.length, swatches.split(',').length);
  assert.equal(await p.locator('#rc-sheet.is-own').count(), 0);
  assert.equal(await p.locator('#rc-reset').isHidden(), true);
  await p.locator('#rc-bar > .rc-sw').nth(0).click();
  await p.fill('#rc-hex', '#3355aa');
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle(first.file, name, true));
  assert.equal(await p.locator('#rc-reset').isVisible(), true);
  assert.equal(await p.locator('#rc-source').isVisible(), true, 'the picture stays');
  await p.click('#rc-reset');
  assert.deepEqual(await labels(), then, 'the picture’s colours back');
  assert.equal(await p.locator('#rc-reset').isHidden(), true);
  const sub = recolourTitle(first.file, name);
  assert.equal(await p.locator('#rc-sub').textContent(), sub);
  assert.deepEqual(problems, []);
});

/**
 * The panel's picture's own 5 × 5 pixels' mean under a point on screen, worked
 * out apart from the sheet (pick.ts): the `object-fit: contain` scale, the
 * block kept inside the picture.
 */
const MEAN_AT = `(at) => {
  const img = document.getElementById('rc-source');
  const r = img.getBoundingClientRect();
  const W = img.naturalWidth, H = img.naturalHeight;
  const k = Math.min(r.width / W, r.height / H);
  const px = Math.min(W - 1, Math.floor((at[0] - r.left - (r.width - W * k) / 2) / k));
  const py = Math.min(H - 1, Math.floor((at[1] - r.top - (r.height - H * k) / 2) / k));
  const x0 = Math.max(0, Math.min(W - 5, px - 2)), y0 = Math.max(0, Math.min(H - 5, py - 2));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0);
  const d = g.getImageData(x0, y0, 5, 5).data;
  const s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
  return s.map((v) => v / 25);
}`;
/** Where on screen a point of the panel's picture is (fractions of the picture as drawn). */
const pointOn = (p: Page, f: [number, number]) => p.evaluate(`(() => {
  const img = document.getElementById('rc-source');
  const r = img.getBoundingClientRect();
  const k = Math.min(r.width / img.naturalWidth, r.height / img.naturalHeight);
  const w = img.naturalWidth * k, h = img.naturalHeight * k;
  return { x: r.left + (r.width - w) / 2 + w * ${f[0]}, y: r.top + (r.height - h) / 2 + h * ${f[1]} };
})()`) as Promise<{ x: number; y: number }>;
/**
 * The picture's colour under each pointer event on it, as the page got the
 * event (not as asked), worked out in the event itself, before what the
 * sheet does with it moves anything.
 */
const recordPointer = (p: Page) => p.evaluate(`(() => {
  const mean = ${MEAN_AT};
  const keep = (e) => { window.__want = mean([e.clientX, e.clientY]); };
  for (const ev of ['pointerdown', 'pointermove', 'pointerup']) document.getElementById('rc-pic').addEventListener(ev, keep, true);
})()`);
/** The picture's colour where the last pointer event was. */
const meanAtPointer = (p: Page) => p.evaluate('window.__want') as Promise<number[]>;
const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const near = (hex: string, rgb: number[], tol = 3) => rgbOf(hex).every((v, i) => Math.abs(v - rgb[i]) <= tol);
/** The first tile's canvas, as [mean level, share not black] and its levels, or null before it is drawn. */
const TILE = `(i) => {
  const cv = document.querySelectorAll('#rc-strip-list > li')[i]?.querySelector('.rc-tile-print > canvas');
  if (!cv || !cv.width) return null;
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
  const levels = [];
  let lit = 0;
  for (let j = 0; j < d.length; j += 4) { levels.push(d[j], d[j + 1], d[j + 2]); if (d[j] + d[j + 1] + d[j + 2] > 30) lit++; }
  return { levels, lit: lit / (d.length / 4), width: cv.width, height: cv.height };
}`;
type TileRead = { levels: number[]; lit: number; width: number; height: number } | null;
const tile = (p: Page, i: number) => p.evaluate(`(${TILE})(${i})`) as Promise<TileRead>;
const sentTo = (p: Page, end: string) => p.waitForRequest((r) => r.url().endsWith(end)).then((r) => JSON.parse(r.postData() ?? '{}'));

test('Undo and redo: by Undo, ⌘Z and ⇧⌘Z; a drag of Amount is one step; the hex field keeps its own', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  await pickTarget(p, sourceId);
  await graded(p);
  const undo = p.locator('#rc-undo');
  assert.equal(await undo.isHidden(), true, 'nothing to undo yet');
  const start = await labels(p);
  const before = await read(p, [0, 1]);
  // A hex: one step.
  await p.locator('#rc-bar > .rc-sw').first().click();
  await p.fill('#rc-hex', '#3355aa');
  await p.locator('#rc-hex').press('Enter');
  const blue = await labels(p);
  assert.equal(blue[0].split(',')[0], '#3355aa');
  assert.equal(await undo.isVisible(), true, 'Undo once there is something to undo');
  assert.equal(await undo.textContent(), 'Undo');
  // Add: another.
  await p.click('#rc-add');
  assert.equal((await labels(p)).length, start.length + 1);
  // Undo, Undo: back where it began, the preview too; Undo goes, Reset too.
  await undo.click();
  assert.deepEqual(await labels(p), blue);
  await undo.click();
  assert.deepEqual(await labels(p), start);
  assert.equal(await undo.isHidden(), true);
  assert.equal(await p.locator('#rc-reset').isHidden(), true, 'the picture’s own colours again');
  assert.equal(await p.evaluate('document.getElementById("rc-sheet").contains(document.activeElement)'), true, 'the focus stays in the sheet');
  await graded(p);
  assert.equal(meanDiff(before, await read(p, [0, 1])), 0, 'the preview as it was');
  // ⇧⌘Z redoes both, ⌘Z undoes one, from anywhere in the sheet but a text field.
  await p.locator('#rc-bar > .rc-sw').first().focus();
  await p.keyboard.press('Meta+Shift+z');
  assert.deepEqual(await labels(p), blue);
  await p.keyboard.press('Meta+Shift+z');
  assert.equal((await labels(p)).length, start.length + 1);
  await p.keyboard.press('Meta+z');
  assert.deepEqual(await labels(p), blue);
  // In the hex field ⌘Z is the field's own.
  await p.locator('#rc-hex').focus();
  await p.keyboard.press('Meta+z');
  assert.deepEqual(await labels(p), blue, 'the hex field keeps its own undo');
  // A drag of Amount: one step however many inputs it sends.
  const amount = await box(p, '#rc-amount');
  const y = amount.y + amount.height / 2;
  await p.mouse.move(amount.x + amount.width * 0.3, y);
  await p.mouse.down();
  await p.mouse.move(amount.x + amount.width * 0.7, y, { steps: 12 });
  await p.mouse.up();
  const dragged = await labels(p);
  assert.notDeepEqual(dragged, blue, 'the drag moved it');
  await p.keyboard.press('Meta+z');
  assert.deepEqual(await labels(p), blue, 'one step');
  await p.keyboard.press('Meta+Shift+z');
  assert.deepEqual(await labels(p), dragged, 'and back');
  // Closed and opened again: nothing to undo.
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(await undo.isHidden(), true, 'cleared on close');
  assert.deepEqual(problems, []);
});

test('A click on the picture takes its colour there, 5 × 5 of its own pixels: one step', async () => {
  const p = await page('/');
  await archiveSheet(p);
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  await still(p);
  await recordPointer(p);
  const start = await labels(p);
  await p.locator('#rc-bar > .rc-sw').nth(1).click();
  const at = await pointOn(p, [0.31, 0.62]);
  await p.mouse.click(at.x, at.y);
  const hex = await p.locator('#rc-wheel').inputValue();
  const want = await meanAtPointer(p);
  assert.ok(near(hex, want), `the picture's colour there (${hex} for ${want.map(Math.round)})`);
  const now = await labels(p);
  assert.equal(now[1].split(',')[0], hex, 'on the colour picked');
  assert.deepEqual(now.filter((_, i) => i !== 1), start.filter((_, i) => i !== 1), 'the others as they were');
  assert.equal(await p.locator('#rc-reset').isVisible(), true, 'your colours now');
  // Another place: another colour; Undo, Undo: the picture's own again.
  const other = await pointOn(p, [0.8, 0.15]);
  await p.mouse.click(other.x, other.y);
  assert.ok(near(await p.locator('#rc-wheel').inputValue(), await meanAtPointer(p)));
  await p.click('#rc-undo');
  assert.equal((await labels(p))[1].split(',')[0], hex);
  await p.click('#rc-undo');
  assert.deepEqual(await labels(p), start);
  assert.deepEqual(problems, []);
});

test('On the phone a finger shows the colour in the ring and sets it on release; a cancelled touch sets nothing', async () => {
  const p = await page('/', 'phone');
  await archiveSheet(p);
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  await still(p);
  await recordPointer(p);
  const cdp = await ctx!.newCDPSession(p);
  const touch = (type: string, pt?: { x: number; y: number }) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: pt ? [{ x: pt.x, y: pt.y }] : [] });
  const loupe = p.locator('#rc-loupe');
  const ringColour = () => loupe.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--sw'));
  const was = await p.locator('#rc-wheel').inputValue();
  const at = await pointOn(p, [0.5, 0.5]);
  await touch('touchStart', at);
  await frames();
  assert.equal(await loupe.isVisible(), true, 'the ring under the finger');
  const ring = await ringColour();
  const there = await meanAtPointer(p);
  assert.ok(near(ring, there), `the colour there in it (${ring} for ${there.map(Math.round)})`);
  const [ringBox, picBox] = await Promise.all([box(p, '#rc-loupe'), box(p, '#rc-pic')]);
  assert.ok(ringBox.y + ringBox.height < at.y, 'above the finger, not under it');
  assert.ok(Math.abs(ringBox.x + ringBox.width / 2 - at.x) < 1.5 && picBox.width > 0, 'over where it is');
  assert.equal(await p.locator('#rc-wheel').inputValue(), was, 'nothing set while pressed');
  const moved = await pointOn(p, [0.2, 0.3]);
  await touch('touchMove', moved);
  await frames();
  const followed = await meanAtPointer(p);
  assert.ok(near(await ringColour(), followed), 'it follows the finger');
  await touch('touchEnd');
  await frames();
  assert.equal(await loupe.isVisible(), false);
  const set = await p.locator('#rc-wheel').inputValue();
  assert.ok(near(set, followed), `set on release (${set} for ${followed.map(Math.round)})`);
  // Cancelled: nothing.
  await touch('touchStart', at);
  await frames();
  await touch('touchCancel');
  await frames();
  assert.equal(await loupe.isVisible(), false);
  assert.equal(await p.locator('#rc-wheel').inputValue(), set, 'a cancelled touch sets nothing');
  assert.deepEqual(problems, []);
});

test('The session: reopened on the same photo, Strength and Light; after Change the archive’s first; never an import', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  const targetId = await pickTarget(p, sourceId);
  await p.locator('#rc-strength').fill('40');
  await p.locator('#rc-light').click();
  assert.equal(await p.locator('#rc-light').isChecked(), false);
  const session = () => p.evaluate('JSON.parse(localStorage.getItem("recolour.session") || "null")') as Promise<Record<string, unknown> | null>;
  assert.deepEqual(await session(), { photo: targetId, strength: 40, light: false });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  // Opened again: straight on that photo, as you left it.
  const again = p.waitForResponse((r) => r.url().includes(`/api/recolour/source?id=${encodeURIComponent(targetId)}`));
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal((await again).status(), 200);
  await p.waitForSelector('#rc-sheet.has-photo');
  assert.equal(await p.locator('#rc-strength').inputValue(), '40');
  assert.equal(await p.locator('#rc-light').isChecked(), false);
  const whole = await read(p, [0, 1]);
  assert.ok(whole && whole.lit > 0.5, 'drawn');
  // And after the page is loaded again.
  await p.goto(`${ORIGIN}/`, { waitUntil: 'load', timeout: 60_000 });
  await p.waitForTimeout(1200);
  await p.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  await archiveSheet(p);
  await p.waitForSelector('#rc-sheet.has-photo');
  assert.equal(await p.locator('#rc-strength').inputValue(), '40');
  // Change forgets the photo, not Strength.
  await toChange(p);
  assert.deepEqual(await session(), { strength: 40, light: false });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  // Opened again with nothing kept: the archive's first photo, as the first time.
  const first = await firstPhoto(p);
  const fresh = p.waitForResponse((r) => r.url().includes('/api/recolour/source?'));
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(new URL((await fresh).url()).searchParams.get('id'), first.id, 'the photo forgotten not brought back: the first');
  await landed(p);
  assert.equal(await p.locator('#rc-strength').inputValue(), '40');
  // An import is never kept.
  await toChange(p);
  const jpg = fs.readdirSync(path.join(DATA, 'Inspiration')).find((n) => /\.jpe?g$/i.test(n));
  assert.ok(jpg);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rc-import')]);
  await chooser.setFiles(path.join(DATA, 'Inspiration', jpg));
  await p.waitForSelector('#rc-sheet.has-photo', { timeout: 60_000 });
  assert.equal((await session())?.photo, undefined);
  const forgot = p.waitForResponse((r) => r.url().endsWith('/api/recolour/forget'));
  await p.keyboard.press('Escape');
  await forgot;
  const back = p.waitForResponse((r) => r.url().includes('/api/recolour/source?'));
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(new URL((await back).url()).searchParams.get('id'), first.id, 'the import not brought back');
  await landed(p);
  assert.deepEqual(problems, []);
  sameFiles();
});

/** The animations on the preview canvas as a photo lands (the sheet's is-developing), recorded from now. */
const recordArrival = (p: Page) => p.evaluate(`(() => {
  window.__arrival = [];
  new MutationObserver(() => {
    const c = document.querySelector('.rc-canvas');
    if (!c || !document.getElementById('rc-sheet').classList.contains('is-developing')) return;
    for (const a of c.getAnimations()) window.__arrival.push(a.animationName + ' ' + a.effect.getTiming().duration);
  }).observe(document.getElementById('rc-sheet'), { attributes: true, attributeFilter: ['class'] });
})()`);
const arrival = (p: Page) => p.evaluate('[...new Set(window.__arrival)].sort()') as Promise<string[]>;

test('Change: your archive as a contact sheet, prints at their own shapes; a tap or Enter chooses one as the picker does, and it develops', async () => {
  const p = await page('/');
  await archiveSheet(p);
  await toChange(p);
  const items = p.locator('#rc-contact > .rc-contact-item');
  // The picker's list and thumbnails: every archive photo in the Archive's order, its smallest thumbnail, at its own shape.
  const want = await p.evaluate(`[...document.querySelectorAll('.archive .frame')].sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank))
    .map((f) => ({ id: f.dataset.id, thumb: (f.dataset.set || '').split(' ')[0], ar: (1 / Number(f.dataset.ratio)).toFixed(3) }))`);
  const got = await items.evaluateAll((b) => b.map((x) => ({
    id: (x as HTMLElement).dataset.id, thumb: x.querySelector('img')?.getAttribute('src'), ar: Number((x as HTMLElement).style.getPropertyValue('--ar')).toFixed(3),
  })));
  assert.deepEqual(got, want);
  assert.equal(await items.first().getAttribute('aria-label'), await p.locator(`.archive .frame[data-id="${got[0].id}"]`).getAttribute('aria-label'));
  // Rows about 150 px tall, each row's prints filling it; inside the stage, scrolling there.
  const rows = await items.evaluateAll((b) => b.map((x) => { const r = x.getBoundingClientRect(); return [r.y, r.height, r.x + r.width]; }));
  assert.ok(rows.every(([, h]) => Math.abs(h - 150) < 1), 'rows 150 px tall');
  const [list, stage] = await Promise.all([box(p, '#rc-contact'), box(p, '.rc-stage')]);
  const inner = await p.evaluate('(() => { const c = document.getElementById("rc-contact"); return c.getBoundingClientRect().x + c.clientWidth; })()') as number;
  const firstRow = rows.filter(([y]) => Math.abs(y - rows[0][0]) < 1);
  assert.ok(firstRow.length > 1 && Math.abs(firstRow[firstRow.length - 1][2] - inner) < 1.5, 'a row fills the width');
  assert.ok(list.y + list.height <= stage.y + stage.height + 0.5, 'inside the stage');
  assert.equal(await p.evaluate('(() => { const c = document.getElementById("rc-contact"); return c.scrollHeight > c.clientHeight && getComputedStyle(c).overflowY === "auto"; })()'), true, 'scrolling there');

  // A tap chooses it, kept as the picker's pick is; the focus on Change; it develops as it lands.
  await recordArrival(p);
  const pick = got[3].id!;
  const source = p.waitForResponse((r) => r.url().includes(`/api/recolour/source?id=${encodeURIComponent(pick)}`));
  await items.nth(3).click();
  assert.equal((await source).status(), 200);
  await landed(p);
  assert.equal(await p.evaluate('JSON.parse(localStorage.getItem("recolour.session") || "{}").photo'), pick);
  await p.waitForFunction('document.activeElement?.id === "rc-change"');
  assert.deepEqual(await arrival(p), ['rcDevelop 320', 'rcFade 280'], 'the Archive’s develop, its timing');
  // Enter on another chooses that one; with Reduce Motion it fades in, no more.
  await p.emulateMedia({ reducedMotion: 'reduce' });
  await toChange(p);
  await recordArrival(p);
  const next = got[5].id!;
  const again = p.waitForResponse((r) => r.url().includes(`/api/recolour/source?id=${encodeURIComponent(next)}`));
  await items.nth(5).focus();
  await p.keyboard.press('Enter');
  assert.equal((await again).status(), 200);
  await landed(p);
  assert.deepEqual(await arrival(p), ['rcFade 120'], 'a plain fade');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('On the phone the contact sheet’s rows are 96 px, scrolling inside the stage', async () => {
  const p = await page('/', 'phone');
  await archiveSheet(p);
  await p.locator('#rc-change').scrollIntoViewIfNeeded();
  await toChange(p);
  const one = await box(p, '#rc-contact > .rc-contact-item:first-child');
  assert.ok(Math.abs(one.height - 96) < 1, `96 px rows (${one.height})`);
  assert.equal(await p.evaluate('(() => { const c = document.getElementById("rc-contact"); return c.scrollHeight > c.clientHeight && getComputedStyle(c).overflowY === "auto"; })()'), true, 'scrolling there');
  assert.equal(await p.evaluate('(() => { const s = document.getElementById("rc-sheet"); return s.scrollWidth <= s.clientWidth; })()'), true, 'no sideways scroll');
  assert.deepEqual(problems, []);
});

/** "#rrggbb" of a computed "rgb(r, g, b)". */
const hexOf = (rgb: string) => `#${(rgb.match(/\d+/g) ?? []).slice(0, 3).map((v) => Number(v).toString(16).padStart(2, '0')).join('')}`;

test('The ground takes the working colours (none from a fleck): the stage on its base, the panel a step darker, no hairline; again after an edit and Undo; the band a 72 px surface saying its hexes', async () => {
  const p = await page('/');
  await archiveSheet(p);
  const ground = () => p.evaluate(`(() => {
    const s = document.getElementById('rc-sheet');
    const panel = getComputedStyle(document.querySelector('.rc-panel'));
    const v = (el, n) => el.style.getPropertyValue(n);
    return {
      tinted: 'tinted' in s.dataset, base: v(s, '--tint-base'), press: v(s, '--tint-press'),
      lr: v(document.getElementById('rc-lr'), '--tint-base'), lut: v(document.getElementById('rc-lut'), '--tint-base'),
      stage: getComputedStyle(s).backgroundColor, panel: panel.backgroundColor, line: panel.borderLeftWidth + ' ' + panel.boxShadow,
      head: getComputedStyle(document.querySelector('.rc-head')).borderBottomWidth, fade: getComputedStyle(s).transitionDuration,
    };
  })()`) as Promise<Record<string, string | boolean>>;
  // Colours whose only vivid one is a small share leave the ground the app's own.
  const shares = await p.locator('#rc-bar > .rc-sw').evaluateAll((els) => els.map((el) => {
    const m = getComputedStyle(el).backgroundColor.match(/\d+/g) ?? [];
    const [r, g, b] = m.slice(0, 3).map(Number);
    return { vivid: Math.max(r, g, b) - Math.min(r, g, b) > 60, w: el.getBoundingClientRect().width };
  }));
  const whole = shares.reduce((n, x) => n + x.w, 0);
  if (shares.every((x) => !x.vivid || x.w / whole < 0.08)) assert.equal((await ground()).tinted, false, 'no ground from a fleck');
  // The biggest colour made a vivid red: the ground takes it.
  await p.locator('#rc-bar > .rc-sw').first().click();
  await p.fill('#rc-hex', '#c8341c');
  // Past the ground's 420 ms change, so the computed colours are the tint's own.
  await p.waitForTimeout(600);
  const g0 = await ground();
  assert.ok(g0.tinted && /^#[0-9a-f]{6}$/.test(String(g0.base)), `tinted (${g0.base})`);
  assert.equal(hexOf(String(g0.stage)), g0.base, 'the stage on its base');
  assert.equal(hexOf(String(g0.panel)), g0.press, 'the panel on its press');
  assert.equal(g0.line, '0px none', 'no hairline between');
  assert.equal(g0.head, '0px', 'no hairline under the head');
  assert.equal(g0.fade, '0.42s');
  assert.deepEqual([g0.lr, g0.lut], [g0.base, g0.base], 'Lightroom and LUT on it too');
  // White text reads on it.
  assert.ok(contrast('#ffffff', String(g0.base)) >= 12);
  // An edit: a vivid blue now the most colourful, the ground follows; Undo puts it back.
  await p.fill('#rc-hex', '#1f4fd8');
  const g1 = await ground();
  assert.notEqual(g1.base, g0.base, 'the ground follows the colours');
  const [r, , b] = [1, 3, 5].map((i) => parseInt(String(g1.base).slice(i, i + 2), 16));
  assert.ok(b > r, `in the blue's hue (${g1.base})`);
  await p.click('#rc-undo');
  assert.equal((await ground()).base, g0.base, 'and back with Undo');

  // The band: one surface 72 px tall, no gaps, each colour 56 px or more saying its hex in black or white, whichever reads.
  const bar = await box(p, '#rc-bar');
  assert.ok(Math.abs(bar.height - 72) < 0.5, `72 px (${bar.height})`);
  const sws = await p.locator('#rc-bar > .rc-sw').evaluateAll((els) => els.map((el) => {
    const r = el.getBoundingClientRect();
    const say = el.querySelector('.rc-sw-hex') as HTMLElement;
    return {
      x: r.x, w: r.width, hex: (el.getAttribute('aria-label') ?? '').split(',')[0],
      shown: say.checkVisibility(), text: say.textContent, ink: getComputedStyle(say).color, face: getComputedStyle(say).fontFamily,
    };
  }));
  sws.forEach((sw, i) => {
    if (i) assert.ok(Math.abs(sw.x - (sws[i - 1].x + sws[i - 1].w)) < 0.5, 'no gap');
    assert.equal(sw.shown, sw.w >= 56, `hex shown only with room (${sw.w} px)`);
    if (!sw.shown) return;
    assert.equal(sw.text, sw.hex);
    assert.ok(contrast(sw.hex, hexOf(sw.ink)) >= 4.5, `${sw.hex} reads (${hexOf(sw.ink)})`);
  });
  assert.ok(sws.some((sw) => sw.shown), 'one at least with room');
  assert.match(sws[0].face, /JetBrains Mono/, 'in the data face');
  assert.deepEqual(problems, []);
});

test('Instruments: Amount’s value over the picture, Strength’s and Lightroom’s and the LUT’s over the photo, while held', async () => {
  const p = await page('/');
  await archiveSheet(p);
  await still(p);
  /** Held part way along a drag: the readout over `boxSel`, its words; then let go. */
  const hold = async (sel: string, boxSel: string) => {
    const b = await box(p, sel);
    const y = b.y + b.height / 2;
    await p.mouse.move(b.x + b.width * 0.3, y);
    await p.mouse.down();
    await p.mouse.move(b.x + b.width * 0.6, y, { steps: 6 });
    const on = await p.evaluate(`(() => {
      const r = document.querySelector(${JSON.stringify(`${boxSel} > .instrument-readout.on`)});
      return r ? [r.querySelector('.instrument-value').textContent, r.querySelector('.instrument-label').textContent] : null;
    })()`) as [string, string] | null;
    await p.mouse.up();
    return on;
  };
  const amount = await hold('#rc-amount', '#rc-pic');
  assert.deepEqual(amount, [`${await p.locator('#rc-amount').inputValue()}%`, 'Amount'], 'over the picture, in percent');
  assert.equal(await p.locator('#rc-amount-say').isVisible(), true, 'its value beside it stays');
  assert.deepEqual(await hold('#rc-strength', '#rc-frame'), [`${await p.locator('#rc-strength').inputValue()}%`, 'Strength']);
  await openCard(p, 'rc-lr');
  assert.deepEqual(await hold('#rc-lr-strength', '#rc-frame'), [`${await p.locator('#rc-lr-strength').inputValue()}%`, 'Strength']);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lr', { state: 'hidden' });
  await openCard(p, 'rc-lut');
  await p.waitForFunction('document.getElementById("rc-lut").getAnimations({ subtree: true }).every((a) => a.playState !== "running")');
  assert.deepEqual(await hold('#rc-lut-strength', '#rc-frame'), [`${await p.locator('#rc-lut-strength').inputValue()}%`, 'Strength']);
  assert.deepEqual(problems, []);
});

test('From Inspiration: your photo under each picture’s colours; a tap uses them and its picture; Undo goes back', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  const boards = await boardsOn(p);
  assert.ok(boards.length > 1, 'the throwaway board has pictures with colours');
  await toChange(p);
  assert.equal(await p.locator('#rc-strip').isHidden(), true, 'none without a photo');
  const targetId = await pickTarget(p, sourceId);
  const strip = p.locator('#rc-strip');
  await strip.waitFor({ state: 'visible' });
  // Under your photo, on the stage.
  const [mine, row] = await Promise.all([box(p, '.rc-mine'), box(p, '#rc-strip')]);
  assert.ok(row.y >= mine.y + mine.height - 1, 'under your photo');
  assert.equal(await p.locator('#rc-strip-k').evaluate((h) => h.firstChild?.textContent), 'From Inspiration');
  assert.equal(await p.locator('#rc-strip-count').textContent(), String(boards.length));
  const tiles = p.locator('#rc-strip-list > li > button.rc-tile');
  assert.equal(await tiles.count(), boards.length);
  const first = tiles.first();
  assert.equal(await first.getAttribute('type'), 'button');
  assert.equal(await first.getAttribute('aria-label'), boards[0].name);
  assert.equal(await first.locator('.rc-tile-band > i').count(), readSwatches(boards[0].swatches).length, 'its band, a colour each');
  const ar = await p.locator('#rc-mine').evaluate((f) => Number((f as HTMLElement).style.getPropertyValue('--ar')));
  assert.equal(await first.locator('.rc-tile-print').evaluate((s) => Number((s as HTMLElement).style.getPropertyValue('--ar'))), ar, 'in your photo’s shape');
  const print = await box(p, '#rc-strip-list > li:first-child .rc-tile-print');
  assert.ok(Math.abs(print.height - 64) < 1, `64 px tall (${print.height})`);
  // Drawn as they come into view: your photo, graded under each picture's colours.
  await p.waitForFunction(`(${TILE})(0) && (${TILE})(1)`, undefined, { timeout: 30_000 });
  const [t0, t1] = await Promise.all([tile(p, 0), tile(p, 1)]);
  assert.ok(t0 && t0.lit > 0.5, `drawn (${t0?.lit})`);
  assert.ok(t0 && t0.height <= 128 && t0.height >= 64, `about 128 px tall (${t0?.height})`);
  assert.ok(t0 && t1 && t0.levels.length === t1.levels.length, 'the same photo');
  let gap = 0;
  for (let i = 0; i < t0!.levels.length; i++) gap += Math.abs(t0!.levels[i] - t1!.levels[i]);
  assert.ok(gap / t0!.levels.length > 1, `in different colours (${gap / t0!.levels.length})`);
  assert.equal(await p.locator('.rc-tile[aria-pressed="true"]').count(), 0, 'an archive photo’s colours are no board’s');

  // A tap: that picture's colours, and the picture in the panel.
  const was = { labels: await labels(p), src: await p.locator('#rc-source').getAttribute('src'), sub: await p.locator('#rc-sub').textContent() };
  await graded(p);
  const before = await read(p, [0, 1]);
  const b = boards[1];
  await tiles.nth(1).click();
  assert.deepEqual((await labels(p)).map((l) => l.split(',')[0]), readSwatches(b.swatches).map((s) => s.hex));
  assert.equal(await p.locator('#rc-source').getAttribute('src'), b.thumb);
  assert.equal(await p.locator('#rc-source-fig').evaluate((f) => Number((f as HTMLElement).style.getPropertyValue('--ar'))), b.ar);
  assert.equal(await tiles.nth(1).getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('.rc-tile[aria-pressed="true"]').count(), 1);
  const file = (await p.locator(`.archive .frame[data-id="${targetId}"]`).getAttribute('data-file')) ?? '';
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle(file, b.name));
  assert.equal(await p.locator('#rc-reset').isHidden(), true, 'its own colours, nothing to reset');
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  await graded(p);
  assert.ok(meanDiff(before, await read(p, [0, 1])) > 1, 'the preview in its colours');
  // Changed, Reset gives that picture's colours back.
  await p.locator('#rc-bar > .rc-sw').first().click();
  await p.fill('#rc-hex', '#aa3322');
  assert.equal(await tiles.nth(1).getAttribute('aria-pressed'), 'false');
  await p.click('#rc-reset');
  assert.deepEqual((await labels(p)).map((l) => l.split(',')[0]), readSwatches(b.swatches).map((s) => s.hex));
  // Undo, three times: the picture's colours, and the viewer's picture, as they were.
  for (let i = 0; i < 3; i++) await p.click('#rc-undo');
  assert.deepEqual(await labels(p), was.labels);
  assert.equal(await p.locator('#rc-source').getAttribute('src'), was.src);
  assert.equal(await p.locator('#rc-sub').textContent(), was.sub);
  assert.equal(await p.locator('.rc-tile[aria-pressed="true"]').count(), 0);
  assert.equal(await p.locator('#rc-undo').isHidden(), true);
  assert.deepEqual(problems, []);
});

test('From Inspiration on the board: opened from a picture, its tile is the one marked', async () => {
  const p = await page('/inspiration');
  const frame = p.locator('.insp-frame[data-swatches*="#"]').first();
  const id = await frame.getAttribute('data-id');
  await frame.locator('img.photo').click();
  await p.waitForSelector('#lb.show');
  await p.click('#lb-info');
  await p.click('#lb-bar .lb-recolour');
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await pickTarget(p, '');
  await p.locator('#rc-strip').waitFor({ state: 'visible' });
  const boards = await boardsOn(p);
  const at = boards.findIndex((b) => b.id === id);
  assert.ok(at >= 0, 'the picture is on the strip');
  assert.equal(await p.locator('#rc-strip-list > li').nth(at).locator('.rc-tile').getAttribute('aria-pressed'), 'true');
  assert.equal(await p.locator('.rc-tile[aria-pressed="true"]').count(), 1);
  assert.deepEqual(problems, []);
});

test('Light off: the photo keeps its own light, in the preview, the strip and what Save and Lightroom send', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  await pickTarget(p, sourceId);
  const light = p.locator('#rc-light');
  assert.equal(await light.isChecked(), true, 'on to start with: the board’s light');
  await graded(p);
  await p.waitForFunction(`(${TILE})(0)`, undefined, { timeout: 30_000 });
  const on = await read(p, [0, 1]);
  const tileOn = await tile(p, 0);
  await light.click();
  await graded(p);
  assert.ok(meanDiff(on, await read(p, [0, 1])) > 0.2, 'the preview changes');
  await p.waitForFunction(`(() => { const t = (${TILE})(0); return t && t.levels.join() !== ${JSON.stringify(tileOn!.levels.join())}; })()`, undefined, { timeout: 30_000 });
  // Save sends it.
  const sent = sentTo(p, '/api/recolour/image');
  await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-image')]);
  assert.equal((await sent).ownLight, true);
  // So does Lightroom's word.
  const dry = sentTo(p, '/api/recolour/preset');
  await openCard(p, 'rc-lr');
  const asked = await dry;
  assert.equal(asked.dry, true);
  assert.equal(asked.ownLight, true);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lr', { state: 'hidden' });
  // On again: the board's light, nothing sent for it.
  await light.click();
  await graded(p);
  assert.equal(meanDiff(on, await read(p, [0, 1])), 0, 'the preview as it was');
  await p.waitForTimeout(650);
  const sentOn = sentTo(p, '/api/recolour/image');
  await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-image')]);
  assert.equal((await sentOn).ownLight, undefined);
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Lightroom: its card over the sheet; the word before Download and again after a change; Sliders or Profile, kept', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  await pickTarget(p, sourceId);
  const asked: Record<string, unknown>[] = [];
  p.on('request', (r) => { if (r.url().endsWith('/api/recolour/preset')) asked.push(JSON.parse(r.postData() ?? '{}')); });
  const downloads: string[] = [];
  p.on('download', (d) => downloads.push(d.suggestedFilename()));
  await openCard(p, 'rc-lr');
  assert.equal(await p.locator('#rc-lr-title').textContent(), 'Lightroom');
  assert.equal(await p.locator('#rc-lr-close.lb-close').getAttribute('aria-label'), 'Close');
  await p.waitForFunction('document.getElementById("rc-sheet").inert === true');
  const card = await box(p, '#rc-lr .rc-card');
  assert.equal(await p.evaluate(`document.elementFromPoint(${card.x + card.width / 2}, ${card.y + card.height / 2})?.closest('#rc-lr') !== null`), true, 'drawn on top');
  assert.deepEqual(await p.locator('#rc-lr .rc-card-k').allTextContents(), ['As', 'Strength']);
  assert.deepEqual(await p.locator('#rc-lr-as button').allTextContents(), ['Sliders', 'Profile']);
  assert.equal(await p.locator('#rc-lr-as button[aria-pressed="true"]').textContent(), 'Sliders');
  assert.equal(await p.locator('#rc-lr-strength').inputValue(), await p.locator('#rc-strength').inputValue(), 'Strength the sheet’s');
  // The word, before anything is downloaded.
  const word = p.locator('#rc-lr-word');
  await p.waitForFunction('document.getElementById("rc-lr-word").textContent', undefined, { timeout: 60_000 });
  assert.match(await word.textContent() ?? '', /^(Same grade|Near it)$/);
  assert.deepEqual(downloads, [], 'nothing downloaded');
  assert.equal(asked[0]?.dry, true);
  assert.equal(asked[0]?.kind, 'sliders');
  assert.equal(asked[0]?.strength, 0.75);
  assert.equal((asked[0]?.bias as number[] | undefined)?.length, parseSwatches(String(asked[0]?.swatches)).length, 'the preview’s own grade');
  // A change: the word goes, and comes back for the new Strength.
  await p.locator('#rc-lr-strength').fill('30');
  assert.equal(await word.textContent(), '');
  await p.waitForFunction('document.getElementById("rc-lr-word").textContent', undefined, { timeout: 60_000 });
  assert.match(await word.textContent() ?? '', /^(Same grade|Near it)$/);
  assert.equal(asked[asked.length - 1].strength, 0.3);
  assert.equal(await p.locator('#rc-strength').inputValue(), '75', 'the sheet’s own Strength stays');
  // Download: the .xmp, the word as it was.
  const [xmp] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-lr-download')]);
  assert.match(xmp.suggestedFilename(), /^.+ recoloured\.xmp$/);
  assert.match(fs.readFileSync(await xmp.path(), 'utf8'), /<x:xmpmeta/);
  assert.equal(asked[asked.length - 1].dry, undefined, 'the file, not a dry run');
  assert.match(await word.textContent() ?? '', /^(Same grade|Near it)$/);
  // Profile: nothing to fit, no word; kept in this browser.
  const n = asked.length;
  await p.click('#rc-lr-as button[data-v="profile"]');
  assert.equal(await p.locator('#rc-lr-as button[aria-pressed="true"]').textContent(), 'Profile');
  await p.waitForFunction(`document.querySelectorAll('#rc-lr-as button[aria-pressed="true"]').length === 1`);
  await p.waitForTimeout(800);
  assert.ok(asked.slice(n).some((b) => b.kind === 'profile' && b.dry === true), 'asked as a profile');
  assert.equal(await word.textContent(), '');
  assert.deepEqual(await p.evaluate('JSON.parse(localStorage.getItem("recolour.lr"))'), { as: 'profile' });
  const [profile] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-lr-download')]);
  assert.match(profile.suggestedFilename(), /^.+ recoloured profile\.xmp$/);
  // Escape closes it alone; the focus goes back to Lightroom.
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lr', { state: 'hidden' });
  assert.equal(await p.locator('#rc-sheet').isVisible(), true);
  await p.waitForFunction('document.activeElement?.id === "rc-lr-open"');
  assert.equal(await p.evaluate('document.getElementById("rc-sheet").inert'), false);
  // Opened again: Profile, as left; Strength the sheet's again; a press on the scrim closes it.
  await openCard(p, 'rc-lr');
  assert.equal(await p.locator('#rc-lr-as button[aria-pressed="true"]').textContent(), 'Profile');
  assert.equal(await p.locator('#rc-lr-strength').inputValue(), '75');
  await p.mouse.click(Math.max(4, card.x / 2), Math.max(4, card.y / 2));
  await p.waitForSelector('#rc-lr', { state: 'hidden' });
  // The viewer's keys stay with the viewer while it is open.
  const photo = await p.locator('#lb-img').getAttribute('data-id');
  await openCard(p, 'rc-lr');
  await p.locator('#rc-lr-strength').focus();
  for (const key of ['ArrowRight', 'ArrowLeft', 'i']) await p.keyboard.press(key);
  assert.equal(await p.locator('#lb-img').getAttribute('data-id'), photo);
  // Closing Recolour takes it with it.
  await p.evaluate('document.getElementById("rc-close").click()');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#rc-lr').isHidden(), true);
  assert.deepEqual(problems, []);
  sameFiles();
});

test('A colour dragged holds the page for no task over 50 ms: the grade is made in the worker', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  await pickTarget(p, sourceId);
  await graded(p);
  await p.waitForFunction(`(${TILE})(0)`, undefined, { timeout: 30_000 });
  await p.waitForTimeout(500);
  assert.equal(await p.evaluate('PerformanceObserver.supportedEntryTypes.includes("longtask")'), true);
  await p.evaluate(`(() => {
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push(Math.round(e.duration)); }).observe({ type: 'longtask' });
  })()`);
  const before = await read(p, [0, 1]);
  // The colour well, as its panel sends it: an input a frame for about two thirds of a second, then its change.
  const hexes = Array.from({ length: 40 }, (_, i) => {
    const t = i / 39;
    return `#${[0.2 + 0.7 * t, 0.5, 0.9 - 0.7 * t].map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
  });
  await p.locator('#rc-bar > .rc-sw').first().click();
  await p.evaluate(`(async () => {
    const w = document.getElementById('rc-wheel');
    for (const hex of ${JSON.stringify(hexes)}) {
      w.value = hex;
      w.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 16));
    }
    w.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  // And Amount, dragged with the mouse.
  const amount = await box(p, '#rc-amount');
  const y = amount.y + amount.height / 2;
  await p.mouse.move(amount.x + amount.width * 0.2, y);
  await p.mouse.down();
  await p.mouse.move(amount.x + amount.width * 0.8, y, { steps: 30 });
  await p.mouse.up();
  await graded(p);
  await p.waitForTimeout(300);
  const long = await p.evaluate('window.__long') as number[];
  assert.deepEqual(long.filter((d) => d > 50), [], `long tasks: ${long.join(', ') || 'none'}`);
  assert.equal((await labels(p))[0].split(',')[0], hexes[hexes.length - 1], 'the last colour of the drag');
  assert.ok(meanDiff(before, await read(p, [0, 1])) > 1, 'the preview followed');
  // Each drag is one step.
  await p.click('#rc-undo');
  await p.click('#rc-undo');
  assert.equal(await p.locator('#rc-undo').isHidden(), true, 'two steps, two drags');
  assert.deepEqual(problems, []);
});

test('The preview shader agrees with lookup (table.ts) within 2 levels', async () => {
  const p = await page('/');
  const worst = await p.evaluate(`(async () => {
    const { RecolourPreview } = await import('/src/lib/recolour/preview-gl.ts');
    const { bakeTable, lookup } = await import('/src/lib/recolour/table.ts');
    const { makeGrade, parseSwatches } = await import('/src/lib/recolour/grade.ts');
    const table = bakeTable(makeGrade(parseSwatches('#c0392b:0.35,#2e86c1:0.3,#f4d03f:0.15,#27ae60:0.1,#7f8c8d:0.1')), 0.8);
    // Known colours: a grey ramp, then a spread over the cube.
    const W = 32, H = 32;
    const src = document.createElement('canvas');
    src.width = W; src.height = H;
    const g = src.getContext('2d');
    const img = g.createImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const grey = i < W ? Math.round(i * 255 / (W - 1)) : -1;
      img.data[i * 4] = grey >= 0 ? grey : (i * 97) % 256;
      img.data[i * 4 + 1] = grey >= 0 ? grey : (i * 53 + 31) % 256;
      img.data[i * 4 + 2] = grey >= 0 ? grey : (i * 151 + 7) % 256;
      img.data[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const gl = document.createElement('canvas');
    const preview = new RecolourPreview(gl);
    preview.setImage(src);
    preview.setTable(table);
    preview.setWipe(null);
    preview.render();
    const out = preview.pixels();
    preview.destroy();
    const want = new Float64Array(3);
    let worst = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // pixels() is bottom row first.
      const o = ((H - 1 - y) * W + x) * 4;
      lookup(table, img.data[i] / 255, img.data[i + 1] / 255, img.data[i + 2] / 255, want);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(out[o + c] - want[c] * 255));
    }
    return worst;
  })()`) as number;
  assert.ok(worst <= 2, `worst ${worst.toFixed(2)} levels of 255`);
  assert.deepEqual(problems, []);
});
