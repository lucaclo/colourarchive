/**
 * #219: in the Book's spreads, turning to a spread, a photo whose subject reaches its
 * edge lets the subject step out over the white paper, 3% larger, and fade back over
 * 400 ms. A subject inside its frame stays put; Reduce Motion and print show none.
 * Needs the throwaway server and the Command Line Tools (the mask); see tests/r13.ts.
 * The pictures come from the throwaway's Inspiration, uploaded to its archive for the
 * run and taken out after. Book saves and the background mask requests are mocked, so
 * book.json and the archive's own photos are never written.
 *
 *   E2E_ORIGIN=http://localhost:4453 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-step-out.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { request as pwRequest, type APIRequestContext, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened, SIZES } from './r13';
import { edgeReach, reachesAny, STEP_MS, STEP_SCALE } from '../src/lib/ui/book-step';

/** The man by the boat: his legs reach the bottom of the frame. */
const LEGS = '5970c8dc2db2310e';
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

let browser: Browser;
let api: APIRequestContext;
/** Lifted pictures, by whether their subject reaches the frame (a bordered plate shows all of it). */
const REACH: string[] = [];
const INSIDE: string[] = [];
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const IMG = () => path.join(DATA, '.archive/public/img');
const BOOK = () => path.join(DATA, '.archive/src/data/book.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
// The pictures are on the throwaway's Inspiration board too, under the same ids, so
// removing them from the archive takes the board's AVIFs with them: kept and put back.
const KEPT = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-step-'));
const boardFiles = () => fs.readdirSync(IMG()).filter((n) => IDS.some((id) => n.startsWith(`${id}-`)) && n.endsWith('.avif'));
let bookBefore: Buffer | null = null;

const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)) });

async function cleanUp() {
  const store: { id: string }[] = JSON.parse(fs.readFileSync(STORE(), 'utf8'));
  for (const p of store.filter((s) => IDS.includes(s.id))) assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => IDS.some((id) => n.includes(id))) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

/** Whether a mask's subject reaches its frame, read as the page reads it (200 px on the long side). */
async function reaches(png: string): Promise<boolean> {
  const { data, info } = await sharp(path.join(IMG(), path.basename(png)))
    .resize(200, 200, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return reachesAny(edgeReach(data, info.width, info.height, { x0: 0, y0: 0, x1: 1, y1: 1 }));
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  bookBefore = fs.readFileSync(BOOK());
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
    if (m.ok && m.mask) (await reaches(m.mask) ? REACH : INSIDE).push(id);
  }
  console.log(`subject reaches the frame: ${REACH.join(', ') || '-'}; inside it: ${INSIDE.join(', ') || '-'}`);
  assert.ok(REACH.length >= 1, 'at least one picture whose subject reaches its frame');
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  await cleanUp();
  for (const n of fs.readdirSync(KEPT)) fs.copyFileSync(path.join(KEPT, n), path.join(IMG(), n));
  fs.rmSync(KEPT, { recursive: true, force: true });
  if (bookBefore) assert.ok(fs.readFileSync(BOOK()).equals(bookBefore), 'book.json untouched');
  await api?.dispose();
  await browser?.close();
});

// ── The Book's spreads ──────────────────────────────────────────────────────

type Seen = { id: string; edges: string; added: number; removed?: number };

/**
 * Before the page runs: every stepping layer is logged as it comes and goes, and
 * held at its first frame while `window.__holdSteps` is set.
 */
const WATCH = `(() => {
  window.__steps = [];
  new MutationObserver((list) => {
    for (const m of list) {
      for (const n of m.addedNodes) {
        if (!(n instanceof HTMLElement) || !n.classList.contains('bs-step')) continue;
        const seen = { id: n.dataset.id, edges: n.dataset.edges, added: performance.now() };
        n.__seen = seen;
        window.__steps.push(seen);
        if (window.__holdSteps) for (const a of n.getAnimations()) { a.pause(); a.currentTime = 0; }
      }
      for (const n of m.removedNodes) if (n instanceof HTMLElement && n.__seen) n.__seen.removed = performance.now();
    }
  }).observe(document, { childList: true, subtree: true });
})()`;

