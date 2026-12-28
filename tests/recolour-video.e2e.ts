/**
 * Recolour's LUT and clips (#228): LUT in the sheet's footer opens its own
 * small sheet (Footage, Gamut, Size, For, Strength, Download, the Resolve
 * steps); the .cube is made in the browser (lib/recolour/footage.ts). With
 * your frame empty, with a photo from your archive at Strength None, and with
 * an imported clip (a frame at a time, a scrubber under it, the LUT the same
 * whichever frame is shown). A file that isn't a clip, and the keys.
 *
 * Against a throwaway server only. Every write to /api but Recolour's own is
 * answered here, so opening photos writes nothing; the data folder's files are
 * listed before and after. The clip is made with ffmpeg in a temp folder.
 *
 *   E2E_ORIGIN=https://localhost:4490 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/recolour-video.e2e.ts
 *
 * E2E_SHOTS=<folder> also takes the LUT sheet and a clip at phone, iPad and desk.
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import { DATA, launch, ORIGIN, SIZES } from './r13';
import { recolourTitle } from '../src/lib/match/names';
import { bakeLut, lutName, type FootageSpace } from '../src/lib/recolour/footage';
import { fromCube } from '../src/lib/recolour/table';

/** Where the Mac keeps an import, a clip's too, until the sheet closes (lib/recolour/imports.ts). */
const IMPORTS = path.join(os.tmpdir(), 'colour-archive-recolour');

let browser: Browser;
let ctx: BrowserContext | null = null;
let problems: string[] = [];
let filesBefore: string[] = [];
let temp = '';
let clipPath = '';
/** Every clip imported, so a test that fails before closing the sheet leaves none behind. */
const tokens: string[] = [];

function listFiles(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const at = path.join(dir, d.name);
    return d.isDirectory() ? listFiles(at, base) : [path.relative(base, at)];
  }).sort();
}
function sameFiles() {
  assert.deepEqual(listFiles(DATA), filesBefore, 'the data folder holds the same files as before');
}
const listImports = () => (fs.existsSync(IMPORTS) ? fs.readdirSync(IMPORTS).sort() : []);

/**
 * Two seconds of a moving test card, 10-bit 4:2:2 full range, with Sony's
 * S-Log3 / S-Gamut3.Cine marks in a top-level `free` box at the end.
 */
function makeClip(dir: string): string {
  const mp4 = path.join(dir, 'clip.mp4');
  execFileSync('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-y',
    '-f', 'lavfi', '-i', 'testsrc2=size=480x270:rate=25:duration=2',
    '-c:v', 'libx264', '-pix_fmt', 'yuv422p10le', '-color_range', 'pc', '-g', '12', mp4,
  ]);
  const xml = Buffer.from(
    '<Item name="CaptureGammaEquation" value="s-log3-cine"/><Item name="CaptureColorPrimaries" value="s-gamut3-cine"/><Item name="CodingEquations" value="rec709"/>',
    'utf8',
  );
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + xml.length, 0);
  head.write('free', 4, 'latin1');
  fs.appendFileSync(mp4, Buffer.concat([head, xml]));
  return mp4;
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

/** The preview canvas's pixels, every channel of every pixel. */
const READ = `(() => {
  const gl = document.querySelector('.rc-canvas');
  if (!gl || !gl.width) return null;
  const c = document.createElement('canvas');
  c.width = gl.width; c.height = gl.height;
  const g = c.getContext('2d');
  g.drawImage(gl, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const levels = [];
  let lit = 0;
  for (let i = 0; i < d.length; i += 4) {
    levels.push(d[i], d[i + 1], d[i + 2]);
    if (d[i] + d[i + 1] + d[i + 2] > 30) lit++;
  }
  return { levels, lit: lit / (d.length / 4) };
})()`;
type Read = { levels: number[]; lit: number } | null;
const read = (p: Page) => p.evaluate(READ) as Promise<Read>;
const meanDiff = (a: Read, b: Read) => {
  assert.ok(a && b && a.levels.length === b.levels.length);
  let s = 0;
  for (let i = 0; i < a.levels.length; i++) s += Math.abs(a.levels[i] - b.levels[i]);
  return s / a.levels.length;
};
const frames = () => new Promise((r) => setTimeout(r, 250));
const box = async (p: Page, selector: string) => {
  const b = await p.locator(selector).boundingBox();
  assert.ok(b, `${selector} is laid out`);
  return b;
};

