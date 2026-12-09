/**
 * #218: any photo can go into the zine as a cut-out, its subject alone. Adding one
 * makes a PNG with transparency on the Mac and lays it on the page, where it moves,
 * sizes and turns (by pointer, keys and the Size and Turn sliders) and keeps that
 * after a reload; a photo with no subject is greyed in the picker with the reason;
 * the exported PDF shows the page's colour through the cut-out's clear parts; and
 * removing the piece removes its file. Needs the throwaway server and the Command
 * Line Tools (the subject is lifted with Apple Vision); see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4452 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-cutouts.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import { freshDoc, type CutoutRef, type ZineDoc } from '../src/lib/zine/doc';
import { SPREADS } from '../src/lib/zine/imposition';

/** In the throwaway's book: a woman on a platform, a man walking on a bright street, and a market stall Vision finds no subject in. */
const PERSON = '0eed7a86bf8d9db1';
const PERSON2 = '7b1f1207fb43e10a';
const NO_SUBJECT = 'efa6424fdd6ccf8e';
/** A plain photo to lay cut-outs over. */
const BACKDROP = '1c33c423762beca0';
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const { left: LEFT, right: RIGHT } = SPREADS[0];
/** The left page's paper: the colour the cut-out's clear parts must show. */
const BLUE = '#1f4a9c';

let browser: Browser;
let api: APIRequestContext;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const ZINE = () => path.join(DATA, '.archive/zine.json');
const ZDIR = () => path.join(DATA, '.archive/zine');
const NONE = () => path.join(ZDIR(), 'no-subject.json');
const readMaybe = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
const putBack = (f: string, b: Buffer | null) => (b ? fs.writeFileSync(f, b) : fs.rmSync(f, { force: true }));
let zineBefore: Buffer | null = null;
let zineBakBefore: Buffer | null = null;
let noneBefore: Buffer | null = null;
let filesBefore = new Set<string>();
const zineFiles = () => (fs.existsSync(ZDIR()) ? fs.readdirSync(ZDIR()) : []);
const cutFile = (key: string) => path.join(ZDIR(), `${key}.png`);

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  zineBefore = readMaybe(ZINE());
  zineBakBefore = readMaybe(`${ZINE()}.bak`);
  noneBefore = readMaybe(NONE());
  filesBefore = new Set(zineFiles());
  // Each run tries the no-subject photo afresh.
  fs.rmSync(NONE(), { force: true });
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  putBack(ZINE(), zineBefore);
  putBack(`${ZINE()}.bak`, zineBakBefore);
  for (const f of zineFiles()) if (!filesBefore.has(f)) fs.rmSync(path.join(ZDIR(), f), { force: true });
  putBack(NONE(), noneBefore);
  await api?.dispose();
  await browser?.close();
});

// ── The zine on disk ────────────────────────────────────────────────────────

const readDoc = (): ZineDoc => JSON.parse(fs.readFileSync(ZINE(), 'utf8'));

/** A zine whose first spread has a blue left page and a filling photo on the right. */
async function seedZine(page: Page | null, edit?: (d: ZineDoc) => void) {
  const d = freshDoc();
  d.pages[LEFT].tone = BLUE as ZineDoc['pages'][number]['tone'];
  d.pages[LEFT].border = 'none';
  if (page) {
    const p = (await page.evaluate(`JSON.parse(document.getElementById('zn-data').textContent).chapters.flatMap((c) => c.photos).find((p) => p.id === ${JSON.stringify(BACKDROP)})`)) as { w: number; h: number; thumb: string; full: string };
    d.pages[RIGHT].photo = { kind: 'archive', id: BACKDROP, thumb: p.thumb, full: p.full, w: p.w, h: p.h, panX: 0, panY: 0 };
    d.pages[RIGHT].fit = 'fill';
    d.pages[RIGHT].border = 'none';
  }
  edit?.(d);
  fs.writeFileSync(ZINE(), JSON.stringify(d));
  fs.rmSync(`${ZINE()}.bak`, { force: true });
}

const loaded = (page: Page) => page.waitForSelector('html[data-zine-loaded]', { timeout: 20_000 });

