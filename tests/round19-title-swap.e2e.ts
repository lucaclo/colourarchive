/**
 * #212: on a moving cover, while its subject hides the title, the title turns into the
 * kicker's words, and back on the next pass (lib/ui/title-swap.ts). Two moving photos are
 * made from drawn clips (no photographs): a tram that crosses the whole middle of the
 * frame, and a small one that stays in the top corner. Needs the throwaway server, ffmpeg
 * and the Command Line Tools (the cover's subject comes from Vision); see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4444 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-title-swap.e2e.ts
 *
 * E2E_KEEP=1 leaves the two photos (and the home cover) in the throwaway, and uses them
 * again on the next run.
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';

const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';
const TITLE = 'Colour Archive';
const ALBUM = 'Title swap e2e';
const PHONE = { context: { viewport: { width: 390, height: 844 } } };

// 1280 × 720, 5 s (the maker loops the first 4): an orange tram with cream windows on a
// blurred gradient, which Vision lifts as one solid subject.
const BG = 'gradients=s=1280x720:c0=0x203040:c1=0x405060:speed=0.01:seed=1,format=yuv420p';
const windows = (n: number, w: number, h: number, step: number) =>
  Array.from({ length: n }, (_, i) => `drawbox=x=${30 + i * step}:y=30:w=${w}:h=${h}:c=0xf0e0c0:t=fill`).join(',');
const CLIP = {
  // 1100 wide across the middle, left to right over the loop: it hides the title's box.
  cross: { name: 'title-swap-cross', fg: `color=c=0xd85a20:s=1100x300,format=yuv420p,${windows(5, 160, 120, 220)}`, at: "x='-1100+t*(2380/4)':y=210" },
  // 300 × 200 in the top-left corner, drifting a little: never near the title.
  aside: { name: 'title-swap-aside', fg: `color=c=0xd85a20:s=300x200,format=yuv420p,${windows(2, 110, 80, 130)}`, at: "x='20+t*60':y=20" },
};
type Kind = keyof typeof CLIP;
const clipFile = (k: Kind) => path.join(CLIPS, `${CLIP[k].name}.mp4`);
const made: Record<Kind, string> = { cross: '', aside: '' };
const KEEP = Boolean(process.env.E2E_KEEP);

let browser: Browser;
let api: APIRequestContext;
let homeBefore: string | null = null;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const ours = (): { id: string; filename: string }[] =>
  JSON.parse(fs.readFileSync(STORE(), 'utf8')).filter((p: { filename: string }) => p.filename.startsWith('title-swap-'));
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)), timeout: 600_000 });
const setHome = async (id: string | null) => assert.equal((await post('/api/cover', { id })).status(), 200);

type View = { slug: string; name: string; created: string };
const albums = async (): Promise<View[]> => (await (await api.get('/api/albums')).json()).albums;
/** A deleted album's slug is kept two minutes for Undo (#198); here it is free again at once. */
function forgetDeleted() {
  const file = path.join(DATA, '.archive', 'albums.json');
  if (!fs.existsSync(file)) return;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete data.deleted;
  fs.writeFileSync(file, JSON.stringify(data));
}

/** The test's album, then its photos, then their originals from the trash, so a rerun starts clean. */
async function cleanUp() {
  for (const a of await albums()) if (a.name === ALBUM) await post('/api/albums', { op: 'delete', slug: a.slug, created: a.created });
  forgetDeleted();
  for (const p of ours()) assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith('title-swap-')) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

/** A clip in, All brushed, Add: the new moving photo's id, its cover video made with a subject. */
async function makeMoving(k: Kind): Promise<string> {
  const o = track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', clipFile(k));
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  await o.page.locator(`${DIALOG} .mm-all`).click();
  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 300_000 });
  await o.page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  const id: string = body.results[0].id;
  const cover = await (await post('/api/motion/cover', { id })).json();
  assert.equal(cover.ok, true, `its cover: ${JSON.stringify(cover)}`);
  assert.equal(cover.cover.subject, true, `Vision lifted the ${k} tram`);
  await o.ctx.close();
  return id;
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  fs.mkdirSync(CLIPS, { recursive: true });
  for (const k of Object.keys(CLIP) as Kind[]) {
    if (fs.existsSync(clipFile(k))) continue;
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', BG, '-f', 'lavfi', '-i', CLIP[k].fg,
      '-filter_complex', `[0]gblur=sigma=10[bg];[bg][1]overlay=${CLIP[k].at}`,
      '-t', '5', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', clipFile(k),
    ]);
  }
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    homeBefore = JSON.parse(fs.readFileSync(path.join(DATA, '.archive/cover.json'), 'utf8')).id ?? null;
  } catch {}
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
  const kept = (k: Kind) => ours().find((p) => p.filename.startsWith(`${CLIP[k].name}.`))?.id;
  if (KEEP && kept('cross') && kept('aside')) {
    made.cross = kept('cross')!;
    made.aside = kept('aside')!;
    return;
  }
  await cleanUp();
  made.cross = await makeMoving('cross');
  made.aside = await makeMoving('aside');
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  if (!KEEP) {
    await setHome(homeBefore).catch(() => {});
    await cleanUp().catch(() => {});
  }
  await api?.dispose();
  await browser?.close();
});