/** The sheet open, its photo landed (the first open is already a recolour) and drawn. */
async function landed(p: Page) {
  await p.waitForSelector('#rc-sheet.has-photo:not(.is-loading)', { timeout: 60_000 });
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  await frames();
}
/** Change: back to no photo, your archive as a contact sheet, Import at its head. */
async function toChange(p: Page) {
  await p.waitForSelector('#rc-sheet:not(.is-loading)', { timeout: 60_000 });
  if (!(await p.locator('#rc-sheet.has-photo').count())) return;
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
/** Another colourful photo, picked in "From your archive" (after Change), and drawn. Its id. */
async function pickTarget(p: Page, sourceId: string): Promise<string> {
  await toChange(p);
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

async function openLut(p: Page) {
  await p.click('#rc-lut-open');
  await p.waitForSelector('#rc-lut:not([hidden])');
  await p.waitForFunction('document.getElementById("rc-lut").contains(document.activeElement)');
  // Where it settles: the card rises in (rcRise, 260 ms).
  await p.waitForFunction('document.getElementById("rc-lut").getAnimations({ subtree: true }).every((a) => a.playState !== "running")');
}
/** The word chosen in each of the LUT sheet's rows that shows. */
const chosen = (p: Page) => p.evaluate(`(() => {
  const out = {};
  for (const id of ['footage', 'gamut', 'size', 'for']) {
    const seg = document.getElementById('rc-lut-' + id);
    if (!seg.checkVisibility()) continue;
    const on = seg.querySelectorAll('button[aria-pressed="true"]');
    out[id] = on.length === 1 ? on[0].textContent : on.length + ' pressed';
  }
  return out;
})()`) as Promise<Record<string, string>>;
const choose = (p: Page, row: string, v: string) => p.click(`#rc-lut-${row} button[data-v="${v}"]`);

/** Download, as Luca does: a press past the last one's data-once window. */
async function downloadLut(p: Page): Promise<{ name: string; text: string }> {
  await p.waitForTimeout(650);
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60_000 }), p.click('#rc-lut-download')]);
  return { name: d.suggestedFilename(), text: fs.readFileSync(await d.path(), 'utf8') };
}
/** A .cube as Resolve reads it: its TITLE, its size, and its table. */
function checkCube(file: { name: string; text: string }, size: number) {
  assert.match(file.name, /\.cube$/);
  const title = file.name.slice(0, -'.cube'.length);
  assert.equal(file.text.split('\n')[0], `TITLE "${title}"`, 'its TITLE, the name without .cube');
  assert.match(file.text, new RegExp(`^LUT_3D_SIZE ${size}$`, 'm'));
  const table = fromCube(file.text);
  assert.equal(table.size, size);
  assert.ok(table.data.every((v) => v >= 0 && v <= 1), 'every value 0–1');
  return table;
}

before(async () => {
  assert.ok(DATA && fs.existsSync(DATA), 'E2E_DATA names the throwaway data folder');
  filesBefore = listFiles(DATA);
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-video-e2e-'));
  clipPath = makeClip(temp);
  browser = await launch();
});
afterEach(async () => {
  await ctx?.close();
  ctx = null;
  for (const t of tokens.splice(0)) if (/^[0-9a-f]{16,64}$/.test(t)) fs.rmSync(path.join(IMPORTS, t), { recursive: true, force: true });
});
after(async () => {
  await browser?.close();
  if (temp) fs.rmSync(temp, { recursive: true, force: true });
  sameFiles();
});