/** Wait until the saved zine passes `ok` and stops changing. */
async function settled(ok: (d: ZineDoc) => boolean): Promise<ZineDoc> {
  let last = '';
  let same = 0;
  for (let i = 0; i < 200; i++) {
    const raw = fs.existsSync(ZINE()) ? fs.readFileSync(ZINE(), 'utf8') : '';
    if (raw && ok(JSON.parse(raw))) {
      same = raw === last ? same + 1 : 0;
      if (same >= 4) return JSON.parse(raw);
    }
    last = raw;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('the zine never settled');
}

/** A cut-out made through the API, for tests that start from one already placed. */
async function make(id: string): Promise<{ key: string; w: number; h: number }> {
  const r = await api.post('/api/zine/cutout', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ kind: 'archive', id })), timeout: 120_000 });
  const j = await r.json();
  assert.ok(j.ok && j.key, `made a cut-out of ${id}: ${JSON.stringify(j)}`);
  return { key: j.key, w: j.w, h: j.h };
}
const piece = (m: { key: string; w: number; h: number }, o: Partial<CutoutRef> = {}): CutoutRef => ({ ...m, x: 0.5, y: 0.5, size: 0.6, turn: 0, ...o });

/** Open the first spread and wait for the "Add as cut-out" choice the Mac offers. */
async function openSpread(size: 'desk' | 'phone' = 'desk', context = {}): Promise<Opened> {
  const o = track(await open(browser, size, '/book/zine', { context }));
  await loaded(o.page);
  await o.page.locator('#zn-rail [data-go="1"]').click();
  await o.page.locator(`[data-addcut="page.${LEFT}"]`).waitFor({ timeout: 15_000 });
  return o;
}

async function addCut(page: Page, where: string, id: string) {
  await page.locator(`[data-addcut="${where}"]`).click();
  await page.locator(`#zn-pickgrid [data-photo="${id}"]`).click();
  await page.locator('#zn-picker').waitFor({ state: 'hidden', timeout: 60_000 });
}

/** Where a page's cut-out and its handles are on screen, from the canvas and the stored values. */
async function screenGeometry(page: Page, c: CutoutRef, side: 'left' | 'right' = 'left') {
  const r = (await page.locator('#zn-canvas').boundingBox())!;
  const box = { x: r.x + (side === 'left' ? 0 : r.width / 2), y: r.y, w: r.width / 2, h: r.height };
  const w = c.size * box.w;
  const h = (w * c.h) / c.w;
  const cx = box.x + c.x * box.w;
  const cy = box.y + c.y * box.h;
  const rad = (c.turn * Math.PI) / 180;
  const at = (lx: number, ly: number) => ({ x: cx + lx * Math.cos(rad) - ly * Math.sin(rad), y: cy + lx * Math.sin(rad) + ly * Math.cos(rad) });
  return { box, cx, cy, w, h, corner: at(w / 2, h / 2), turn: at(0, -h / 2 - 22), at };
}

async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8);
  await page.mouse.up();
}

/** The share of a PNG's pixels that are clear, and that are solid, and whether its corners are clear. */
async function alphaOf(file: string) {
  const { data, info } = await sharp(file).ensureAlpha().extractChannel(3).raw().toBuffer({ resolveWithObject: true });
  let clear = 0, solid = 0;
  for (const v of data) { if (v === 0) clear++; else if (v === 255) solid++; }
  const corners = [0, info.width - 1, (info.height - 1) * info.width, info.height * info.width - 1].map((i) => data[i]);
  return { clear: clear / data.length, solid: solid / data.length, corners, w: info.width, h: info.height };
}

// ── Tests ───────────────────────────────────────────────────────────────────