/**
 * Watches the cover from now: each swap (the h1's class), with the share measured on
 * the frame it was made on, the h1's box at the time, and the words that show.
 */
async function record(page: Page) {
  await page.waitForSelector('.cover > .cover-depth.on', { timeout: 60_000 });
  await page.evaluate(() => {
    const h1 = document.getElementById('cover-title')!;
    const canvas = document.querySelector<HTMLCanvasElement>('.cover > .cover-depth')!;
    const w = window as unknown as { swaps: object[]; maxShare: number; samples: number };
    w.swaps = [];
    w.maxShare = 0;
    w.samples = 0;
    let last = h1.classList.contains('swapped');
    new MutationObserver(() => {
      const now = h1.classList.contains('swapped');
      if (now === last) return;
      last = now;
      const r = h1.getBoundingClientRect();
      w.swaps.push({ swapped: now, share: Number(canvas.dataset.share), box: [r.left, r.top, r.width, r.height].map(Math.round) });
    }).observe(h1, { attributes: true, attributeFilter: ['class'] });
    new MutationObserver(() => {
      w.samples++;
      w.maxShare = Math.max(w.maxShare, Number(canvas.dataset.share));
    }).observe(canvas, { attributes: true, attributeFilter: ['data-share'] });
  });
}
type Swap = { swapped: boolean; share: number; box: number[] };
const swaps = (page: Page) => page.evaluate(() => (window as unknown as { swaps: Swap[] }).swaps);
const seen = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { maxShare: number; samples: number };
  return { maxShare: w.maxShare, samples: w.samples };
});

/** What shows in the h1 now: the title, or the other words. */
const showing = (page: Page) => page.locator('#cover-title').evaluate((h1) => {
  const words = h1.querySelector('.title-words');
  const alt = h1.querySelector('.title-alt');
  return {
    swapped: h1.classList.contains('swapped'),
    words: words?.textContent ?? h1.textContent,
    wordsOpacity: words ? getComputedStyle(words).opacity : '1',
    alt: alt?.textContent ?? null,
    altShows: alt ? getComputedStyle(alt).visibility === 'visible' : false,
    altHidden: alt?.getAttribute('aria-hidden') ?? null,
    // Inside the title's own box: over nothing else on the cover.
    altFits: (() => {
      if (!alt) return null;
      const a = alt.getBoundingClientRect();
      const b = h1.getBoundingClientRect();
      return a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1;
    })(),
    share: Number(document.querySelector<HTMLElement>('.cover > .cover-depth')?.dataset.share ?? NaN),
  };
});
const heading = (page: Page) => page.locator('#cover-title').ariaSnapshot();

/** Wait until the page says so, polling, and the accessible name each time. */
async function until(page: Page, ok: (s: Awaited<ReturnType<typeof showing>>) => boolean, what: string, names: Set<string>, ms = 20_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    names.add(await heading(page));
    const s = await showing(page);
    if (ok(s)) return s;
    await page.waitForTimeout(40);
  }
  assert.fail(`timed out waiting for ${what}`);
}

/**
 * Over two loops on this page: the words change, only on frames where the subject
 * covered at least 90% of the title's box, the h1 never changes size and its name
 * stays the title. Shots of the title and, once it's back in view, the other words.
 */