test('LUT with your frame empty: Footage shows Gamut for S-Log3 only; three files, named, sized and parsed; the choices kept', async () => {
  const p = await page('/');
  await archiveSheet(p);
  await toChange(p);
  const name = (await p.locator('#lb-caption .lb-recolour').getAttribute('data-name')) || 'Your colours';
  // After Save and Lightroom, there with your frame empty.
  const lut = p.locator('#rc-lut-open');
  assert.equal(await p.locator('#rc-lr-open + #rc-lut-open').count(), 1, 'after Lightroom');
  assert.equal(await lut.textContent(), 'LUT');
  assert.equal(await lut.getAttribute('aria-haspopup'), 'dialog');
  assert.equal(await lut.isEnabled(), true, 'with your frame empty too');
  assert.equal(await p.locator('#rc-image').isDisabled(), true);
  assert.equal(await lut.evaluate((b) => b.classList.contains('btn-primary')), false);

  await openLut(p);
  assert.equal(await p.locator('#rc-lut-title').textContent(), 'LUT');
  assert.equal(await p.locator('#rc-lut-close.lb-close').getAttribute('aria-label'), 'Close');
  // Over the sheet, beside it in the page, not inside it; the sheet under it inert.
  assert.equal(await p.evaluate('document.getElementById("rc-lut").parentElement === document.getElementById("rc-sheet").parentElement'), true);
  assert.equal(await p.evaluate('Number(getComputedStyle(document.getElementById("rc-lut")).zIndex) > Number(getComputedStyle(document.getElementById("rc-sheet")).zIndex)'), true);
  const card = await box(p, '#rc-lut .rc-card');
  assert.ok(Math.abs(card.width - 400) < 1, `25rem wide on the desk (${card.width})`);
  assert.ok(Math.abs(card.x + card.width / 2 - 720) < 1 && Math.abs(card.y + card.height / 2 - 450) < 1, 'centred');
  assert.equal(await p.evaluate(`document.elementFromPoint(${card.x + card.width / 2}, ${card.y + card.height / 2})?.closest('#rc-lut') !== null`), true, 'drawn on top');
  await p.waitForFunction('document.getElementById("rc-sheet").inert === true');
  // The words: labels, the choices, the action.
  assert.deepEqual(await p.locator('#rc-lut .rc-card-k:visible').allTextContents(), ['Footage', 'Gamut', 'Size', 'Strength']);
  assert.equal(await p.locator('#rc-lut-download').textContent(), 'Download');
  // Luca's own to start with: S-Log3, S-Gamut3.Cine, 65. For only with a clip; Strength the sheet's.
  assert.deepEqual(await chosen(p), { footage: 'S-Log3', gamut: 'S-Gamut3.Cine', size: '65' });
  assert.deepEqual(await p.locator('#rc-lut-footage button').allTextContents(), ['S-Log3', 'Rec.709']);
  assert.deepEqual(await p.locator('#rc-lut-gamut button').allTextContents(), ['S-Gamut3.Cine', 'S-Gamut3']);
  assert.deepEqual(await p.locator('#rc-lut-size button').allTextContents(), ['33', '65']);
  assert.equal(await p.locator('#rc-lut-for').isVisible(), false);
  assert.equal(await p.locator('#rc-lut-strength').inputValue(), await p.locator('#rc-strength').inputValue());

  // The steps for Resolve, inline under the footer, behind the i.
  const info = p.locator('#rc-lut-info');
  assert.equal(await info.getAttribute('aria-expanded'), 'false');
  assert.equal(await info.getAttribute('aria-label'), 'How to use it in Resolve');
  assert.equal(await p.locator('#rc-lut-steps').isVisible(), false);
  const ib = await box(p, '#rc-lut-info');
  assert.ok(ib.width >= 24 && ib.height >= 24, `a 24 px target (${ib.width})`);
  await info.click();
  assert.equal(await info.getAttribute('aria-expanded'), 'true');
  assert.deepEqual(await p.locator('#rc-lut-steps li').allTextContents(), [
    'Project Settings › Color Management › Lookup Tables › Open LUT Folder', 'Put the file in', 'Update Lists',
    'In Resolve, set 3D LUT interpolation to Tetrahedral.',
  ]);
  const [steps, foot] = await Promise.all([box(p, '#rc-lut-steps'), box(p, '#rc-lut .rc-card-foot')]);
  assert.ok(steps.y >= foot.y + foot.height - 1, 'under the footer');
  assert.equal(await p.evaluate('getComputedStyle(document.getElementById("rc-lut-steps")).position'), 'static', 'not floated');

  // Rec.709 hides Gamut; S-Log3 shows it again.
  await choose(p, 'footage', 'rec709');
  assert.equal(await p.locator('#rc-lut-gamut').isVisible(), false);
  await choose(p, 'footage', 'slog3');
  assert.equal(await p.locator('#rc-lut-gamut').isVisible(), true);

  const want = (space: FootageSpace, size: number) => `${lutName(name, space, size)}.cube`;
  const cine65 = await downloadLut(p);
  assert.equal(cine65.name, want({ footage: 'slog3', gamut: 'cine' }, 65));
  assert.match(cine65.name, /^.+ recoloured · S-Log3 Cine · 65\.cube$/);
  checkCube(cine65, 65);

  await choose(p, 'gamut', 'sgamut3');
  await choose(p, 'size', '33');
  assert.deepEqual(await chosen(p), { footage: 'S-Log3', gamut: 'S-Gamut3', size: '33' });
  const sg33 = await downloadLut(p);
  assert.equal(sg33.name, want({ footage: 'slog3', gamut: 'sgamut3' }, 33));
  assert.match(sg33.name, /^.+ recoloured · S-Log3 S-Gamut3 · 33\.cube$/);
  checkCube(sg33, 33);

  await choose(p, 'footage', 'rec709');
  await choose(p, 'size', '65');
  const rec65 = await downloadLut(p);
  assert.equal(rec65.name, want({ footage: 'rec709', gamut: 'sgamut3' }, 65));
  assert.match(rec65.name, /^.+ recoloured · Rec709 · 65\.cube$/);
  checkCube(rec65, 65);
  assert.notEqual(rec65.text.split('\n').slice(1).join('\n'), cine65.text.split('\n').slice(1).join('\n'), 'Rec.709 isn’t S-Log3');

  // A press on the scrim closes it; LUT again shows the choices as left.
  await p.mouse.click(Math.max(4, card.x / 2), Math.max(4, card.y / 2));
  await p.waitForSelector('#rc-lut', { state: 'hidden' });
  assert.equal(await p.evaluate('document.getElementById("rc-sheet").inert'), false);
  await openLut(p);
  assert.deepEqual(await chosen(p), { footage: 'Rec.709', size: '65' });
  assert.equal(await info.getAttribute('aria-expanded'), 'false', 'the steps folded again');

  // Kept in this browser: the page again, the sheet again.
  // The address holds the photo open in the viewer: go to the Archive itself.
  await p.goto(`${ORIGIN}/`, { waitUntil: 'load', timeout: 60_000 });
  await p.waitForTimeout(1200);
  await p.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  await archiveSheet(p);
  await openLut(p);
  assert.deepEqual(await chosen(p), { footage: 'Rec.709', size: '65' });
  await choose(p, 'footage', 'slog3');
  assert.deepEqual(await chosen(p), { footage: 'S-Log3', gamut: 'S-Gamut3', size: '65' }, 'the last gamut used');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('LUT for a photo from your archive at Strength None: the plain conversion, named for your photo', async () => {
  const p = await page('/');
  const sourceId = await archiveSheet(p);
  const targetId = await pickTarget(p, sourceId);
  const file = (await p.locator(`.archive .frame[data-id="${targetId}"]`).getAttribute('data-file')) ?? '';
  await openLut(p);
  assert.equal(await p.locator('#rc-lut-for').isVisible(), false, 'a photo, not a clip');
  await p.locator('#rc-lut-strength').fill('0');
  // Its own Strength: the sheet's stays as it was.
  assert.equal(await p.locator('#rc-strength').inputValue(), '75');
  const space: FootageSpace = { footage: 'slog3', gamut: 'cine' };
  const got = await downloadLut(p);
  assert.ok(file, 'the photo has a file name');
  assert.equal(got.name, `${lutName(file, space, 65)}.cube`);
  // Named as Save names it: never the archive's content hash.
  assert.doesNotMatch(got.name, /[0-9a-f]{12,}/i, 'no content hash in the name');
  const table = checkCube(got, 65);
  const plain = bakeLut(null, 0, space, 65);
  let worst = 0;
  for (let i = 0; i < plain.data.length; i++) worst = Math.max(worst, Math.abs(table.data[i] - plain.data[i]));
  assert.ok(worst <= 1e-5, `the plain S-Log3 conversion (worst ${worst})`);
  // At the preview's Strength it is the grade, not the plain conversion.
  await p.locator('#rc-lut-strength').fill('75');
  const graded = checkCube(await downloadLut(p), 65);
  let moved = 0;
  for (let i = 0; i < plain.data.length; i++) moved = Math.max(moved, Math.abs(graded.data[i] - plain.data[i]));
  assert.ok(moved > 0.01, `graded (${moved})`);
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Keys: LUT takes the focus and keeps it; Escape closes it alone, focus back on LUT, then Recolour', async () => {
  const p = await page('/');
  await archiveSheet(p);
  const photo = () => p.locator('#lb-img').getAttribute('data-id');
  const was = await photo();
  await p.locator('#rc-lut-open').focus();
  await p.keyboard.press('Enter');
  await p.waitForSelector('#rc-lut:not([hidden])');
  await p.waitForFunction('document.getElementById("rc-lut").contains(document.activeElement)');
  const inside = () => p.evaluate('document.getElementById("rc-lut").contains(document.activeElement)') as Promise<boolean>;
  const stops = new Set<string>();
  for (let i = 0; i < 14; i++) {
    await p.keyboard.press(i % 3 === 2 ? 'Shift+Tab' : 'Tab');
    assert.equal(await inside(), true, `Tab ${i} stays inside`);
    stops.add(await p.evaluate('document.activeElement.id || document.activeElement.textContent') as string);
  }
  assert.ok(stops.size >= 5, [...stops].join(', '));
  // Space chooses a segment; Enter opens the steps; the arrows move Strength, not the viewer's photo.
  await p.locator('#rc-lut-size button[data-v="33"]').focus();
  await p.keyboard.press('Space');
  assert.equal(await p.locator('#rc-lut-size button[data-v="33"]').getAttribute('aria-pressed'), 'true');
  await p.locator('#rc-lut-info').focus();
  await p.keyboard.press('Enter');
  assert.equal(await p.locator('#rc-lut-steps').isVisible(), true);
  await p.locator('#rc-lut-strength').focus();
  const s0 = Number(await p.locator('#rc-lut-strength').inputValue());
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'i']) await p.keyboard.press(key);
  assert.equal(Number(await p.locator('#rc-lut-strength').inputValue()), s0 + 2);
  await frames();
  assert.equal(await photo(), was, 'the same photo under the sheets');

  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lut', { state: 'hidden' });
  assert.equal(await p.locator('#rc-sheet').isVisible(), true, 'Recolour stays');
  await p.waitForFunction('document.activeElement?.id === "rc-lut-open"');
  assert.equal(await p.evaluate('document.getElementById("rc-sheet").inert'), false);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#lightbox').isVisible(), true, 'the viewer stays');
  await p.waitForFunction('document.activeElement?.classList.contains("lb-recolour")');

  // Closing Recolour with LUT open takes it with it: its Close, and the viewer closing.
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await openLut(p);
  await p.evaluate('document.getElementById("rc-close").click()');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#rc-lut').isHidden(), true);
  assert.equal(await p.evaluate('document.getElementById("rc-sheet").inert'), false);
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  await openLut(p);
  await p.evaluate('document.querySelector("#lightbox .lb-close").click()');
  await p.waitForSelector('#lightbox', { state: 'hidden' });
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(await p.locator('#rc-lut').isHidden(), true);
  assert.deepEqual(problems, []);
});