test('a photo with a person added as a cut-out: a clear-edged piece that moves, sizes and turns, and keeps it', async () => {
  const probe = track(await open(browser, 'desk', '/book/zine'));
  await loaded(probe.page);
  await seedZine(probe.page);
  const o = await openSpread();
  const { page } = o;

  await addCut(page, `page.${LEFT}`, PERSON);
  let doc = await settled((d) => d.pages[LEFT].cutouts?.length === 1);
  const first = doc.pages[LEFT].cutouts[0];
  assert.match(first.key, /^cut-/);
  const png = await alphaOf(cutFile(first.key));
  assert.equal(png.w, first.w);
  assert.ok(png.clear > 0.15 && png.solid > 0.2, `clear outside the subject, solid on it: ${JSON.stringify(png)}`);
  assert.deepEqual(png.corners, [0, 0, 0, 0], 'trimmed with a clear margin');

  // On the stage, the page's blue shows through the cut-out's clear corner.
  await page.waitForTimeout(500);
  const g0 = await screenGeometry(page, first);
  const seen = (await page.evaluate(`(() => {
    const c = document.getElementById('zn-canvas'), r = c.getBoundingClientRect(), k = c.width / r.width;
    const d = c.getContext('2d').getImageData(Math.round((${g0.cx - g0.w / 2 + 4} - r.left) * k), Math.round((${g0.cy - g0.h / 2 + 4} - r.top) * k), 1, 1).data;
    return [d[0], d[1], d[2]];
  })()`)) as number[];
  assert.ok(Math.abs(seen[0] - 0x1f) < 12 && Math.abs(seen[1] - 0x4a) < 12 && Math.abs(seen[2] - 0x9c) < 12, `the page shows through: ${seen}`);
  const sliders = page.locator('.zn-cutrow');
  assert.ok(await sliders.isVisible(), 'the selected cut-out’s Size and Turn are shown');

  // Moved by dragging it, sized by its corner, turned by the handle above.
  await drag(page, { x: g0.cx, y: g0.cy }, { x: g0.cx - 30, y: g0.cy + 25 });
  doc = await settled((d) => d.pages[LEFT].cutouts[0].x < first.x - 0.05);
  let c = doc.pages[LEFT].cutouts[0];
  assert.ok(c.y > first.y + 0.03, `moved down: ${first.y} → ${c.y}`);
  let g = await screenGeometry(page, c);
  await drag(page, g.corner, { x: g.corner.x + 25, y: g.corner.y + 40 });
  doc = await settled((d) => d.pages[LEFT].cutouts[0].size > c.size + 0.03);
  const sized = doc.pages[LEFT].cutouts[0];
  g = await screenGeometry(page, sized);
  await drag(page, g.turn, { x: g.cx + 120, y: g.cy - 60 });
  doc = await settled((d) => d.pages[LEFT].cutouts[0].turn > 20);
  c = doc.pages[LEFT].cutouts[0];
  assert.ok(Math.abs(c.size - sized.size) < 1e-9 && Math.abs(c.x - sized.x) < 1e-9, 'turning keeps its size and place');

  // The keys move it; the sliders size and turn it.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowUp');
  doc = await settled((d) => Math.abs(d.pages[LEFT].cutouts[0].x - (c.x + 0.01)) < 1e-6);
  assert.ok(Math.abs(doc.pages[LEFT].cutouts[0].y - Math.max(0, c.y - 0.05)) < 1e-6, 'Shift moves it further');
  await page.locator('[data-cut="size"]').fill('45');
  await page.locator('[data-cut="turn"]').fill('-12');
  doc = await settled((d) => d.pages[LEFT].cutouts[0].size === 0.45 && d.pages[LEFT].cutouts[0].turn === -12);
  const kept = doc.pages[LEFT].cutouts[0];

  // A second on the same page, and one over the photo on the facing page.
  await addCut(page, `page.${LEFT}`, PERSON2);
  await settled((d) => d.pages[LEFT].cutouts.length === 2);
  await addCut(page, `page.${RIGHT}`, PERSON);
  doc = await settled((d) => d.pages[RIGHT].cutouts.length === 1);
  const second = doc.pages[LEFT].cutouts[1];
  await page.locator('[data-cut="size"]').fill('70');
  await page.locator('[data-cut="turn"]').fill('8');
  await settled((d) => d.pages[RIGHT].cutouts[0].size === 0.7);

  await page.reload({ waitUntil: 'load' });
  await loaded(page);
  await page.locator('#zn-rail [data-go="1"]').click();
  const after = readDoc();
  assert.deepEqual(after.pages[LEFT].cutouts, [kept, second], 'both kept after a reload');
  assert.equal(after.pages[RIGHT].cutouts[0].turn, 8);
  await page.waitForTimeout(1200);
  await page.locator('#zn-stage').screenshot({ path: path.join(SHOTS, 'cutouts-1440.png') });
  // Selected, with its handles, for the record.
  const gs = await screenGeometry(page, after.pages[LEFT].cutouts[1]);
  await page.mouse.click(gs.cx, gs.cy);
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'cutouts-1440-selected.png'), fullPage: false });

  // The same page on a phone.
  const phone = track(await open(browser, 'phone', '/book/zine', { context: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 } }));
  await loaded(phone.page);
  await phone.page.locator('#zn-rail [data-go="1"]').click();
  await phone.page.waitForTimeout(1500);
  await phone.page.screenshot({ path: path.join(SHOTS, 'cutouts-390.png') });
  assert.deepEqual([...probe.problems, ...o.problems, ...phone.problems], []);
});

