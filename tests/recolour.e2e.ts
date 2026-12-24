/**
 * Recolour (#227): a viewer's colour bar on another photo. The Archive's ⓘ →
 * Recolour → the empty frame → From your archive → preview → hold → Before /
 * after → Strength → Save and Download preset → Change; the picture whose
 * colours they are, beside it; the picker's keys kept from the viewer; a Save
 * closed before its answer; the Inspiration viewer's ⓘ and bar; an import that
 * leaves nothing behind; a RAW named .jpeg previewed at full size, not its
 * thumbnail; and the preview shader against `lookup` (table.ts).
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

/** The Archive's most colourful photo in its viewer, and Recolour opened from its bar. */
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
  return sourceId;
}
/** Another colourful photo, picked in "From your archive", and drawn. */
async function pickTarget(p: Page, sourceId: string) {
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
}
const box = async (p: Page, selector: string) => {
  const b = await p.locator(selector).boundingBox();
  assert.ok(b, `${selector} is laid out`);
  return b;
};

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

test('Archive: ⓘ, Recolour, the empty frame, From your archive, the preview, hold, Before / after, Strength, Save, Download preset, Change', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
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

  // The empty frame: crop marks and the two ways, the rest there but off.
  await p.locator('#rc-empty').waitFor({ state: 'visible' });
  assert.equal(await p.locator('#rc-empty.cropmarks #rc-archive').textContent(), 'From your archive');
  assert.equal(await p.locator('#rc-empty.cropmarks #rc-import').textContent(), 'Import');
  for (const id of ['rc-strength', 'rc-wipe', 'rc-image', 'rc-preset']) assert.equal(await p.locator(`#${id}`).isDisabled(), true, `${id} waits for a photo`);
  assert.equal(await p.locator('#rc-image').textContent(), 'Save');
  assert.equal(await p.locator('#rc-preset').textContent(), 'Download preset');
  const controlsThen = await box(p, '.rc-controls');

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
  assert.deepEqual(await box(p, '.rc-controls'), controlsThen, 'no layout jump');
  for (const id of ['rc-strength', 'rc-wipe', 'rc-image', 'rc-preset']) assert.equal(await p.locator(`#${id}`).isEnabled(), true);
  const whole = await read(p, [0, 1]);
  assert.ok(whole && whole.lit > 0.5, `the preview draws (${whole?.lit})`);
  // Its caption under it, Change in it; nothing on the photo.
  const [canvas, cap] = await Promise.all([box(p, '.rc-canvas'), box(p, '.rc-mine .rc-cap')]);
  assert.ok(cap.y >= canvas.y + canvas.height - 1, 'the caption under the photo');
  assert.match(await p.locator('.rc-mine .rc-cap').textContent() ?? '', /^\s*Yours, recoloured\s*·\s*Change\s*Hold for the original\s*$/);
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
  const bare = makeGrade(parseSwatches(body.swatches)).light;
  assert.ok(body.light.some((v: number, i: number) => Math.abs(v - bare[i]) > 0.01), 'made from the photo, not the colours alone');
  assert.match(image.suggestedFilename(), /^.+ recoloured\.jpg$/);
  const jpeg = fs.readFileSync(await image.path());
  assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
  // Download preset: the .xmp, and how close it gets after the button.
  const [preset] = await Promise.all([p.waitForEvent('download', { timeout: 120_000 }), p.click('#rc-preset')]);
  assert.match(preset.suggestedFilename(), /^.+ recoloured\.xmp$/);
  assert.match(fs.readFileSync(await preset.path(), 'utf8'), /<x:xmpmeta/);
  await p.waitForFunction('document.getElementById("rc-word")?.textContent');
  assert.match(await p.locator('#rc-word').textContent() ?? '', /^(Same grade|Near it)$/);
  assert.equal(await p.locator('#rc-preset').textContent(), 'Download preset', 'not inside the button');
  // A change to Strength clears it.
  await p.locator('#rc-strength').fill('40');
  assert.equal(await p.locator('#rc-word').textContent(), '');

  // Change: back to the empty frame.
  await p.click('#rc-change');
  await p.locator('#rc-empty').waitFor({ state: 'visible' });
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

  await recolour.click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.ok(await stacked(p, 'lb'), 'over the viewer, under the picker');
  assert.equal(await p.locator('#rc-archive').textContent(), 'From your archive');
  assert.equal(await p.locator('#rc-import').textContent(), 'Import');
  // The board picture itself, beside your frame, its bar under it.
  const viewerSrc = await p.locator('#lb-img').evaluate((i) => (i as HTMLImageElement).currentSrc);
  assert.equal(await p.locator('#rc-source').getAttribute('src'), viewerSrc);
  await p.waitForFunction('document.getElementById("rc-source").naturalWidth > 0');
  assert.equal(await p.locator('#rc-bar > .rc-sw').count(), swatches.split(',').length);
  // Its title, from the picture's file name, or none at all.
  const name = (await recolour.getAttribute('data-name')) ?? '';
  const sub = recolourTitle(null, name);
  assert.equal(await p.locator('#rc-sub').isVisible(), Boolean(sub));
  if (sub) assert.equal(await p.locator('#rc-sub').textContent(), sub);
  // The picker works here too, built from the archive's photos.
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
  await p.click('.ph-actions [data-rc-own]');
  await p.waitForSelector('#rc-sheet.is-own:not([hidden])');
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle(null, '', true));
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
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle(null, name, true));
  assert.equal(await p.locator('#rc-reset').isVisible(), true);
  assert.equal(await p.locator('#rc-source').isVisible(), true, 'the picture stays');
  await p.click('#rc-reset');
  assert.deepEqual(await labels(), then, 'the picture’s colours back');
  assert.equal(await p.locator('#rc-reset').isHidden(), true);
  const sub = recolourTitle(null, name);
  assert.equal(await p.locator('#rc-sub').textContent(), sub);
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
