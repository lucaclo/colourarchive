/**
 * #214: Plays as you scroll. With the Cover picker's switch on, a moving cover stands
 * still, the first screen of scrolling seeks it through, forward and back
 * (lib/ui/cover-scroll.ts), from a cover file with a keyframe every 4 frames
 * (lib/motion/cover.ts). A moving photo is made from a drawn tram clip, as in
 * tests/round19-title-swap.e2e.ts. Needs the throwaway server, ffmpeg and the Command
 * Line Tools; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4451 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-scroll-play.e2e.ts
 *
 * E2E_KEEP=1 leaves the photo (and the home cover) in the throwaway, and uses it again.
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type APIRequestContext, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { ORIGIN, DATA, SIZES, launch, type Opened } from './r13';

const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';
const ALBUM = 'Scroll play e2e';
const SWITCH = 'Plays as you scroll';
const PHONE = { context: { viewport: { width: 390, height: 844 } } };
const KEEP = Boolean(process.env.E2E_KEEP);

// The title-swap tram: 1100 wide, left to right across the middle over the 4 s loop.
const BG = 'gradients=s=1280x720:c0=0x203040:c1=0x405060:speed=0.01:seed=1,format=yuv420p';
const windows = Array.from({ length: 5 }, (_, i) => `drawbox=x=${30 + i * 220}:y=30:w=160:h=120:c=0xf0e0c0:t=fill`).join(',');
const CLIP = path.join(CLIPS, 'scroll-play-cross.mp4');

let browser: Browser;
let api: APIRequestContext;
let homeBefore: string | null = null;
let id = '';
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const IMG = () => path.join(DATA, '.archive', 'public', 'img');
const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const COVER_JSON = () => path.join(DATA, '.archive/cover.json');
type Stored = { id: string; filename: string; motion?: { cover?: { mp4: string; gop?: number; subject: boolean } } };
const ours = (): Stored[] => JSON.parse(fs.readFileSync(STORE(), 'utf8')).filter((p: Stored) => p.filename.startsWith('scroll-play-'));
const coverOf = () => ours().find((p) => p.id === id)?.motion?.cover;
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)), timeout: 600_000 });
const setHome = async (to: string | null) => assert.equal((await post('/api/cover', { id: to })).status(), 200);
const setHomeScroll = async (on: boolean) => assert.equal((await post('/api/cover', { scroll: on })).status(), 200);
const homeJson = () => JSON.parse(fs.readFileSync(COVER_JSON(), 'utf8'));

type View = { slug: string; name: string; created: string; coverScroll?: true };
const albums = async (): Promise<View[]> => (await (await api.get('/api/albums')).json()).albums;
function forgetDeleted() {
  const file = path.join(DATA, '.archive', 'albums.json');
  if (!fs.existsSync(file)) return;
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete data.deleted;
  fs.writeFileSync(file, JSON.stringify(data));
}

async function cleanUp() {
  for (const a of await albums()) if (a.name === ALBUM) await post('/api/albums', { op: 'delete', slug: a.slug, created: a.created });
  forgetDeleted();
  for (const p of ours()) assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith('scroll-play-')) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

/** The clip in, All brushed, Add; its cover video made (as the page asks for it the first time), with a subject. */
async function makeMoving(): Promise<string> {
  const o = track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', CLIP);
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  await o.page.locator(`${DIALOG} .mm-all`).click();
  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 300_000 });
  await o.page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  const made: string = body.results[0].id;
  const cover = await (await post('/api/motion/cover', { id: made })).json();
  assert.equal(cover.ok, true, `its cover: ${JSON.stringify(cover)}`);
  assert.equal(cover.cover.subject, true, 'Vision lifted the tram');
  await o.ctx.close();
  return made;
}

/**
 * r13's open, with /img served from the throwaway answering Range requests: a video
 * served whole (a plain 200) can't be sought in Chrome, every seek lands on 0, as it
 * does from the app's own servers.
 */