test('the cut-out’s edge has no pale fringe on a dark page', async () => {
  // The woman's coat against the train's bright streaks: where a fringe would show.
  const woman = await make(PERSON);
  await seedZine(null, (d) => {
    d.pages[LEFT].tone = 'black';
    d.pages[LEFT].cutouts = [piece(woman, { size: 0.9 })];
  });
  const o = track(await open(browser, 'desk', '/book/zine', { context: { deviceScaleFactor: 2 } }));
  await loaded(o.page);
  await o.page.locator('#zn-rail [data-go="1"]').click();
  await o.page.waitForTimeout(1500);
  const g = await screenGeometry(o.page, readDoc().pages[LEFT].cutouts[0]);
  // The coat's right edge, three fifths of the way down.
  const PNG = await sharp(cutFile(woman.key)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = PNG.info;
  const row = Math.round(H * 0.6);
  let x1 = W - 1;
  while (x1 > 0 && PNG.data[(row * W + x1) * 4 + 3] < 128) x1--;
  const ex = g.cx - g.w / 2 + (x1 / W) * g.w;
  const ey = g.cy - g.h / 2 + (row / H) * g.h;
  const file = path.join(SHOTS, 'cutouts-edge-2x.png');
  await o.page.screenshot({ path: file, clip: { x: ex - 40, y: ey - 40, width: 80, height: 80 } });
  // Along the middle row: the coat on the left, the black page on the right, the edge between.
  // A pale fringe would put pixels outside the edge brighter than the coat beside it.
  const shot = await sharp(file).raw().toBuffer({ resolveWithObject: true });
  const mid = Math.round(shot.info.height / 2);
  const edge = Math.round(shot.info.width / 2);
  const lum = (x: number, y = mid) => { const i = (y * shot.info.width + x) * shot.info.channels; return 0.2126 * shot.data[i] + 0.7152 * shot.data[i + 1] + 0.0722 * shot.data[i + 2]; };
  let outside = 0;
  for (let y = mid - 10; y <= mid + 10; y++) for (let x = edge + 3; x < shot.info.width; x++) outside = Math.max(outside, lum(x, y));
  let inside = 0;
  for (let x = edge - 40; x < edge - 10; x++) inside += lum(x);
  inside /= 30;
  console.log(`edge: brightest just outside ${outside.toFixed(0)}, the coat beside it ${inside.toFixed(0)}`);
  assert.ok(outside <= inside + 20, `no pale fringe: ${outside.toFixed(0)} outside vs ${inside.toFixed(0)} inside`);
  assert.deepEqual(o.problems, []);
});

test('a photo with no subject is greyed in the picker with the reason, and stays so', async () => {
  await seedZine(null);
  const o = await openSpread();
  const { page } = o;
  await page.locator(`[data-addcut="page.${LEFT}"]`).click();
  const tile = page.locator(`#zn-pickgrid [data-photo="${NO_SUBJECT}"]`);
  await tile.click();
  await page.waitForFunction((id) => document.querySelector(`#zn-pickgrid [data-photo="${id}"]`)?.getAttribute('aria-disabled') === 'true', NO_SUBJECT, { timeout: 60_000 });
  assert.equal(await tile.getAttribute('title'), 'No subject found');
  assert.ok(await page.locator('#zn-picker').isVisible(), 'the picker stays open');
  await page.waitForTimeout(400);
  await page.locator('#zn-picker').screenshot({ path: path.join(SHOTS, 'cutouts-no-subject.png') });
  // A press on it now does nothing.
  await tile.click({ force: true });
  await page.waitForTimeout(800);
  assert.deepEqual(readDoc().pages[LEFT].cutouts, [], 'nothing was added');
  await page.keyboard.press('Escape');

  // As the page's photo it's fine.
  await page.locator(`[data-pick="page.${LEFT}"]`).click();
  assert.equal(await tile.getAttribute('aria-disabled'), null);
  await page.keyboard.press('Escape');

  // Kept on the Mac: greyed again after a reload, without trying again.
  await page.reload({ waitUntil: 'load' });
  await loaded(page);
  await page.locator('#zn-rail [data-go="1"]').click();
  await page.locator(`[data-addcut="page.${LEFT}"]`).click();
  assert.equal(await tile.getAttribute('aria-disabled'), 'true');
  assert.equal(await tile.getAttribute('title'), 'No subject found');
  assert.deepEqual(o.problems, []);
});

test('the exported PDF shows the page’s colour through the cut-out’s clear parts', async () => {
  const woman = await make(PERSON);
  await seedZine(null, (d) => { d.pages[LEFT].cutouts = [piece(woman, { size: 0.7, turn: 10 })]; });
  const o = track(await open(browser, 'desk', '/book/zine', { context: { acceptDownloads: true } }));
  await loaded(o.page);
  const dl = o.page.waitForEvent('download', { timeout: 120_000 });
  await o.page.locator('#zn-download').click();
  const file = path.join(SHOTS, 'cutouts-zine.pdf');
  await (await dl).saveAs(file);
  execFileSync('qlmanage', ['-t', '-s', '2400', '-o', SHOTS, file], { stdio: 'ignore' });
  const sheet = `data:image/png;base64,${fs.readFileSync(`${file}.png`).toString('base64')}`;

  // The left page cut from the printed sheet, upright, and the cut-out's alpha laid
  // where the zine places it on that page: the clear parts must print blue, the subject not.
  const READ = `async ({ sheet, panel, c, png }) => {
    const I = await import('/src/lib/zine/imposition.ts');
    const P = await import('/src/lib/zine/pieces.ts');
    const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    const img = await load(sheet), cut = await load(png);
    const r = I.panelRect(panel, img.naturalWidth, img.naturalHeight);
    const W = Math.round(r.w), H = Math.round(r.h);
    const page = document.createElement('canvas'); page.width = W; page.height = H;
    const g = page.getContext('2d');
    if (I.isFlipped(panel)) { g.translate(W, H); g.rotate(Math.PI); }
    g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, W, H);
    const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
    const m = mask.getContext('2d');
    const p = P.placed(c, { x: 0, y: 0, w: W, h: H });
    m.translate(p.cx, p.cy); m.rotate(p.rad); m.drawImage(cut, -p.w / 2, -p.h / 2, p.w, p.h);
    const a = m.getImageData(0, 0, W, H).data, px = g.getImageData(0, 0, W, H).data;
    const inside = (x, y) => { const l = P.toLocal(p, { x, y }); return Math.abs(l.x) < p.w / 2 - 3 && Math.abs(l.y) < p.h / 2 - 3; };
    const blue = (i) => Math.abs(px[i] - 0x1f) < 26 && Math.abs(px[i + 1] - 0x4a) < 26 && Math.abs(px[i + 2] - 0x9c) < 26;
    let clear = 0, clearBlue = 0, solid = 0, solidBlue = 0;
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      if (!inside(x, y)) continue;
      const i = (y * W + x) * 4;
      if (a[i + 3] === 0) { clear++; if (blue(i)) clearBlue++; }
      else if (a[i + 3] === 255) { solid++; if (blue(i)) solidBlue++; }
    }
    return { clear, clearBlue, solid, solidBlue, crop: page.toDataURL('image/png') };
  }`;
  const doc = readDoc();
  const got = (await o.page.evaluate(`(${READ})(${JSON.stringify({ sheet, panel: LEFT, c: doc.pages[LEFT].cutouts[0], png: `/api/zine/photo/${woman.key}` })})`)) as { clear: number; clearBlue: number; solid: number; solidBlue: number; crop: string };
  fs.writeFileSync(path.join(SHOTS, 'cutouts-pdf-page.png'), Buffer.from(got.crop.split(',')[1], 'base64'));
  console.log(`PDF: ${got.clearBlue}/${got.clear} clear samples print the page’s blue; ${got.solidBlue}/${got.solid} of the subject do`);
  assert.ok(got.clear > 500 && got.solid > 500, 'the cut-out has clear and solid parts on the page');
  assert.ok(got.clearBlue / got.clear > 0.97, 'the page shows through the clear parts');
  assert.ok(got.solidBlue / got.solid < 0.05, 'the subject prints over it');
  assert.deepEqual(o.problems, []);
});

test('removing the piece removes its file; Delete does the same', async () => {
  const a = await make(PERSON);
  const b = await make(PERSON2);
  await seedZine(null, (d) => { d.pages[LEFT].cutouts = [piece(a, { x: 0.3, size: 0.4 }), piece(b, { x: 0.72, size: 0.4 })]; });
  const o = await openSpread();
  const { page } = o;
  await page.waitForTimeout(800);
  assert.ok(fs.existsSync(cutFile(a.key)) && fs.existsSync(cutFile(b.key)));
  // Selected by a tap; Remove on its page's panel.
  const ga = await screenGeometry(page, readDoc().pages[LEFT].cutouts[0]);
  await page.mouse.click(ga.cx, ga.cy);
  await page.locator('[data-cut-remove]').click();
  await settled((d) => d.pages[LEFT].cutouts.length === 1);
  assert.ok(!fs.existsSync(cutFile(a.key)), 'its file is gone');
  assert.ok(fs.existsSync(cutFile(b.key)), 'the other stays');
  // The other by the Delete key.
  const gb = await screenGeometry(page, readDoc().pages[LEFT].cutouts[0]);
  await page.mouse.click(gb.cx, gb.cy);
  await page.keyboard.press('Delete');
  await settled((d) => d.pages[LEFT].cutouts.length === 0);
  assert.ok(!fs.existsSync(cutFile(b.key)), 'its file is gone too');
  assert.deepEqual(o.problems, []);
});