/** The Book, Spreads showing, its saves and mask requests answered here. */
async function spreadsPage(size: keyof typeof SIZES, context: BrowserContextOptions = {}, hold = false) {
  const o = track(await open(browser, size, '/book', { context: { ...context }, wait: 300 }));
  const asked: string[] = [];
  await o.page.route('**/api/book', (route) => (route.request().method() === 'POST' ? route.fulfill({ json: { ok: true } }) : route.continue()));
  await o.page.route('**/api/cover/mask', (route) => {
    asked.push((route.request().postDataJSON() as { id: string }).id);
    return route.fulfill({ json: { ok: true, mask: null } });
  });
  await o.page.addInitScript(WATCH);
  if (hold) await o.page.addInitScript('window.__holdSteps = true');
  await o.page.reload({ waitUntil: 'load' });
  await o.page.waitForTimeout(800);
  await o.page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  await o.page.locator('[data-bookview="spreads"]').click();
  await o.page.waitForSelector('#book-spread-list .bs-spread');
  return { ...o, asked };
}

/** Bring the spread with this photo's page into view: turning to it. */
async function turnTo(page: Page, id: string) {
  await page.locator(`.bs-page[data-first="${id}"]`).evaluate((el) => el.closest('.bs-spread')!.scrollIntoView({ block: 'center' }));
}

const steps = (page: Page) => page.evaluate('window.__steps') as Promise<Seen[]>;
async function stepFor(page: Page, id: string, ms = 5000): Promise<Seen | undefined> {
  for (let t = 0; t < ms; t += 50) {
    const s = (await steps(page)).find((x) => x.id === id);
    if (s) return s;
    await page.waitForTimeout(50);
  }
  return undefined;
}

type Box = { left: number; top: number; right: number; bottom: number };
const plateBox = (page: Page, id: string) =>
  page.locator(`.bs-page[data-first="${id}"] img`).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }) as Promise<Box>;
const layerBox = (page: Page, id: string) =>
  page.locator(`.bs-step[data-id="${id}"]`).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  }) as Promise<Box>;

/** Clear of the plate's own anti-aliased edge: one device pixel at the 3× the shots use. */
const GAP = 1 / 3;
/** The band of paper past the plate on one edge, from GAP out to `reach` CSS px out. */
function band(b: Box, edge: string, reach: number) {
  const d = Math.max(GAP, reach - GAP);
  if (edge === 'left') return { x: b.left - GAP - d, y: b.top, width: d, height: b.bottom - b.top };
  if (edge === 'right') return { x: b.right + GAP, y: b.top, width: d, height: b.bottom - b.top };
  if (edge === 'top') return { x: b.left, y: b.top - GAP - d, width: b.right - b.left, height: d };
  return { x: b.left, y: b.bottom + GAP, width: b.right - b.left, height: d };
}
/**
 * How many device pixels of a band of the screen aren't the paper's white. Playwright
 * rounds a clip to whole CSS pixels, so a wider whole-pixel clip is taken and the
 * band read out of it.
 */
async function inked(page: Page, b: { x: number; y: number; width: number; height: number }): Promise<number> {
  const clip = { x: Math.floor(b.x) - 2, y: Math.floor(b.y) - 2, width: Math.ceil(b.width) + 5, height: Math.ceil(b.height) + 5 };
  const png = await page.screenshot({ clip });
  const { data, info } = await sharp(png).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const k = info.width / clip.width;
  const x0 = Math.ceil((b.x - clip.x) * k), x1 = Math.floor((b.x + b.width - clip.x) * k);
  const y0 = Math.ceil((b.y - clip.y) * k), y1 = Math.floor((b.y + b.height - clip.y) * k);
  let n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * info.width + x) * info.channels;
      if (Math.min(data[i], data[i + 1], data[i + 2]) < 230) n++;
    }
  }
  return n;
}