type Reply = { status: number; body: Record<string, unknown>; sent: Record<string, string> };
/**
 * Import a file from the contact sheet (after Change); the Mac's answer to it. Taken on its way
 * through a route: on the Archive the inspector's cache has let the body go
 * by the time it is read back.
 */
async function importClip(p: Page, file: string | { name: string; mimeType: string; buffer: Buffer }): Promise<Reply> {
  let reply: (r: Reply) => void = () => {};
  const answered = new Promise<Reply>((r) => { reply = r; });
  const url = `${ORIGIN}/api/recolour/clip`;
  await p.route(url, async (route) => {
    const res = await route.fetch({ timeout: 120_000 });
    const text = await res.text();
    const body = JSON.parse(text || '{}') as Record<string, unknown>;
    if (typeof body.token === 'string') tokens.push(body.token);
    reply({ status: res.status(), body, sent: route.request().headers() });
    await route.fulfill({ response: res, body: text });
  });
  await toChange(p);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rc-import')]);
  await chooser.setFiles(file);
  const got = await answered;
  await p.unroute(url);
  return got;
}

test('Import a clip: its first frame, the scrubber, LUT for this clip whichever frame, or any footage; closing leaves nothing', async () => {
  const p = await page('/');
  // The last LUT was another one: the clip's own footage and gamut win while it is the photo; Size stays.
  await p.evaluate(() => localStorage.setItem('recolour.lut', JSON.stringify({ footage: 'rec709', gamut: 'sgamut3', size: 33 })));
  await archiveSheet(p);
  const accept = ((await p.locator('#rc-file').getAttribute('accept')) ?? '').split(',');
  for (const a of ['video/mp4', 'video/quicktime', '.mp4', '.mov', '.m4v']) assert.ok(accept.includes(a), `accepts ${a}`);
  const first = p.waitForResponse((r) => /\/api\/recolour\/source\?token=[^&]+&frame=0$/.test(r.url()), { timeout: 120_000 });
  const res = await importClip(p, clipPath);
  const body = res.body as { token: string; times: number[]; footage: string; gamut: string; sample: number[] };
  assert.equal(res.status, 200, JSON.stringify(body));
  assert.equal(res.sent['x-file-name'], encodeURIComponent('clip.mp4'), 'its name in a header');
  assert.equal(body.footage, 'slog3');
  assert.equal(body.gamut, 'cine');
  assert.ok(fs.existsSync(path.join(IMPORTS, body.token)), 'held on the Mac while the sheet is open');
  assert.equal((await first).status(), 200, 'its first frame');
  await p.waitForSelector('#rc-sheet.has-photo.is-clip');
  await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
  await frames();
  // Its name in the title without its .mp4, as a photo's without its .jpg.
  const picture = (await p.locator('#lb-caption .lb-recolour').getAttribute('data-name')) ?? '';
  assert.equal(await p.locator('#rc-sub').textContent(), recolourTitle('clip', picture));
  const at0 = await read(p);
  assert.ok(at0 && at0.lit > 0.5, `the frame draws (${at0?.lit})`);
  // LUT is the export: Save and Lightroom hidden, and no strip.
  assert.equal(await p.locator('#rc-image').isHidden(), true);
  assert.equal(await p.locator('#rc-lr-open').isHidden(), true);
  assert.equal(await p.locator('#rc-strip').isHidden(), true);
  assert.equal(await p.locator('#rc-lut-open').evaluate((b) => b.classList.contains('btn-primary')), true);

  // The scrubber: one step a frame, under the caption, across the photo; the time beside it.
  const n = body.times.length;
  assert.ok(n >= 2, `frames (${n})`);
  const scrub = p.locator('#rc-scrub');
  assert.equal(await scrub.isVisible(), true);
  assert.deepEqual(
    [await scrub.getAttribute('min'), await scrub.getAttribute('max'), await scrub.getAttribute('step'), await scrub.getAttribute('aria-label')],
    ['0', String(n - 1), '1', 'Frame'],
  );
  assert.equal(await scrub.getAttribute('aria-valuetext'), '0:00.0');
  assert.equal(await p.locator('#rc-scrub-t').textContent(), '0:00.0');
  assert.equal(await p.locator('#rc-scrub-t').getAttribute('aria-hidden'), 'true');
  const [canvas, cap, row, stage] = await Promise.all([box(p, '.rc-canvas'), box(p, '.rc-mine .rc-cap'), box(p, '#rc-scrubrow'), box(p, '.rc-stage')]);
  assert.ok(row.y >= cap.y + cap.height - 1, 'under the caption');
  assert.ok(Math.abs(row.x - canvas.x) < 1.5 && Math.abs(row.width - canvas.width) < 1.5, `across the photo (${row.width} vs ${canvas.width})`);
  assert.ok(row.y + row.height <= stage.y + stage.height + 0.5, 'room kept for it in the stage');

  // Moving it shows that frame; the time says where.
  const last = p.waitForResponse((r) => r.url().includes(`frame=${n - 1}`));
  await scrub.fill(String(n - 1));
  assert.equal((await last).status(), 200);
  await frames();
  const atLast = await read(p);
  assert.ok(meanDiff(at0, atLast) > 2, `another frame (${meanDiff(at0, atLast)})`);
  const t = body.times[n - 1];
  const d = Math.round(t * 10);
  const say = `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`;
  assert.equal(await scrub.getAttribute('aria-valuetext'), say);
  assert.equal(await p.locator('#rc-scrub-t').textContent(), say);

  // LUT for this clip: its S-Log3 / S-Gamut3.Cine, Size as last time, For This clip.
  await openLut(p);
  assert.deepEqual(await chosen(p), { footage: 'S-Log3', gamut: 'S-Gamut3.Cine', size: '33', for: 'This clip' });
  assert.deepEqual(await p.locator('#rc-lut-for button').allTextContents(), ['This clip', 'Any footage']);
  assert.deepEqual(await p.locator('#rc-lut .rc-card-k:visible').allTextContents(), ['Footage', 'Gamut', 'Size', 'For', 'Strength']);
  const atEnd = await downloadLut(p);
  assert.equal(atEnd.name, 'clip recoloured · S-Log3 Cine · 33.cube');
  checkCube(atEnd, 33);
  await p.keyboard.press('Escape');
  await p.waitForSelector('#rc-lut', { state: 'hidden' });
  // Back to the first frame: kept, so straight back, the same pixels.
  await scrub.fill('0');
  await frames();
  assert.equal(meanDiff(at0, await read(p)), 0, 'the first frame again');
  await openLut(p);
  const atStart = await downloadLut(p);
  assert.equal(atStart.text, atEnd.text, 'the same LUT whichever frame is shown');

  // Any footage: the grade for no clip in particular, in the preview too.
  await choose(p, 'for', 'any');
  assert.equal((await chosen(p)).for, 'Any footage');
  const any = await downloadLut(p);
  checkCube(any, 33);
  assert.notEqual(any.text, atStart.text, 'a LUT for any footage');
  await p.keyboard.press('Escape');
  await frames();
  assert.ok(meanDiff(at0, await read(p)) > 0.2, 'the preview shows it');

  // Closed: the Mac forgets the clip.
  const forgot = p.waitForResponse((r) => r.url().endsWith('/api/recolour/forget'));
  await p.click('#rc-close');
  assert.equal((await forgot).ok(), true);
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  assert.equal(fs.existsSync(path.join(IMPORTS, body.token)), false, 'gone once the sheet closed');
  // And the LUT's own choices are the stored ones again.
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(await p.locator('#rc-image').isVisible(), true, 'Save back for a photo');
  await openLut(p);
  assert.deepEqual(await chosen(p), { footage: 'Rec.709', size: '33' });
  assert.deepEqual(problems, []);
  sameFiles();
});