async function open(browser: Browser, size: keyof typeof SIZES, urlPath: string, opts: { context?: BrowserContextOptions } = {}): Promise<Opened> {
  const ctx = await browser.newContext({ ...SIZES[size], ignoreHTTPSErrors: true, serviceWorkers: 'block', ...(opts.context ?? {}) });
  await ctx.route(`${ORIGIN}/img/**`, (route) => {
    const file = path.join(IMG(), decodeURIComponent(new URL(route.request().url()).pathname.slice('/img/'.length)));
    if (!fs.existsSync(file)) return route.fallback();
    const range = /bytes=(\d+)-(\d*)/.exec(route.request().headers().range ?? '');
    if (!range) return route.fulfill({ path: file, headers: { 'accept-ranges': 'bytes' } });
    const body = fs.readFileSync(file);
    const start = Number(range[1]);
    const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    return route.fulfill({
      status: 206,
      headers: { 'content-type': file.endsWith('.mp4') ? 'video/mp4' : 'application/octet-stream', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${body.length}` },
      body: body.subarray(start, end + 1),
    });
  });
  await ctx.addInitScript('window.__name = (f) => f'); // tsx names the functions passed to evaluate (known-issues)
  const page = await ctx.newPage();
  const problems: string[] = [];
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.url().startsWith(ORIGIN) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url().slice(ORIGIN.length)}`);
  });
  await page.goto(ORIGIN + urlPath, { waitUntil: 'load', timeout: 60_000 });
  await page.waitForTimeout(1200);
  await page.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  return { page, ctx, problems };
}

/** Which frames of a file are keyframes. */
function keyframes(file: string): number[] {
  const out = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'frame=key_frame', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return out.trim().split('\n').map((line) => Number(line.split(',')[0])); // the first may carry side data
}
const coverFile = () => path.join(IMG(), `${id}-cover.mp4`);
const BEFORE_COPY = () => path.join(IMG(), `${id}-cover-before.mp4`);

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  fs.mkdirSync(CLIPS, { recursive: true });
  if (!fs.existsSync(CLIP)) {
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', BG, '-f', 'lavfi', '-i', `color=c=0xd85a20:s=1100x300,format=yuv420p,${windows}`,
      '-filter_complex', "[0]gblur=sigma=10[bg];[bg][1]overlay=x='-1100+t*(2380/4)':y=210",
      '-t', '5', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', CLIP,
    ]);
  }
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    homeBefore = homeJson().id ?? null;
  } catch {}
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
  const kept = ours()[0]?.id;
  if (KEEP && kept) id = kept;
  else {
    await cleanUp();
    id = await makeMoving();
  }
  await setHome(id);
  await setHomeScroll(false);
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  fs.rmSync(BEFORE_COPY(), { force: true });
  if (!KEEP) {
    await setHomeScroll(false).catch(() => {});
    await setHome(homeBefore).catch(() => {});
    await cleanUp().catch(() => {});
  }
  await api?.dispose();
  await browser?.close();
});

/** The cover video's time and length, and a fingerprint of what's drawn in the back canvas. */
const state = (page: Page) => page.evaluate(() => {
  const v = document.querySelector<HTMLVideoElement>('#cover-photo .cover-src');
  const back = document.querySelector<HTMLCanvasElement>('#cover-photo canvas.cover-motion');
  let print = '';
  if (back?.width) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 9;
    const g = c.getContext('2d')!;
    g.drawImage(back, 0, 0, 16, 9);
    print = Array.from(g.getImageData(0, 0, 16, 9).data.filter((_, i) => i % 4 === 0), (n) => n >> 4).join('');
  }
  return { t: v?.currentTime ?? NaN, d: v?.duration ?? NaN, paused: v?.paused ?? null, loop: v?.loop ?? null, src: v?.getAttribute('src') ?? '', print };
});
/** Scroll to y, then wait for the video to come to rest there (no seek for 300 ms). */
async function scrollPage(page: Page, y: number) {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  let last = NaN;
  let still = 0;
  for (let i = 0; i < 100 && still < 3; i++) {
    await page.waitForTimeout(100);
    const { t } = await state(page);
    still = t === last ? still + 1 : 0;
    last = t;
  }
  return state(page);
}
async function ready(page: Page) {
  try {
    await page.waitForSelector('.cover > .cover-depth.on', { timeout: 30_000 });
  } catch (err) {
    const what = await page.evaluate(() => ({
      layers: [...document.querySelectorAll('#cover-photo > *, .cover > canvas')].map((e) => `${e.tagName}.${e.className}`),
      video: (() => {
        const v = document.querySelector<HTMLVideoElement>('#cover-photo video');
        return v && { src: v.getAttribute('src'), rs: v.readyState, paused: v.paused, t: v.currentTime, err: v.error?.message ?? null };
      })(),
    }));
    throw new Error(`no moving subject: ${JSON.stringify(what)}`, { cause: err });
  }
}