/** How far the held layer spills past the plate on its reached edges, and the ink found there. */
async function spill(page: Page, id: string, edges: string[]) {
  const plate = await plateBox(page, id);
  const layer = await layerBox(page, id);
  const past: Record<string, number> = {
    left: plate.left - layer.left, right: layer.right - plate.right, top: plate.top - layer.top, bottom: layer.bottom - plate.bottom,
  };
  const out: { edge: string; past: number; ink: number; size: number }[] = [];
  for (const edge of edges) {
    const size = edge === 'left' || edge === 'right' ? plate.right - plate.left : plate.bottom - plate.top;
    out.push({ edge, past: past[edge], size, ink: await inked(page, band(plate, edge, past[edge])) });
  }
  return { plate, layer, past, out };
}

// ── Tests ───────────────────────────────────────────────────────────────────

test('turning to a spread, an edge-reaching subject steps over the margin and is gone in about 500 ms', async () => {
  for (const id of REACH) {
    // Held at its first frame: 3% larger, over the paper.
    const held = await spreadsPage('desk', { deviceScaleFactor: 3 }, true);
    await turnTo(held.page, id);
    const seen = await stepFor(held.page, id);
    assert.ok(seen, `${id}: a layer stepped out`);
    const edges = seen.edges.split(' ').filter(Boolean);
    assert.ok(edges.length, `${id}: it names the edges reached`);
    const { plate, layer, past, out } = await spill(held.page, id, edges);
    near((layer.right - layer.left) / (plate.right - plate.left), STEP_SCALE, 0.002, `${id}: 3% larger`);
    near((layer.bottom - layer.top) / (plate.bottom - plate.top), STEP_SCALE, 0.002, `${id}: 3% larger`);
    // Grown away from the reached edge: it moves out by 3% of the plate, the edge
    // opposite stays put.
    const opposite: Record<string, string> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
    for (const e of out) {
      near(e.past, 0.03 * e.size, 0.5, `${id}: past the ${e.edge} edge by 3% of the plate (${e.size.toFixed(1)} px)`);
      if (!edges.includes(opposite[e.edge])) near(past[opposite[e.edge]], 0, 0.3, `${id}: the ${opposite[e.edge]} edge stays put`);
      assert.ok(e.ink > 0, `${id}: the subject shows on the paper past the ${e.edge} edge`);
    }
    console.log(`${id}: ${out.map((e) => `${e.edge} +${e.past.toFixed(2)} px of a ${e.size.toFixed(1)} px plate, ${e.ink} px inked`).join('; ')}`);
    // A landscape plate on a 1440 spread is about 137 px tall: 3% is about 4 px.
    if (id === LEGS) assert.ok(out.find((e) => e.edge === 'bottom')!.past >= 3.5, `${id}: the legs step at least 3.5 px over the paper`);
    // Not clipped by the page: the layer is in the spread, outside the page's box.
    assert.equal(await held.page.locator(`.bs-step[data-id="${id}"]`).evaluate((el) => el.parentElement!.classList.contains('bs-spread')), true);
    const row = held.page.locator(`.bs-spread:has(.bs-page[data-first="${id}"])`);
    await row.screenshot({ path: path.join(SHOTS, `step-out-${id}-1440-mid.png`) });
    assert.deepEqual(held.problems, []);

    // Let go: settled, the same paper is white again, and the layer has gone.
    await held.page.evaluate(`window.__holdSteps = false; for (const a of document.getAnimations()) if (a.effect?.target?.classList?.contains('bs-step')) a.play()`);
    await held.page.waitForTimeout(STEP_MS + 200);
    assert.equal(await held.page.locator('.bs-step').count(), 0, `${id}: gone once settled`);
    for (const e of out) assert.equal(await inked(held.page, band(plate, e.edge, e.past)), 0, `${id}: the ${e.edge} paper is white again`);
    await row.screenshot({ path: path.join(SHOTS, `step-out-${id}-1440-settled.png`) });
    await held.ctx.close();
    opened.pop();

    // Running freely: it shows at once and is gone in about 400 ms.
    const free = await spreadsPage('desk');
    await turnTo(free.page, id);
    assert.ok(await stepFor(free.page, id), `${id}: stepped out`);
    await free.page.waitForTimeout(STEP_MS + 100);
    const s = (await steps(free.page)).find((x) => x.id === id)!;
    assert.ok(s.removed !== undefined, `${id}: removed after about 500 ms`);
    const lasted = s.removed! - s.added;
    assert.ok(lasted >= STEP_MS - 50 && lasted <= STEP_MS + 150, `${id}: lasted ${lasted.toFixed(0)} ms`);
    assert.equal(await free.page.locator('.bs-step').count(), 0);
    assert.deepEqual(free.problems, []);
    await free.ctx.close();
    opened.pop();
  }
});

