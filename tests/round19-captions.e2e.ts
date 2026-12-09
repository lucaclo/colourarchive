/**
 * #217: a caption or title over a photo goes where the photo's subject isn't. On a
 * set of pictures with people, a photo put on a filling zine page and on the cover
 * moves its text to the place with the least subject under it; text placed by hand
 * stays put, and a page already made is never moved. The exported PDF shows the
 * text where the editor does. Needs the throwaway server and the Command Line Tools
 * (the mask); see tests/r13.ts. The pictures come from the throwaway's Inspiration,
 * uploaded to its archive for the run and taken out after.
 *
 *   E2E_ORIGIN=http://localhost:4447 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-captions.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import { freshDoc, type PhotoRef, type ZineDoc } from '../src/lib/zine/doc';
import { COVER_PANEL } from '../src/lib/zine/imposition';

/** Pictures with people in them; those whose subject the Mac lifts make the set. */
const PICS = [
  { id: '818a53de97c1232b', file: 'Greg-Girard-001-Tokyo-1976.818a53de97c1232b.jpg' }, // a guard on a platform
  { id: '2c568a47db619619', file: '4d83540e3a527c3587b3ca8c9511c155530e191c-2000x3006.2c568a47db619619.avif' }, // a man by a wall, upright
  { id: '5970c8dc2db2310e', file: '21c8d3a99ff7619cd8f5a458747622efedcfa6ad-3006x2000.5970c8dc2db2310e.avif' }, // a man by a boat
  { id: '501746f35d844be5', file: '753275708_18009819413936155_5352116710144668229_n.501746f35d844be5.jpg' }, // a figure at sunset
  { id: '1adaf557fb6801ff', file: 'Fan-Ho-1.1adaf557fb6801ff.avif' }, // four walking into the light
];
const IDS = PICS.map((p) => p.id);
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
/** The first spread's left page, made to fill so its caption sits on the photo. */
const PAGE = 6;
const CAPTION = 'Shinjuku, the last train home';
const TITLE = 'Night trains';
const MAX_OVER = 0.05;

let browser: Browser;
let api: APIRequestContext;
/** The pictures whose subject was lifted. */
const SET: string[] = [];
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const IMG = () => path.join(DATA, '.archive/public/img');
const ZINE = () => path.join(DATA, '.archive/zine.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
// The pictures are on the throwaway's Inspiration board too, under the same ids, so
// removing them from the archive takes the board's AVIFs with them: kept and put back.
const KEPT = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-captions-'));
const boardFiles = () => fs.readdirSync(IMG()).filter((n) => IDS.some((id) => n.startsWith(`${id}-`)) && n.endsWith('.avif'));
let zineBefore: Buffer | null = null;
let zineBakBefore: Buffer | null = null;

const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)) });

async function cleanUp() {
  const store: { id: string }[] = JSON.parse(fs.readFileSync(STORE(), 'utf8'));
  for (const p of store.filter((s) => IDS.includes(s.id))) assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => IDS.some((id) => n.includes(id))) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

const readMaybe = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f) : null);
const putBack = (f: string, b: Buffer | null) => (b ? fs.writeFileSync(f, b) : fs.rmSync(f, { force: true }));

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  zineBefore = readMaybe(ZINE());
  zineBakBefore = readMaybe(`${ZINE()}.bak`);
  for (const n of boardFiles()) fs.copyFileSync(path.join(IMG(), n), path.join(KEPT, n));
  await cleanUp();
  for (const { id, file } of PICS) {
    const r = await api.post('/api/upload', {
      headers: { origin: ORIGIN },
      multipart: { photos: { name: file, mimeType: 'image/jpeg', buffer: fs.readFileSync(path.join(DATA, 'Inspiration', file)) } },
      timeout: 300_000,
    });
    const body = await r.json();
    assert.equal(body.results?.[0]?.id, id, `uploaded ${file}: ${JSON.stringify(body).slice(0, 200)}`);
    const m = await (await post('/api/cover/mask', { id })).json();
    if (m.ok && m.mask) SET.push(id);
  }
  assert.ok(SET.length >= 3, `at least three pictures with a subject: ${SET.join(', ')}`);
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  putBack(ZINE(), zineBefore);
  putBack(`${ZINE()}.bak`, zineBakBefore);
  await cleanUp();
  for (const n of fs.readdirSync(KEPT)) fs.copyFileSync(path.join(KEPT, n), path.join(IMG(), n));
  fs.rmSync(KEPT, { recursive: true, force: true });
  await api?.dispose();
  await browser?.close();
});