/** Open the Cover picker (home: the brand menu; album: its Cover button). */
async function openPicker(page: Page, album = false) {
  if (album) await page.click('#album-cover');
  else {
    await page.click('#brand');
    await page.getByRole('menuitem', { name: 'Cover', exact: true }).click();
  }
  await page.waitForSelector('#album-picker:not([hidden])');
}
const toggle = (page: Page) => page.getByRole('checkbox', { name: SWITCH });

/** Stands still for 2 s; half a screen of scroll is half the video, and back is the start. */
async function scrubs(page: Page, fps: number, shot?: string) {
  const a = await state(page);
  assert.equal(a.loop, false, 'not looping');
  await page.waitForTimeout(2000);
  const b = await state(page);
  assert.equal(b.t, a.t, 'it stood still for 2 s');
  assert.ok(b.paused, 'never played');
  assert.ok(Math.abs(b.t - 0.5 / fps) < 1e-3, `at the first frame: ${b.t}`);
  const h = await page.evaluate(() => innerHeight);
  if (shot) {
    // Down until the subject, measured on the frame it rests on, is part-way across the title.
    let share = NaN;
    for (let y = 0.04; y < 0.7 && !(share >= 0.25 && share <= 0.75); y += 0.02) {
      await scrollPage(page, Math.round(h * y));
      share = await page.evaluate(() => Number(document.querySelector<HTMLElement>('.cover > .cover-depth')?.dataset.share));
    }
    assert.ok(share >= 0.25 && share <= 0.75, `the subject part-way across the title: ${share}`);
    console.log(`# ${shot}: ${Math.round(share * 100)}% of the title covered at scrollY ${await page.evaluate(() => scrollY)}`);
    await page.screenshot({ path: path.join(SHOTS, `scroll-play-mid-${shot}.png`) });
  }
  const half = await scrollPage(page, h / 2);
  assert.ok(Math.abs(half.t - half.d / 2) < 2 / fps, `half a screen: ${half.t} of ${half.d}`);
  assert.notEqual(half.print, b.print, 'the frame there was drawn');
  const full = await scrollPage(page, h * 2);
  assert.ok(full.t > full.d - 1 / fps && full.t < full.d, `past a screen: the last frame (${full.t} of ${full.d})`);
  const back = await scrollPage(page, 0);
  assert.ok(Math.abs(back.t - 0.5 / fps) < 1e-3, `back at the top: the first frame (${back.t})`);
  assert.equal(back.print, b.print, 'and it is drawn again');
  return half;
}