test('on a phone, the same step over the margin', async () => {
  const id = REACH.includes(LEGS) ? LEGS : REACH[0];
  const o = await spreadsPage('phone', { viewport: { width: 390, height: 844 } }, true);
  await turnTo(o.page, id);
  const seen = await stepFor(o.page, id);
  assert.ok(seen, 'a layer stepped out');
  const { out } = await spill(o.page, id, seen.edges.split(' '));
  for (const e of out) {
    assert.ok(e.past >= 2, `past the ${e.edge} edge by ${e.past.toFixed(2)} px`);
    assert.ok(e.ink > 0, `the subject shows on the paper past the ${e.edge} edge`);
  }
  console.log(`390: ${out.map((e) => `${e.edge} +${e.past.toFixed(2)} px, ${e.ink} px inked`).join('; ')}`);
  const row = o.page.locator(`.bs-spread:has(.bs-page[data-first="${id}"])`);
  await row.screenshot({ path: path.join(SHOTS, `step-out-${id}-390-mid.png`) });
  await o.page.evaluate(`for (const a of document.getAnimations()) a.play()`);
  await o.page.waitForTimeout(STEP_MS + 200);
  await row.screenshot({ path: path.join(SHOTS, `step-out-${id}-390-settled.png`) });
  assert.equal(await o.page.locator('.bs-step').count(), 0);
  assert.deepEqual(o.problems, []);
});