// ── The zine on disk ────────────────────────────────────────────────────────


/** A zine with the first spread's left page filling and captioned, and a titled cover, no photos yet. */
function seedZine(edit?: (d: ZineDoc) => void) {
  const d = freshDoc();
  d.pages[PAGE].fit = 'fill';
  d.pages[PAGE].border = 'none';
  d.pages[PAGE].caption = CAPTION;
  d.cover.title = TITLE;
  edit?.(d);
  fs.writeFileSync(ZINE(), JSON.stringify(d));
  fs.rmSync(`${ZINE()}.bak`, { force: true });
}

const loaded = (page: Page) => page.waitForSelector('html[data-zine-loaded]', { timeout: 20_000 });

/** Wait until the saved zine passes `ok` and stops changing (the text is placed after the Mac answers). */
async function settled(ok: (d: ZineDoc) => boolean): Promise<ZineDoc> {
  let last = '';
  let same = 0;
  for (let i = 0; i < 120; i++) {
    const raw = fs.existsSync(ZINE()) ? fs.readFileSync(ZINE(), 'utf8') : '';
    if (raw && ok(JSON.parse(raw))) {
      same = raw === last ? same + 1 : 0;
      if (same >= 6) return JSON.parse(raw);
    }
    last = raw;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('the zine never settled');
}

async function pick(page: Page, slide: number, where: string, id: string) {
  await page.locator(`#zn-rail [data-go="${slide}"]`).click();
  await page.locator(`[data-pick="${where}"]`).click();
  await page.locator(`#zn-pickgrid [data-photo="${id}"]`).click();
}

/** An archive photo as the zine refers to it, from the page's own list. */
async function refFor(page: Page, id: string): Promise<PhotoRef> {
  const p = (await page.evaluate(`JSON.parse(document.getElementById('zn-data').textContent).chapters.flatMap((c) => c.photos).find((p) => p.id === ${JSON.stringify(id)})`)) as { id: string; w: number; h: number; thumb: string; full: string };
  assert.ok(p, `${id} is in the book`);
  return { kind: 'archive', id, thumb: p.thumb, full: p.full, w: p.w, h: p.h, panX: 0, panY: 0 };
}

// ── Measuring ───────────────────────────────────────────────────────────────

interface Measure { over: number; box: { x: number; y: number; w: number; h: number } | null; subject: number; low: number }

/**
 * How much of the subject the text covers on one page of a saved zine: the page
 * drawn by the zine's own code with and without its text (on a flat grey) gives the
 * text's box; the page drawn with the mask in place of the photo (white on black)
 * gives the subject, scaled and cropped as it prints. The text's spot can be
 * overridden, to see what the default would have covered.
 */
const MEASURE = `async ({ doc, panel, maskUrl, spot }) => {
  const R = await import('/src/lib/zine/render.ts');
  const D = await import('/src/lib/zine/doc.ts');
  const I = await import('/src/lib/zine/imposition.ts');
  const W = 600, H = Math.round(W / I.pageAspect(doc.paper));
  const mask = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = maskUrl; });
  const text = panel === I.COVER_PANEL ? 'cover' : panel === I.BACK_PANEL ? 'back' : null;
  const variant = (withText, tone) => {
    const d = D.reviveDoc(structuredClone(doc));
    d.pages[panel].tone = tone;
    const style = text ? d[text] : d.pages[panel];
    if (spot) Object.assign(style, spot);
    if (!withText) { if (text) { style.title = ''; style.subtitle = ''; style.author = ''; } else style.caption = ''; }
    return d;
  };
  const draw = (d, image) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    R.drawPage(g, d, panel, 0, 0, W, H, { image, hints: false });
    return g.getImageData(0, 0, W, H).data;
  };
  const a = draw(variant(true, '#808080'), () => null);
  const b = draw(variant(false, '#808080'), () => null);
  const m = draw(variant(false, '#000000'), () => mask);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  let all = 0, under = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = m[(y * W + x) * 4];
    all += v;
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) under += v;
  }
  const box = x1 < 0 ? null : { x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H };
  // Readability: the photo itself under the text's box, each pixel's WCAG contrast with
  // the text's colour; the share under 3:1. A plate behind the text reads anywhere.
  const style = text ? doc[text] : doc.pages[panel];
  let low = 0;
  if (style.plate === 'none' && x1 >= 0) {
    const pic = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = doc.pages[panel].photo.thumb; });
    const p = draw(variant(false, '#000000'), () => pic);
    const lin = (c) => (c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    const L = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
    const hex = D.inkOf(style.ink).hex;
    const t = L(parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16));
    let n = 0;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const i = (y * W + x) * 4, l = L(p[i], p[i + 1], p[i + 2]);
      n++;
      if ((Math.max(l, t) + 0.05) / (Math.min(l, t) + 0.05) < 3) low++;
    }
    low /= n;
  }
  return { over: all ? under / all : 0, box, subject: all / 255 / (W * H), low };
}`;

const measure = (page: Page, doc: ZineDoc, panel: number, id: string, spot?: { align: string; valign: string }): Promise<Measure> =>
  page.evaluate(`(${MEASURE})(${JSON.stringify({ doc, panel, maskUrl: `/img/${id}-cover-mask.png`, spot: spot ?? null })})`) as Promise<Measure>;

/** A chosen spot may be no harder to read than the default by more than this, unless it is readable outright. */
const READ_SLACK = 0.05;
/** Readable outright: under this share of the text's box is below 3:1 with the text. */
const READ_OK = 0.2;

const pct = (n: number) => `${(n * 100).toFixed(1)}%`;

// ── Tests ───────────────────────────────────────────────────────────────────

test('a photo with people put on a filling page and on the cover: its text keeps off them', async () => {
  const report: string[] = [];
  for (const id of SET) {
    seedZine();
    const o = track(await open(browser, 'desk', '/book/zine'));
    await loaded(o.page);
    await pick(o.page, 1, `page.${PAGE}`, id);
    await settled((d) => d.pages[PAGE].photo?.id === id);
    await pick(o.page, 0, `page.${COVER_PANEL}`, id);
    const doc = await settled((d) => d.pages[COVER_PANEL].photo?.id === id);

    for (const [panel, slide, style] of [[PAGE, 1, doc.pages[PAGE]], [COVER_PANEL, 0, doc.cover]] as const) {
      const got = await measure(o.page, doc, panel, id);
      const fallback = panel === PAGE ? { align: 'center', valign: 'bottom' } : { align: 'center', valign: 'middle' };
      const was = await measure(o.page, doc, panel, id, fallback);
      report.push(`| ${id} | ${panel === PAGE ? 'page' : 'cover'} | ${style.align}/${style.valign}${style.auto ? ' (chosen)' : ''} | ${pct(got.over)} | ${pct(got.low)} | ${pct(was.over)} | ${pct(was.low)} |`);
      assert.ok(got.box, `${id} panel ${panel}: the text was found`);
      assert.ok(got.over <= MAX_OVER, `${id} panel ${panel}: the text covers ${pct(got.over)} of the subject, at ${style.align}/${style.valign}`);
      assert.ok(got.over <= Math.max(was.over, 0.02) + 1e-9, `${id} panel ${panel}: no more of the subject than where it was, past 2%`);
      assert.ok(got.low <= was.low + READ_SLACK || got.low <= READ_OK,
        `${id} panel ${panel}: as readable as the default (${pct(got.low)} of the box under 3:1, default ${pct(was.low)})`);
      await o.page.locator(`#zn-rail [data-go="${slide}"]`).click();
      await o.page.waitForTimeout(600);
      await o.page.locator('#zn-canvas').screenshot({ path: path.join(SHOTS, `captions-${id}-${panel === PAGE ? 'page' : 'cover'}.png`) });
    }
    assert.deepEqual(o.problems, []);
    await o.ctx.close();
    opened.pop();
  }
  console.log(['| picture | place | spot | subject | low contrast | default subject | default low contrast |', ...report].join('\n'));
});

test('a caption moved by hand stays where it was put, after a reload and a new photo', async () => {
  const [first, second] = SET;
  seedZine();
  const o = track(await open(browser, 'desk', '/book/zine'));
  await loaded(o.page);
  await pick(o.page, 1, `page.${PAGE}`, first);
  await settled((d) => d.pages[PAGE].photo?.id === first);

  // Top right, by hand.
  await o.page.locator(`details.zn-group[data-group="Text"][data-prefix="page.${PAGE}"] > summary`).click();
  await o.page.locator(`[data-set="page.${PAGE}.valign"][data-value="top"]`).click();
  await o.page.locator(`[data-set="page.${PAGE}.align"][data-value="right"]`).click();
  let doc = await settled((d) => d.pages[PAGE].valign === 'top' && d.pages[PAGE].align === 'right');
  assert.equal(doc.pages[PAGE].auto, undefined, 'placed by hand');

  await o.page.reload({ waitUntil: 'load' });
  await loaded(o.page);
  await o.page.locator('#zn-rail [data-go="1"]').click();
  await o.page.locator(`details.zn-group[data-group="Text"][data-prefix="page.${PAGE}"] > summary`).click();
  assert.equal(await o.page.locator(`[data-set="page.${PAGE}.valign"][data-value="top"]`).getAttribute('aria-checked'), 'true');
  assert.equal(await o.page.locator(`[data-set="page.${PAGE}.align"][data-value="right"]`).getAttribute('aria-checked'), 'true');

  // Another photo in its place: the caption stays where it was put.
  await pick(o.page, 1, `page.${PAGE}`, second);
  doc = await settled((d) => d.pages[PAGE].photo?.id === second);
  assert.deepEqual([doc.pages[PAGE].align, doc.pages[PAGE].valign, doc.pages[PAGE].auto], ['right', 'top', undefined]);
  assert.deepEqual(o.problems, []);
});

test('a page already made keeps its caption where it is', async () => {
  const id = SET[0];
  const probe = track(await open(browser, 'desk', '/book/zine'));
  await loaded(probe.page);
  const ref = await refFor(probe.page, id);
  seedZine((d) => {
    d.pages[PAGE].photo = ref;
    d.pages[COVER_PANEL].photo = ref;
  });
  const before = fs.readFileSync(ZINE(), 'utf8');
  const o = track(await open(browser, 'desk', '/book/zine'));
  await loaded(o.page);
  await o.page.locator('#zn-rail [data-go="1"]').click();
  await o.page.waitForTimeout(2500);
  const maskAsks = await o.page.evaluate(`performance.getEntriesByType('resource').filter((e) => e.name.endsWith('/api/cover/mask')).length`);
  assert.equal(maskAsks, 0, 'nothing asked of the Mac');
  assert.equal(fs.readFileSync(ZINE(), 'utf8'), before, 'nothing moved, nothing saved');
  assert.deepEqual([...probe.problems, ...o.problems], []);
});

test('the exported PDF has the text where the editor shows it', async () => {
  const id = SET[0];
  seedZine();
  const o = track(await open(browser, 'desk', '/book/zine', { context: { acceptDownloads: true } }));
  await loaded(o.page);
  await pick(o.page, 1, `page.${PAGE}`, id);
  await settled((d) => d.pages[PAGE].photo?.id === id);
  await pick(o.page, 0, `page.${COVER_PANEL}`, id);
  const doc = await settled((d) => d.pages[COVER_PANEL].photo?.id === id);
  assert.ok(doc.pages[PAGE].auto || doc.cover.auto, 'the test photo moved some text');

  const dl = o.page.waitForEvent('download', { timeout: 120_000 });
  await o.page.locator('#zn-download').click();
  const file = path.join(SHOTS, 'captions-zine.pdf');
  await (await dl).saveAs(file);
  // Quick Look renders the PDF's page itself at this size (sips rasterises at 72 dpi and scales up, too soft to compare).
  execFileSync('qlmanage', ['-t', '-s', '2400', '-o', SHOTS, file], { stdio: 'ignore' });
  const png = `${file}.png`;
  const sheet = `data:image/png;base64,${fs.readFileSync(png).toString('base64')}`;

  // Each page cut from the printed sheet (turned upright), beside the same page as the
  // editor draws it from the saved zine: the text's box must look the same in both.
  const COMPARE = `async ({ doc, sheet, panels, fallback }) => {
    const R = await import('/src/lib/zine/render.ts');
    const D = await import('/src/lib/zine/doc.ts');
    const I = await import('/src/lib/zine/imposition.ts');
    const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u; });
    const img = await load(sheet);
    const d = D.reviveDoc(doc);
    const photos = new Map();
    for (const p of D.photosInDoc(d)) photos.set(p.full, await load(p.full));
    const out = [];
    for (const panel of panels) {
      const r = I.panelRect(panel, img.naturalWidth, img.naturalHeight);
      const W = Math.round(r.w), H = Math.round(r.h);
      const cut = document.createElement('canvas'); cut.width = W; cut.height = H;
      const g = cut.getContext('2d');
      if (I.isFlipped(panel)) { g.translate(W, H); g.rotate(Math.PI); }
      g.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, W, H);
      const ed = document.createElement('canvas'); ed.width = W; ed.height = H;
      const e = ed.getContext('2d');
      R.drawPage(e, d, panel, 0, 0, W, H, { image: (p) => photos.get(p.full) ?? null, hints: false });
      const plain = document.createElement('canvas'); plain.width = W; plain.height = H;
      const pd = D.reviveDoc(structuredClone(doc));
      if (panel === I.COVER_PANEL) pd.cover.title = ''; else pd.pages[panel].caption = '';
      R.drawPage(plain.getContext('2d'), pd, panel, 0, 0, W, H, { image: (p) => photos.get(p.full) ?? null, hints: false });
      // What the text adds to the page, in the printed page and in the editor's: each less the
      // page drawn without text, in luminance at half size. Where the editor has text, the
      // printed page's difference should follow it (correlation near 1); text drawn anywhere
      // else would leave only noise there (near 0).
      const sw = Math.round(W / 2), sh = Math.round(H / 2);
      const lum = (src) => {
        const s = document.createElement('canvas'); s.width = sw; s.height = sh;
        const sg = s.getContext('2d'); sg.imageSmoothingQuality = 'high'; sg.drawImage(src, 0, 0, sw, sh);
        const px = sg.getImageData(0, 0, sw, sh).data, l = new Float32Array(sw * sh);
        for (let i = 0; i < l.length; i++) l[i] = 0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2];
        return l;
      };
      // The same text at the layout's default spot, for comparison.
      const alt = document.createElement('canvas'); alt.width = W; alt.height = H;
      const ad = D.reviveDoc(structuredClone(doc));
      Object.assign(panel === I.COVER_PANEL ? ad.cover : ad.pages[panel], fallback[panel]);
      R.drawPage(alt.getContext('2d'), ad, panel, 0, 0, W, H, { image: (p) => photos.get(p.full) ?? null, hints: false });
      const A = lum(cut), B = lum(ed), P = lum(plain), F = lum(alt);
      const boxOf = (X) => {
        let x0 = sw, y0 = sh, x1 = -1, y1 = -1, n = 0;
        for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
          if (Math.abs(X[y * sw + x] - P[y * sw + x]) <= 30) continue;
          n++;
          if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        return { x0: Math.max(0, x0 - 6), y0: Math.max(0, y0 - 6), x1: Math.min(sw - 1, x1 + 6), y1: Math.min(sh - 1, y1 + 6), n };
      };
      const box = boxOf(B), def = boxOf(F);
      let ab = 0, aa = 0, bb = 0;
      for (let y = box.y0; y <= box.y1; y++) for (let x = box.x0; x <= box.x1; x++) {
        const i = y * sw + x, a = A[i] - P[i], b = B[i] - P[i];
        ab += a * b; aa += a * a; bb += b * b;
      }
      // How much the printed page differs from the page without text, per pixel, in a box.
      const energy = (k) => {
        let e = 0, m = 0;
        for (let y = k.y0; y <= k.y1; y++) for (let x = k.x0; x <= k.x1; x++) { const i = y * sw + x; e += (A[i] - P[i]) ** 2; m++; }
        return m ? e / m : 0;
      };
      const apart = box.x1 < def.x0 || def.x1 < box.x0 || box.y1 < def.y0 || def.y1 < box.y0;
      out.push({ panel, editor: box.n ? { x: box.x0 / sw, y: box.y0 / sh, w: (box.x1 - box.x0 + 1) / sw, h: (box.y1 - box.y0 + 1) / sh } : null, pixels: box.n,
        r: aa && bb ? ab / Math.sqrt(aa * bb) : 0, here: energy(box), atDefault: apart ? energy(def) : null, side: (() => {
        const both = document.createElement('canvas'); both.width = W * 2 + 10; both.height = H;
        const bg = both.getContext('2d'); bg.fillStyle = '#fff'; bg.fillRect(0, 0, both.width, H);
        bg.drawImage(cut, 0, 0); bg.drawImage(ed, W + 10, 0);
        return both.toDataURL('image/png');
      })() });
    }
    return out;
  }`;
  const got = (await o.page.evaluate(`(${COMPARE})(${JSON.stringify({ doc, sheet, panels: [PAGE, COVER_PANEL], fallback: { [PAGE]: { align: "center", valign: "bottom" }, [COVER_PANEL]: { align: "center", valign: "middle" } } })})`)) as {
    panel: number; editor: Measure['box']; pixels: number; r: number; here: number; atDefault: number | null; side: string;
  }[];
  for (const g of got) {
    fs.writeFileSync(path.join(SHOTS, `captions-pdf-vs-editor-${g.panel === PAGE ? 'page' : 'cover'}.png`), Buffer.from(g.side.split(',')[1], 'base64'));
    console.log(`PDF panel ${g.panel}: text at ${JSON.stringify(g.editor)}, ${g.pixels} px; the PDF follows it with r = ${g.r.toFixed(2)}; text signal there ${g.here.toFixed(0)}, at the default spot ${g.atDefault?.toFixed(0) ?? '(same place)'}`);
    assert.ok(g.editor && g.pixels > 20, `panel ${g.panel}: the editor draws text`);
    assert.ok(g.r > 0.4, `panel ${g.panel}: the PDF's text follows the editor's (r = ${g.r.toFixed(2)})`);
    if (g.atDefault !== null) assert.ok(g.here > g.atDefault * 4, `panel ${g.panel}: the PDF has the text at the chosen spot, not the default (${g.here.toFixed(0)} vs ${g.atDefault.toFixed(0)})`);
  }
  assert.deepEqual(o.problems, []);
});