/** ms from a seek to its frame shown, on a copy of `src` in the page: random seeks, and steps of 4 frames as a scroll makes. */
async function seekLatency(page: Page, src: string) {
  return page.evaluate(async (url) => {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.style.cssText = 'position:fixed;left:0;top:0;width:64px;height:72px;opacity:0.01;pointer-events:none';
    v.src = url;
    document.body.append(v);
    await new Promise((r) => v.addEventListener('canplaythrough', r, { once: true }));
    const seek = (t: number) => new Promise<number>((resolve) => {
      const t0 = performance.now();
      const timer = setTimeout(() => resolve(NaN), 3000);
      v.requestVideoFrameCallback(() => { clearTimeout(timer); resolve(performance.now() - t0); });
      v.currentTime = t;
    });
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const random: number[] = [];
    const frames = Math.round(v.duration * 60);
    for (let i = 0; i < 40; i++) random.push(await seek((Math.floor(rnd() * (frames - 1)) + 0.5) / 60));
    await seek(0.5 / 60);
    const steps: number[] = [];
    for (let f = 4; f < frames; f += 4) steps.push(await seek((f + 0.5) / 60));
    v.remove();
    const sum = (xs: number[]) => {
      const s = xs.filter(Number.isFinite).sort((x, y) => x - y);
      const q = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(p * s.length))] * 10) / 10;
      return { n: s.length, of: xs.length, median: q(0.5), p90: q(0.9), max: q(1) };
    };
    return { random: sum(random), steps: sum(steps) };
  }, src);
}

test('switch on (1440): a keyframe every 4 frames, it stands still, and the scroll plays it forward and back', async () => {
  assert.ok(!coverOf()?.gop || KEEP, 'made the usual way first');
  if (!coverOf()?.gop) fs.copyFileSync(coverFile(), BEFORE_COPY());
  const o = track(await open(browser, 'desk', '/'));
  await ready(o.page);
  const playing = await state(o.page);
  assert.equal(playing.loop, true, 'off: it loops on its own');
  // The switch, off, in the picker's foot.
  await openPicker(o.page);
  assert.equal(await toggle(o.page).isVisible(), true);
  assert.equal(await toggle(o.page).isChecked(), false);
  const made = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/cover'), { timeout: 300_000 });
  await toggle(o.page).click();
  if (!coverOf()?.gop) {
    const reply = await (await made).json();
    assert.equal(reply.cover?.gop, 4, `re-encoded: ${JSON.stringify(reply)}`);
  }
  assert.equal(await toggle(o.page).isChecked(), true);
  assert.equal(homeJson().scroll, true, 'kept in cover.json');
  await o.page.click('#pk-close');
  // The file: a keyframe every 4 frames, and only those.
  assert.equal(coverOf()?.gop, 4, 'motion.cover says so');
  assert.equal(coverOf()?.subject, true, 'still with its subject');
  const keys = keyframes(coverFile());
  assert.ok(keys.length >= 120, `${keys.length} frames`);
  keys.forEach((k, i) => assert.equal(k, i % 4 === 0 ? 1 : 0, `frame ${i}`));
  // The page is now on the new file.
  await o.page.waitForFunction(() => document.querySelector('#cover-photo .cover-src')?.getAttribute('src')?.includes('gop=4'), null, { timeout: 30_000 });
  await ready(o.page);
  await o.page.waitForTimeout(800);
  const half = await scrubs(o.page, 60, '1440');
  // The subject is in front, and the title measured against it, as in play mode.
  const share = await o.page.evaluate(() => Number(document.querySelector<HTMLElement>('.cover > .cover-depth')?.dataset.share));
  assert.ok(Number.isFinite(share), `the title's cover measured on sought frames (${share}, at ${half.t})`);
  assert.deepEqual(o.problems, []);

  // Seek latency: the file before, and with a keyframe every 4 frames.
  if (fs.existsSync(BEFORE_COPY())) {
    const was = await seekLatency(o.page, `/img/${id}-cover-before.mp4`);
    const now = await seekLatency(o.page, `/img/${id}-cover.mp4`);
    const kb = (f: string) => Math.round(fs.statSync(f).size / 1024);
    console.log(`# seek → frame shown, ms (1440 desk, headless Chromium). before (${kb(BEFORE_COPY())} KB, keyframes ${keyframes(BEFORE_COPY()).reduce((a, b) => a + b, 0)}): ${JSON.stringify(was)}`);
    console.log(`# after, gop 4 (${kb(coverFile())} KB): ${JSON.stringify(now)}`);
    assert.ok(now.random.median < was.random.median, 'random seeks are quicker');
  }
});