test('a subject inside its frame stays put; a photo with no mask asks once, in the background', async () => {
  // A lifted picture whose subject stays inside the frame, or else one given a
  // subject in the middle of its frame.
  const real = INSIDE[0];
  const id = real ?? REACH[0];
  const o = await spreadsPage('desk');
  let read = false;
  if (!real) {
    const middle = await sharp({ create: { width: 300, height: 200, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 0 } } })
      .composite([{ input: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="200"><ellipse cx="150" cy="100" rx="60" ry="70" fill="#fff"/></svg>') }])
      .png().toBuffer();
    await o.page.route(`**/img/${id}-cover-mask.png`, (route) => { read = true; return route.fulfill({ body: middle, contentType: 'image/png' }); });
  } else {
    o.page.on('request', (r) => { if (r.url().includes(`/img/${id}-cover-mask.png`)) read = true; });
  }
  // The page drew its spreads before the routes: draw them again.
  await o.page.locator('[data-bookview="list"]').click();
  await o.page.locator('[data-bookview="spreads"]').click();
  await turnTo(o.page, id);
  await o.page.waitForTimeout(1500);
  assert.ok(read, `${id}: its mask was read`);
  assert.equal((await steps(o.page)).filter((s) => s.id === id).length, 0, `${id}: nothing steps out (${real ? 'its own subject' : 'a subject in the middle'})`);

  // The archive's photos on the spreads seen have no mask yet: each asked once.
  assert.ok(o.asked.length > 0, 'photos without a mask asked for one');
  assert.equal(new Set(o.asked).size, o.asked.length, 'each once');
  for (const has of [...REACH, ...INSIDE]) assert.ok(!o.asked.includes(has), `${has} has its mask: not asked`);
  await o.page.locator('[data-bookview="list"]').click();
  await o.page.locator('[data-bookview="spreads"]').click();
  await o.page.waitForTimeout(800);
  assert.equal(new Set(o.asked).size, o.asked.length, 'still each once after Spreads is shown again');
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: nothing steps out', async () => {
  const o = await spreadsPage('desk', { reducedMotion: 'reduce' });
  for (const id of REACH) {
    await turnTo(o.page, id);
    await o.page.waitForTimeout(700);
  }
  await o.page.waitForTimeout(800);
  assert.deepEqual(await steps(o.page), []);
  assert.deepEqual(o.problems, []);
});

test('print: nothing steps out, and a layer caught mid-step doesn’t print', async () => {
  const id = REACH[0];
  // Turned to while printing: none is made.
  const printing = await spreadsPage('desk');
  await printing.page.emulateMedia({ media: 'print' });
  // Steps begun on screen before printing (an archive photo with its own mask on the
  // first spreads) finish first; only what comes after counts.
  await printing.page.waitForTimeout(STEP_MS + 200);
  await printing.page.evaluate('window.__steps = []');
  await printing.page.locator('[data-bookview="list"]').click();
  await printing.page.locator('[data-bookview="spreads"]').click();
  await turnTo(printing.page, id);
  await printing.page.waitForTimeout(1500);
  assert.deepEqual(await steps(printing.page), []);
  await printing.ctx.close();
  opened.pop();

  // One held mid-step on screen, then printed: hidden, and the printed page is the
  // same as with no layer at all. Only that spread is laid out, so it's page one.
  const o = await spreadsPage('desk', {}, true);
  await turnTo(o.page, id);
  assert.ok(await stepFor(o.page, id), 'held mid-step on screen');
  await o.page.addStyleTag({ content: `.book-head, .book-rhythm, .book-rhythm-note, .book-pagectl, nav, .tabbar, #cursor-ring, .bs-spread:not(:has(.bs-page[data-first="${id}"])) { display: none !important; }` });
  await o.page.emulateMedia({ media: 'print' });
  assert.equal(await o.page.locator(`.bs-step[data-id="${id}"]`).evaluate((el) => getComputedStyle(el).display), 'none');
  // page.pdf follows emulateMedia: left on print, as a real print is.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-step-pdf-'));
  const sheet = async (name: string) => {
    const file = path.join(dir, `${name}.pdf`);
    await o.page.pdf({ path: file, printBackground: true, width: '1440px', height: '1200px' });
    execFileSync('qlmanage', ['-t', '-s', '2400', '-o', dir, file], { stdio: 'ignore' });
    return sharp(`${file}.png`).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const withLayer = await sheet('with-layer');
  await o.page.evaluate(`document.querySelectorAll('.bs-step').forEach((el) => el.remove())`);
  const without = await sheet('without');
  assert.deepEqual([withLayer.info.width, withLayer.info.height], [without.info.width, without.info.height]);
  let differ = 0;
  for (let i = 0; i < withLayer.data.length; i++) if (Math.abs(withLayer.data[i] - without.data[i]) > 2) differ++;
  if (differ) for (const n of ['with-layer', 'without']) fs.copyFileSync(path.join(dir, `${n}.pdf.png`), path.join(SHOTS, `step-out-print-${n}.png`));
  assert.equal(differ, 0, 'the printed page is the same with the held layer as without');
  // And the spread is on it: the page is not blank paper.
  let dark = 0;
  for (let i = 0; i < without.data.length; i += 3) if (without.data[i] < 128) dark++;
  assert.ok(dark > 1000, 'the spread printed');
  fs.copyFileSync(path.join(dir, 'with-layer.pdf.png'), path.join(SHOTS, `step-out-${id}-print.png`));
  fs.rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(o.problems, []);
});

function near(got: number, want: number, eps: number, what: string) {
  assert.ok(Math.abs(got - want) <= eps, `${what}: ${got.toFixed(4)} ≈ ${want}`);
}