async function swapsOnCover(page: Page, title: string, words: string, shot: string) {
  await record(page);
  const names = new Set<string>();
  // The title, in view, before the first pass.
  const before = await until(page, (s) => !s.swapped && s.share < 0.3, 'the title in view', names);
  assert.equal(before.words, title);
  await page.screenshot({ path: path.join(SHOTS, `title-swap-title-${shot}.png`) });
  // The first pass: hidden, the other words; then back in view, still the other words.
  const after = await until(page, (s) => s.swapped && s.share < 0.3, 'the other words in view', names);
  assert.deepEqual(
    { words: after.words, opacity: after.wordsOpacity, alt: after.alt, altShows: after.altShows, altHidden: after.altHidden, altFits: after.altFits },
    { words: title, opacity: '0', alt: words, altShows: true, altHidden: 'true', altFits: true },
  );
  await page.screenshot({ path: path.join(SHOTS, `title-swap-words-${shot}.png`) });
  // The next pass swaps back to the title.
  await until(page, (s) => !s.swapped, 'the title again', names);
  // Watch one more loop.
  const end = Date.now() + 4_500;
  while (Date.now() < end) {
    names.add(await heading(page));
    await page.waitForTimeout(100);
  }

  const all = await swaps(page);
  assert.ok(all.length >= 2, `it swapped and back: ${JSON.stringify(all)}`);
  for (const s of all) assert.ok(s.share >= 0.9, `swapped only while hidden: ${JSON.stringify(s)}`);
  assert.equal(new Set(all.map((s) => s.box.join())).size, 1, `the h1 kept its box: ${JSON.stringify(all)}`);
  assert.deepEqual([...names], [`- heading "${title}" [level=1]`], 'its accessible name stays the title');
  return all;
}

test('the tram hides the title: it turns into the photo count, and back, only while hidden (1440)', async () => {
  await setHome(made.cross);
  const o = track(await open(browser, 'desk', '/'));
  const count = (await o.page.locator('.cover-kicker').textContent())!.split('·')[0].trim();
  assert.match(count, /^[\d,]+ photographs/, "the kicker’s count");
  const all = await swapsOnCover(o.page, TITLE, count, '1440');
  console.log(`# 1440: ${all.length} swaps, shares ${all.map((s) => s.share).join(' ')}`);
  assert.deepEqual(o.problems, []);
});

test('the same on a phone (390)', async () => {
  await setHome(made.cross);
  const o = track(await open(browser, 'phone', '/', PHONE));
  const count = (await o.page.locator('.cover-kicker').textContent())!.split('·')[0].trim();
  const all = await swapsOnCover(o.page, TITLE, count, '390');
  console.log(`# 390: ${all.length} swaps, shares ${all.map((s) => s.share).join(' ')}`);
  assert.deepEqual(o.problems, []);
});

test('an album’s cover: its own name and count', async () => {
  forgetDeleted();
  const res = await post('/api/albums', { op: 'create', name: ALBUM, photos: [made.cross] });
  const { album } = await res.json();
  assert.ok(album?.slug, 'the album was made');
  const o = track(await open(browser, 'desk', `/album/${album.slug}`));
  assert.equal((await o.page.locator('.cover-kicker').textContent())!.trim(), '1 photograph');
  await swapsOnCover(o.page, ALBUM, '1 photograph', 'album-1440');
  assert.deepEqual(o.problems, []);
});

test('a subject that never reaches the title keeps the title', async () => {
  await setHome(made.aside);
  for (const [size, opts] of [['desk', {}], ['phone', PHONE]] as const) {
    const o = track(await open(browser, size, '/', opts));
    await record(o.page);
    await o.page.waitForTimeout(9_000); // two loops and more
    const { maxShare, samples } = await seen(o.page);
    assert.ok(samples > 20, `measured as it played (${samples})`);
    assert.ok(maxShare < 0.9, `never hidden: ${maxShare}`);
    assert.deepEqual(await swaps(o.page), []);
    assert.deepEqual(await o.page.locator('#cover-title').evaluate((h1) => [h1.children.length, h1.textContent, h1.className]), [0, TITLE, ''], 'the h1 as it was');
    assert.deepEqual(o.problems, []);
  }
});

test('switching the cover, or leaving, puts the title back', async () => {
  await setHome(made.cross);
  const o = track(await open(browser, 'desk', '/'));
  await record(o.page);
  await until(o.page, (s) => s.swapped, 'the other words', new Set());
  // Another cover from the picker: the moving cover stops.
  await o.page.click('#brand');
  await o.page.getByRole('menuitem', { name: 'Cover', exact: true }).click();
  await o.page.locator(`#album-picker .pk-item[data-id="${made.aside}"]`).click();
  await o.page.waitForFunction(() => !document.querySelector('#cover-title .title-alt'), null, { timeout: 10_000 });
  assert.deepEqual(await o.page.locator('#cover-title').evaluate((h1) => [h1.children.length, h1.textContent, h1.className]), [0, TITLE, '']);
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: a still cover, the title as it is', async () => {
  await setHome(made.cross);
  const o = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await o.page.waitForSelector('#cover-photo .photo.on', { timeout: 30_000 });
  await o.page.waitForTimeout(5_000);
  assert.equal(await o.page.locator('.cover > .cover-depth').count(), 0, 'no moving subject');
  assert.deepEqual(await o.page.locator('#cover-title').evaluate((h1) => [h1.children.length, h1.textContent, h1.className]), [0, TITLE, '']);
  assert.deepEqual(o.problems, []);
});