test('it stays on after a reload; the phone too (390)', async () => {
  await setHomeScroll(true);
  const o = track(await open(browser, 'desk', '/'));
  assert.equal(await o.page.locator('#cover-photo[data-home-scroll]').count(), 1);
  await ready(o.page);
  await scrubs(o.page, 60);
  await openPicker(o.page);
  assert.equal(await toggle(o.page).isChecked(), true, 'the switch shows it on');
  assert.deepEqual(o.problems, []);

  const p = track(await open(browser, 'phone', '/', PHONE));
  await ready(p.page);
  await p.page.waitForTimeout(800);
  await scrubs(p.page, 60, '390');
  await openPicker(p.page);
  await p.page.waitForTimeout(400);
  await p.page.screenshot({ path: path.join(SHOTS, 'scroll-play-picker-390.png') });
  const foot = await p.page.locator('#pk-foot').boundingBox();
  assert.ok(foot && Math.abs(foot.y + foot.height - 844) <= 1, `the foot at the bottom of the screen: ${JSON.stringify(foot)}`);
  assert.deepEqual(p.problems, []);
});

test('an album’s cover keeps its own: off until turned on there, then on after a reload', async () => {
  forgetDeleted();
  const { album } = await (await post('/api/albums', { op: 'create', name: ALBUM, photos: [id] })).json();
  assert.ok(album?.slug, 'the album was made');
  const o = track(await open(browser, 'desk', `/album/${album.slug}`));
  await ready(o.page);
  assert.equal((await state(o.page)).loop, true, 'off in the album: it plays on its own');
  await openPicker(o.page, true);
  assert.equal(await toggle(o.page).isChecked(), false, 'not the home page’s');
  await toggle(o.page).click();
  await o.page.waitForFunction(() => document.querySelector<HTMLInputElement>('#pk-scroll')?.checked);
  await o.page.waitForTimeout(500);
  assert.equal((await albums()).find((a) => a.slug === album.slug)?.coverScroll, true, 'kept with the album');
  await o.page.click('#pk-close');
  await o.page.reload({ waitUntil: 'load' });
  await ready(o.page);
  await o.page.waitForTimeout(800);
  await scrubs(o.page, 60);
  await openPicker(o.page, true);
  assert.equal(await toggle(o.page).isChecked(), true);
  assert.deepEqual(o.problems, []);
});

test('switched off: it plays on its own as before, from the same file', async () => {
  await setHomeScroll(true);
  const o = track(await open(browser, 'desk', '/'));
  await ready(o.page);
  await openPicker(o.page);
  await toggle(o.page).click();
  await o.page.waitForFunction(() => !document.querySelector<HTMLInputElement>('#pk-scroll')?.checked);
  await o.page.waitForTimeout(500);
  assert.equal(homeJson().scroll, undefined, 'cover.json as it was');
  await o.page.click('#pk-close');
  await ready(o.page);
  await o.page.waitForTimeout(500);
  const a = await state(o.page);
  await o.page.waitForTimeout(1000);
  const b = await state(o.page);
  assert.equal(b.loop, true);
  assert.equal(b.paused, false);
  assert.ok(b.t !== a.t, `it plays: ${a.t} → ${b.t}`);
  assert.equal(coverOf()?.gop, 4, 'the file is left as it is');
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: the still, and no switch', async () => {
  await setHomeScroll(true);
  const o = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await o.page.waitForSelector('#cover-photo .photo.on', { timeout: 30_000 });
  await o.page.waitForTimeout(2000);
  assert.equal(await o.page.locator('#cover-photo .cover-src, .cover > .cover-depth').count(), 0, 'no video, no moving subject');
  await openPicker(o.page);
  assert.equal(await o.page.locator('#pk-foot').isHidden(), true);
  assert.equal(await toggle(o.page).isVisible(), false);
  assert.deepEqual(o.problems, []);
  await setHomeScroll(false);
});