test('A text file named x.mp4: “Can’t open this clip” in the corner, nothing left on the Mac', async () => {
  const p = await page('/');
  await archiveSheet(p);
  const before = listImports();
  const res = await importClip(p, { name: 'x.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a clip, only words\n') });
  assert.ok(res.status >= 400 && res.status < 500, `refused (${res.status})`);
  const body = res.body as { error?: string };
  const note = p.locator('.album-note');
  await note.waitFor({ state: 'visible' });
  const title = p.locator('.album-note-title');
  assert.equal(await title.textContent(), 'Can’t open this clip');
  // The Mac's reason behind a tap, unless it only says the title again.
  if (body.error && body.error !== 'Can’t open this clip') {
    assert.equal(await title.getAttribute('aria-expanded'), 'false');
    await title.click();
    assert.equal(await p.locator('.album-note-why').textContent(), body.error);
  }
  assert.equal(await p.locator('#rc-sheet.has-photo').count(), 0, 'the frame still empty');
  assert.equal(await p.locator('#rc-import').getAttribute('aria-busy'), null, 'Import free again');
  assert.deepEqual(listImports().filter((d) => !before.includes(d)), [], 'no folder left');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Closed while a clip is on its way: the upload stops, Import is free on reopening, no late note', async () => {
  const p = await page('/');
  await archiveSheet(p);
  // The Mac never answers this one: the page must stop it itself.
  let held!: () => void;
  const reached = new Promise<void>((r) => { held = r; });
  await p.route(`${ORIGIN}/api/recolour/clip`, () => { held(); });
  const aborted = p.waitForEvent('requestfailed', (r) => r.url().endsWith('/api/recolour/clip'));
  await toChange(p);
  const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click('#rc-import')]);
  await chooser.setFiles(clipPath);
  await reached;
  assert.equal(await p.locator('#rc-import').getAttribute('aria-busy'), 'true', 'on its way');
  await p.click('#rc-close');
  await p.waitForSelector('#rc-sheet', { state: 'hidden' });
  await aborted;
  await p.unroute(`${ORIGIN}/api/recolour/clip`);
  await p.locator('#lb-caption .lb-recolour').click();
  await p.waitForSelector('#rc-sheet:not([hidden])');
  assert.equal(await p.locator('#rc-import').getAttribute('aria-busy'), null, 'Import free again');
  await frames();
  assert.equal(await p.locator('.album-note').isVisible(), false, 'nothing said about the old one');
  assert.deepEqual(problems, []);
  sameFiles();
});

test('Shots: the LUT sheet with its steps, and a clip with its scrubber, at phone, iPad and desk', { skip: !process.env.E2E_SHOTS }, async () => {
  const out = process.env.E2E_SHOTS!;
  fs.mkdirSync(out, { recursive: true });
  for (const size of ['phone', 'ipad', 'desk'] as const) {
    const p = await page('/', size);
    // The pointer's ring isn't part of the page.
    await p.addStyleTag({ content: '.cursor-ring{display:none!important}' });
    await archiveSheet(p);
    await openLut(p);
    await p.click('#rc-lut-info');
    await p.mouse.move(0, 0);
    await p.waitForTimeout(500);
    await p.screenshot({ path: path.join(out, `lut-${size}.png`) });
    await p.keyboard.press('Escape');
    await p.waitForSelector('#rc-lut', { state: 'hidden' });
    const res = await importClip(p, clipPath);
    assert.equal(res.status, 200);
    await p.waitForSelector('#rc-sheet.is-clip');
    await p.waitForFunction('document.querySelector(".rc-canvas")?.width > 0');
    const n = Number(await p.locator('#rc-scrub').getAttribute('max'));
    await p.locator('#rc-scrub').fill(String(Math.floor(n / 2)));
    await p.waitForTimeout(800);
    await p.mouse.move(0, 0);
    await p.screenshot({ path: path.join(out, `clip-${size}.png`) });
    const forgot = p.waitForResponse((r) => r.url().endsWith('/api/recolour/forget'));
    await p.evaluate('document.getElementById("rc-close").click()');
    await forgot;
    await ctx?.close();
    ctx = null;
  }
});
