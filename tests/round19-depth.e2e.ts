/**
 * #213: the cover's subject layer moves a little against the title and the photo behind
 * it (lib/ui/cover-depth.ts): on the Mac as the cover scrolls away (up to 8 px more than
 * the page), on a phone with tilt once "Move with tilt" is on (the Cover picker's foot).
 * A still lays copies of its layer under it at steps of the shift, so the photo's own
 * subject doesn't show twice (a red check reads it); a moving cover goes 4 px, no copies.
 * A still with a person (#209) and a moving photo made from a drawn tram clip (#212). Reduce Motion: nothing moves and the switch isn't offered.
 * Needs the throwaway server, ffmpeg and the Command Line Tools; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4450 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-depth.e2e.ts
 *
 * E2E_KEEP=1 leaves the photos (and the home cover) in the throwaway, and uses them again.
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import { coverPoint } from '../src/lib/ui/cover-still';
import { MAX_SHIFT, MOVING_SHIFT, SMEAR } from '../src/lib/ui/cover-depth';

const PERSON = { id: '818a53de97c1232b', file: 'Greg-Girard-001-Tokyo-1976.818a53de97c1232b.jpg' }; // a standing figure
const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const STILL = '.cover > .cover-depth.cover-still:not(.cover-smear)';
const ON = '.cover.has-depth > .cover-depth.cover-still.on';
const CANVAS = '.cover > canvas.cover-depth';
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';
const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const KEEP = Boolean(process.env.E2E_KEEP);
// 1280 × 720, 5 s: an orange tram with cream windows on a blurred gradient, crossing the
// middle (as tests/round19-title-swap.e2e.ts), which Vision lifts as one subject.
const TRAM = {
  name: 'depth-tram',
  bg: 'gradients=s=1280x720:c0=0x203040:c1=0x405060:speed=0.01,format=yuv420p',
  fg: `color=c=0xd85a20:s=1100x300,format=yuv420p,${Array.from({ length: 5 }, (_, i) => `drawbox=x=${30 + i * 220}:y=30:w=160:h=120:c=0xf0e0c0:t=fill`).join(',')}`,
  at: "x='-1100+t*(2380/4)':y=210",
};
const tramFile = () => path.join(CLIPS, `${TRAM.name}.mp4`);

let browser: Browser;
let api: APIRequestContext;
let homeBefore: string | null = null;
let tram = '';
const opened: Opened[] = [];
// Functions passed to page.evaluate from tsx want `__name` (known-issues).
const NAME = 'window.__name = (f) => f';
const track = async (o: Opened) => {
  opened.push(o);
  await o.ctx.addInitScript(NAME);
  await o.page.evaluate(NAME);
  return o;
};

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const IMG = () => path.join(DATA, '.archive/public/img');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
// The person is on the throwaway's Inspiration board too, under the same id, so removing
// it from the archive takes the board's AVIFs with it: kept and put back.
const KEPT = fs.mkdtempSync(path.join(os.tmpdir(), 'r19-depth-'));
const boardFiles = () => fs.readdirSync(IMG()).filter((n) => n.startsWith(`${PERSON.id}-`) && n.endsWith('.avif'));
const store = (): { id: string; filename: string }[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)), timeout: 600_000 });
const setHome = async (id: string | null) => assert.equal((await post('/api/cover', { id })).status(), 200);

async function cleanUp() {
  for (const p of store().filter((s) => s.id === PERSON.id || s.filename.startsWith(`${TRAM.name}.`))) {
    assert.equal((await post('/api/remove', { id: p.id })).status(), 200, `removed ${p.id}`);
  }
  const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.includes(PERSON.id) || n.startsWith(`${TRAM.name}.`)) : [];
  if (names.length) await post('/api/removed/empty', { names });
}

/** The tram clip in, All brushed, Add: its id, with its cover video made with a subject. */
async function makeTram(): Promise<string> {
  const o = await track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', tramFile());
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  await o.page.locator(`${DIALOG} .mm-all`).click();
  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 300_000 });
  await o.page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  const id: string = body.results[0].id;
  const cover = await (await post('/api/motion/cover', { id })).json();
  assert.equal(cover.cover?.subject, true, `Vision lifted the tram: ${JSON.stringify(cover)}`);
  await o.ctx.close();
  return id;
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    homeBefore = JSON.parse(fs.readFileSync(path.join(DATA, '.archive/cover.json'), 'utf8')).id ?? null;
  } catch {}
  for (const n of boardFiles()) fs.copyFileSync(path.join(IMG(), n), path.join(KEPT, n));
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(CLIPS, { recursive: true });
  if (!fs.existsSync(tramFile())) {
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', TRAM.bg, '-f', 'lavfi', '-i', TRAM.fg,
      '-filter_complex', `[0]gblur=sigma=10[bg];[bg][1]overlay=${TRAM.at}`,
      '-t', '5', '-r', '30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tramFile(),
    ]);
  }
  browser = await launch();
  const kept = store();
  const keptTram = kept.find((p) => p.filename.startsWith(`${TRAM.name}.`))?.id;
  if (KEEP && keptTram && kept.some((p) => p.id === PERSON.id)) {
    tram = keptTram;
    return;
  }
  await cleanUp();
  const r = await api.post('/api/upload', {
    headers: { origin: ORIGIN },
    multipart: { photos: { name: PERSON.file, mimeType: 'image/jpeg', buffer: fs.readFileSync(path.join(DATA, 'Inspiration', PERSON.file)) } },
    timeout: 300_000,
  });
  assert.equal((await r.json()).results?.[0]?.id, PERSON.id, 'uploaded the person');
  assert.equal((await post('/api/cover/mask', { id: PERSON.id })).status(), 200, 'its mask');
  tram = await makeTram();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  if (!KEEP) {
    await setHome(homeBefore).catch(() => {});
    await cleanUp().catch(() => {});
    for (const n of fs.readdirSync(KEPT)) fs.copyFileSync(path.join(KEPT, n), path.join(IMG(), n));
  }
  fs.rmSync(KEPT, { recursive: true, force: true });
  await api?.dispose();
  await browser?.close();
});

const frames = (page: Page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));

/** The layer's translate and scale, and the title's and kicker's place in the cover. */
const state = (page: Page, sel: string) =>
  page.evaluate((s) => {
    const layer = document.querySelector<HTMLElement>(s);
    const cover = document.querySelector('.cover')!.getBoundingClientRect();
    const rel = (el: Element | null) => {
      const r = el!.getBoundingClientRect();
      return { x: r.left - cover.left, y: r.top - cover.top };
    };
    const cs = layer ? getComputedStyle(layer) : null;
    const moved = (c: CSSStyleDeclaration | null) => {
      const [tx = 0, ty = 0] = c && c.translate !== 'none' ? c.translate.split(' ').map((v) => Number.parseFloat(v)) : [];
      return { tx, ty };
    };
    const copies = [...document.querySelectorAll<HTMLElement>('.cover > .cover-smear')].map((c) => ({
      ...moved(getComputedStyle(c)),
      hidden: c.getAttribute('aria-hidden') === 'true',
      scrim: getComputedStyle(c, '::after').translate,
      src: c.querySelector('img')?.currentSrc ?? '',
    }));
    const breaths = document.getAnimations().filter((a) => a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe'));
    return {
      ...moved(cs),
      copies,
      src: layer?.querySelector('img')?.currentSrc ?? '',
      breaths: [...new Set(breaths.map((a) => Math.round(Number(a.currentTime))))],
      s: cs && cs.scale !== 'none' ? Number.parseFloat(cs.scale) : 1,
      vars: layer ? ['--depth-x', '--depth-y'].map((p) => layer.style.getPropertyValue(p)) : [],
      scrim: layer?.classList.contains('cover-still') ? getComputedStyle(layer, '::after').translate : null,
      h1: rel(document.querySelector('.cover h1')),
      kicker: rel(document.querySelector('.cover-kicker')),
      // Its own translate and transform: none, or the entrance's end (identity).
      h1Moves: [getComputedStyle(document.querySelector('.cover h1')!).translate, getComputedStyle(document.querySelector('.cover h1')!).transform]
        .map((v) => (v === 'matrix(1, 0, 0, 1, 0, 0)' ? 'none' : v)),
      top: cover.top,
      height: cover.height,
      at: document.querySelector<HTMLElement>('.cover')!.style.getPropertyValue('--breathe-at'),
      size: { w: cover.width, h: cover.height },
    };
  }, sel);

/** Every breath sought to its start and held: the photo and the layer at scale 1. */
const holdBreath = (page: Page) =>
  page.evaluate(() => {
    for (const a of document.getAnimations()) {
      if (a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe')) {
        a.pause();
        a.currentTime = 0;
      }
    }
  });

async function personCover(page: Page, hold = true) {
  await page.waitForSelector(ON, { timeout: 30_000 });
  await page.waitForFunction(() => {
    const at = document.querySelector<HTMLElement>('.cover')?.style.getPropertyValue('--breathe-at');
    return at && at !== '50.00% 50.00%';
  }, null, { timeout: 10_000 });
  await page.waitForTimeout(700); // the layer's fade
  if (hold) await holdBreath(page);
}

/** The figure's box in the cover (CSS px), from the full-size mask (alpha ≥ 128). */
async function figureBox(w: number, h: number) {
  const { data, info } = await sharp(path.join(IMG(), `${PERSON.id}-cover-mask.png`)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let x0 = info.width, y0 = info.height, x1 = 0, y1 = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      if (data[(y * info.width + x) * 4 + 3] < 128) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1);
    }
  }
  const a = coverPoint({ x: x0 / info.width, y: y0 / info.height }, info.width, info.height, w, h);
  const b = coverPoint({ x: x1 / info.width, y: y1 / info.height }, info.width, info.height, w, h);
  return { x0: a.x * w, y0: a.y * h, x1: b.x * w, y1: b.y * h };
}

/**
 * Doubled edges, read in pixels: the subject is painted solid red into the photo behind
 * (under its scrim, unmoved), and the cover shot with and without it. Every pixel that
 * changes is the photo's own subject showing past the moved layer and its copies. Gives
 * that count against the count with the layer and copies hidden (all of the subject).
 * `bare`: the copies hidden too, to show what they cover.
 */
async function uncovered(page: Page, bare = false) {
  const s = await state(page, STILL);
  const fig = await figureBox(s.size.w, s.size.h);
  const pad = 24;
  const clip = {
    x: Math.max(0, fig.x0 - pad), y: Math.max(0, fig.y0 - pad) + s.top,
    width: Math.min(s.size.w, fig.x1 + pad) - Math.max(0, fig.x0 - pad), height: Math.min(s.size.h, fig.y1 + pad) - Math.max(0, fig.y0 - pad),
  };
  await page.evaluate((sel) => {
    document.documentElement.classList.add('depth-probe');
    const layer = document.querySelector<HTMLElement>(sel)!;
    if (!document.getElementById('depth-red')) {
      const red = document.createElement('div');
      red.id = 'depth-red';
      const url = layer.style.getPropertyValue('mask-image');
      red.style.cssText = `position:absolute;inset:0;background:#f00;mask-image:${url};-webkit-mask-image:${url};mask-size:cover;-webkit-mask-size:cover;mask-position:center;-webkit-mask-position:center;mask-repeat:no-repeat;-webkit-mask-repeat:no-repeat`;
      document.getElementById('cover-photo')!.append(red);
    }
  }, STILL);
  await page.addStyleTag({ content: 'html.depth-probe .cover > :not(.cover-photo, .cover-depth), html.depth-probe .tabbar { visibility: hidden !important; } html.depth-bare .cover-smear, html.depth-gone .cover > .cover-depth { visibility: hidden !important; }' });
  const shoot = async (red: boolean, layer: boolean) => {
    await page.evaluate(([r, l, b]) => {
      document.getElementById('depth-red')!.style.visibility = r ? '' : 'hidden';
      document.documentElement.classList.toggle('depth-gone', !l);
      document.documentElement.classList.toggle('depth-bare', Boolean(b));
    }, [red, layer, bare] as const);
    await frames(page);
    await page.waitForTimeout(100);
    return sharp(await page.screenshot({ clip })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  };
  const changed = (a: { data: Buffer }, b: { data: Buffer }) => {
    let n = 0;
    for (let i = 0; i < a.data.length; i += 3) if (a.data[i] - b.data[i] > 24) n++;
    return n;
  };
  const withRed = await shoot(true, true);
  if (process.env.E2E_DEBUG) await sharp(withRed.data, { raw: withRed.info }).png().toFile(path.join(SHOTS, `debug-red-${Date.now()}.png`));
  const shows = changed(withRed, await shoot(false, true));
  const all = changed(await shoot(true, false), await shoot(false, false));
  await page.evaluate(() => {
    document.getElementById('depth-red')?.remove();
    document.documentElement.classList.remove('depth-probe', 'depth-gone', 'depth-bare');
  });
  return { shows, all, share: shows / all };
}

/** rAF frame times (ms) while the page scrolls the cover or tilts, for `ms`: median and p95. */
const frameStats = (page: Page, mode: 'scroll' | 'tilt', ms = 3_000) =>
  page.evaluate(async ([m, dur]) => {
    const times: number[] = [];
    const h = document.querySelector('.cover')!.getBoundingClientRect().height;
    let last = 0;
    let t0 = 0;
    await new Promise<void>((done) => {
      const step = (t: number) => {
        if (last) times.push(t - last);
        else t0 = t;
        last = t;
        const k = (t - t0) / (dur as number);
        if (m === 'scroll') scrollTo(0, Math.abs(Math.sin(k * Math.PI * 2)) * h * 0.6);
        else dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 60 + 25 * Math.sin(k * Math.PI * 4), gamma: 25 * Math.cos(k * Math.PI * 4) }));
        if (t - t0 < (dur as number)) requestAnimationFrame(step);
        else done();
      };
      requestAnimationFrame(step);
    });
    times.sort((a, b) => a - b);
    const at = (q: number) => Math.round(times[Math.min(times.length - 1, Math.floor(times.length * q))] * 10) / 10;
    return { frames: times.length, median: at(0.5), p95: at(0.95), max: at(1) };
  }, [mode, ms] as const);

/** The same `frameStats`, with the copies there, and hidden for comparison. */
async function frameCost(page: Page, mode: 'scroll' | 'tilt') {
  const copies = await frameStats(page, mode);
  await page.addStyleTag({ content: 'html.depth-nocopies .cover-smear { display: none !important; }' });
  await page.evaluate(() => document.documentElement.classList.add('depth-nocopies'));
  const without = await frameStats(page, mode);
  await page.evaluate(() => document.documentElement.classList.remove('depth-nocopies'));
  return { copies, without };
}

const scrollCover = (page: Page, share: number) =>
  page.evaluate((k) => {
    const c = document.querySelector('.cover')!.getBoundingClientRect();
    scrollTo(0, scrollY + c.top + c.height * k);
  }, share);

test('a still cover: scrolling half the cover lifts the subject 4 px, the title stays', async (t) => {
  await setHome(PERSON.id);
  const o = await track(await open(browser, 'desk', '/'));
  await personCover(o.page, false); // breathing, to see the copies keep in step
  const rest = await state(o.page, STILL);
  assert.deepEqual([rest.tx, rest.ty, rest.s], [0, 0, 1], 'at rest it is where it was');
  assert.equal(rest.copies.length, 0, 'no copies at rest');

  await scrollCover(o.page, 0.5);
  await frames(o.page);
  const half = await state(o.page, STILL);
  const scrolled = -half.top / half.height;
  assert.ok(Math.abs(scrolled - 0.5) < 0.01, `half scrolled: ${scrolled}`);
  assert.ok(Math.abs(half.ty - -MAX_SHIFT * scrolled) < 0.02, `up ${-MAX_SHIFT * scrolled} px: ${half.ty}`);
  assert.equal(half.tx, 0);
  assert.equal(half.s, 1, 'not scaled');
  // The copies under it, at k/(N+1) of the way.
  assert.equal(half.copies.length, SMEAR);
  half.copies.forEach((c, i) => assert.ok(Math.abs(c.ty - (half.ty * (i + 1)) / (SMEAR + 1)) < 0.02 && c.tx === 0, `copy ${i}: ${c.ty}`));
  assert.ok(half.copies.every((c) => c.hidden && c.scrim !== 'none'), 'unseen by VoiceOver, their scrims moved back');
  assert.equal(new Set(half.copies.map((c) => c.src)).size, 1, 'one image');
  assert.equal(half.copies[0].src, half.src);
  assert.equal(half.breaths.length, 1, `the copies breathe in step with the photo: ${half.breaths}`);
  // The title and the kicker move with the page, not with the layer.
  assert.deepEqual(half.h1, rest.h1, 'the title stays in its place on the cover');
  assert.deepEqual(half.kicker, rest.kicker);
  assert.deepEqual(half.h1Moves, ['none', 'none']);
  assert.notEqual(half.scrim, 'none', 'the layer’s scrim is moved back');
  t.diagnostic(`half: translate ${half.tx} ${half.ty}; copies ${half.copies.map((c) => c.ty).join(', ')}`);

  // The whole cover's height: the most, 8 px.
  await scrollCover(o.page, 1.2);
  await frames(o.page);
  assert.equal((await state(o.page, STILL)).ty, -MAX_SHIFT);

  // Back at the top: at rest, no copies.
  await o.page.evaluate(() => scrollTo(0, 0));
  await frames(o.page);
  const back = await state(o.page, STILL);
  assert.deepEqual([back.ty, back.copies.length], [0, 0], 'back to rest');

  // Its cost while scrolling.
  const cost = await frameCost(o.page, 'scroll');
  t.diagnostic(`scroll at 1440, rAF ms: ${SMEAR} copies median ${cost.copies.median} p95 ${cost.copies.p95} max ${cost.copies.max} (${cost.copies.frames} frames); copies hidden median ${cost.without.median} p95 ${cost.without.p95} max ${cost.without.max}`);
  assert.deepEqual(o.problems, []);
});

const ASK = `window.__asked = 0; if (typeof DeviceOrientationEvent !== 'undefined') DeviceOrientationEvent.requestPermission = async () => { window.__asked++; return 'granted'; };`;
const TILT_ON = `${ASK} try { localStorage.setItem('cover-tilt', '1'); } catch {}`;
const tilt = (page: Page, beta: number, gamma: number) =>
  page.evaluate(([b, g]) => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: g })), [beta, gamma]);
/** A rest attitude, then 15° back: 6 px down once it settles. */
async function tiltBack(page: Page) {
  await tilt(page, 60, 0);
  await tilt(page, 75, 0);
  await page.waitForTimeout(1_200);
}
async function openCoverPicker(page: Page) {
  await page.click('#brand');
  await page.getByRole('menuitem', { name: 'Cover', exact: true }).click();
  await page.waitForSelector('#album-picker:not([hidden])');
}

test('at the largest shift (8 px up, as the scroll gives) no doubled edge at 1440', async (t) => {
  // The cover is off screen at the end of a scroll, so the same 8 px up is set by tilt on
  // a 1440 touch screen: the same layer, copies and code that place it.
  await setHome(PERSON.id);
  const o = await track(await open(browser, 'desk', '/', { context: { hasTouch: true } }));
  await o.ctx.addInitScript(TILT_ON);
  await o.page.reload({ waitUntil: 'load' });
  assert.equal(await o.page.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'a touch screen');
  await personCover(o.page);
  const none = await uncovered(o.page);
  await tilt(o.page, 60, 0);
  await tilt(o.page, 40, 0);
  await o.page.waitForTimeout(1_200);
  await holdBreath(o.page);
  const most = await state(o.page, STILL);
  assert.deepEqual([most.tx, most.ty], [0, -MAX_SHIFT]);
  assert.equal(most.copies.length, SMEAR);
  const moved = await uncovered(o.page);
  const bare = await uncovered(o.page, true);
  const png = await o.page.screenshot({ path: path.join(SHOTS, 'depth-most-1440.png') });
  // The raised arm's sleeve, 2×.
  const fig = await figureBox(most.size.w, most.size.h);
  const box = { left: Math.round(fig.x0 - 30), top: Math.round(fig.y0 - 20), width: Math.round(fig.x1 - fig.x0 + 60), height: Math.round((fig.y1 - fig.y0) * 0.45) };
  await sharp(png).extract(box).resize(box.width * 2, box.height * 2, { kernel: 'nearest' }).toFile(path.join(SHOTS, 'depth-sleeve-1440-2x.png'));
  t.diagnostic(`1440, 8 px up: figure pixels showing ${moved.shows} of ${moved.all} (${(moved.share * 100).toFixed(2)}%); at rest ${none.shows}; without the ${SMEAR} copies ${bare.shows} (${(bare.share * 100).toFixed(2)}%)`);
  assert.ok(moved.all > 1000, 'the subject is there to see');
  assert.ok(moved.share <= 0.01, `no doubled edge: ${(moved.share * 100).toFixed(2)}%`);
  assert.ok(bare.share > 0.01, `without the copies it would show: ${(bare.share * 100).toFixed(2)}%`);
  assert.deepEqual(o.problems, []);
});

test('a moving cover: its subject canvas moves the same way, half as far', async (t) => {
  await setHome(tram);
  const o = await track(await open(browser, 'desk', '/'));
  await o.page.waitForSelector(`${CANVAS}.on`, { timeout: 60_000 });
  const rest = await state(o.page, CANVAS);
  assert.deepEqual([rest.tx, rest.ty, rest.s], [0, 0, 1]);
  await scrollCover(o.page, 0.5);
  await frames(o.page);
  const half = await state(o.page, CANVAS);
  const scrolled = -half.top / half.height;
  assert.ok(Math.abs(half.ty - -MOVING_SHIFT * scrolled) < 0.02, `up ${-MOVING_SHIFT * scrolled}: ${half.ty}`);
  assert.equal(half.s, 1);
  assert.equal(half.copies.length, 0, 'no copies');
  assert.deepEqual(half.h1, rest.h1);
  assert.deepEqual(half.h1Moves, ['none', 'none']);
  t.diagnostic(`moving: translate ${half.tx} ${half.ty}`);
  await scrollCover(o.page, 1.2);
  await frames(o.page);
  assert.equal((await state(o.page, CANVAS)).ty, -MOVING_SHIFT);
  assert.deepEqual(o.problems, []);
});

test('a phone: tilt moves it only with the switch on, and the switch is kept', async (t) => {
  await setHome(PERSON.id);
  const o = await track(await open(browser, 'phone', '/'));
  await o.ctx.addInitScript(ASK);
  await o.page.reload({ waitUntil: 'load' });
  assert.equal(await o.page.evaluate(() => matchMedia('(pointer: coarse)').matches), true, 'a touch screen');
  await personCover(o.page);

  // Off by default: tilting does nothing.
  await tiltBack(o.page);
  let s = await state(o.page, STILL);
  assert.deepEqual([s.tx, s.ty, s.copies.length], [0, 0, 0], 'off: still');

  await openCoverPicker(o.page);
  const sw = o.page.getByRole('checkbox', { name: 'Move with tilt' });
  assert.equal(await sw.isChecked(), false);
  await o.page.locator('.pk-tilt').scrollIntoViewIfNeeded();
  await o.page.screenshot({ path: path.join(SHOTS, 'depth-picker-390.png') });
  await o.page.locator('.pk-tilt').click();
  await o.page.waitForFunction(() => (window as unknown as { __asked: number }).__asked === 1);
  assert.equal(await sw.isChecked(), true);
  assert.equal(await o.page.evaluate(() => localStorage.getItem('cover-tilt')), '1');
  await o.page.waitForTimeout(600); // the thumb's spring
  await o.page.screenshot({ path: path.join(SHOTS, 'depth-picker-on-390.png') });
  await o.page.click('#pk-close');

  await tiltBack(o.page);
  s = await state(o.page, STILL);
  assert.ok(Math.abs(s.ty - 6) < 0.05 && Math.abs(s.tx) < 0.05, `15° back: 6 px: ${s.tx} ${s.ty}`);
  assert.equal(s.s, 1);
  assert.equal(s.copies.length, SMEAR);
  assert.deepEqual(s.h1Moves, ['none', 'none']);
  t.diagnostic(`tilted: translate ${s.tx} ${s.ty}`);

  // Far over both ways: the full 8 px, and no doubled edge.
  await tilt(o.page, 60 + 40, 40);
  await o.page.waitForTimeout(1_200);
  await holdBreath(o.page);
  const most = await state(o.page, STILL);
  assert.ok(Math.abs(Math.hypot(most.tx, most.ty) - MAX_SHIFT) < 0.02 && most.ty > 0 && most.tx > 0, `${most.tx} ${most.ty}`);
  await o.page.screenshot({ path: path.join(SHOTS, 'depth-most-390.png') });
  const moved = await uncovered(o.page);
  const bare = await uncovered(o.page, true);
  t.diagnostic(`390, far over (${most.tx} ${most.ty}): figure pixels showing ${moved.shows} of ${moved.all} (${(moved.share * 100).toFixed(2)}%); without the copies ${bare.shows} (${(bare.share * 100).toFixed(2)}%)`);

  // Its cost while tilting.
  await o.page.evaluate(() => {
    for (const a of document.getAnimations()) if (a instanceof CSSAnimation && a.animationName.startsWith('coverBreathe')) a.play();
  });
  const cost = await frameCost(o.page, 'tilt');
  t.diagnostic(`tilt at 390, rAF ms: ${SMEAR} copies median ${cost.copies.median} p95 ${cost.copies.p95} max ${cost.copies.max} (${cost.copies.frames} frames); copies hidden median ${cost.without.median} p95 ${cost.without.p95} max ${cost.without.max}`);

  // Kept on this device.
  await o.page.reload({ waitUntil: 'load' });
  await personCover(o.page);
  await tiltBack(o.page);
  s = await state(o.page, STILL);
  assert.ok(Math.abs(s.ty - 6) < 0.05, `after reload: ${s.ty}`);
  await openCoverPicker(o.page);
  assert.equal(await o.page.getByRole('checkbox', { name: 'Move with tilt' }).isChecked(), true);
  // Off again: back to rest, the copies gone.
  await o.page.locator('.pk-tilt').click();
  assert.equal(await o.page.evaluate(() => localStorage.getItem('cover-tilt')), null);
  await o.page.click('#pk-close');
  await o.page.waitForTimeout(1_200);
  s = await state(o.page, STILL);
  assert.deepEqual([s.tx, s.ty, s.copies.length], [0, 0, 0]);
  assert.deepEqual(o.problems, []);
  assert.ok(moved.share <= 0.01, `no doubled edge: ${(moved.share * 100).toFixed(2)}%`);
  assert.ok(bare.share > 0.01, `without the copies it would show: ${(bare.share * 100).toFixed(2)}%`);
});

test('the switch is offered only on a touch screen', async () => {
  await setHome(PERSON.id);
  const o = await track(await open(browser, 'desk', '/'));
  await openCoverPicker(o.page);
  assert.equal(await o.page.locator('.pk-tilt').count(), 0);
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: nothing moves, and the switch is hidden', async () => {
  await setHome(PERSON.id);
  const desk = await track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await desk.page.waitForSelector(ON, { timeout: 30_000 });
  await desk.page.evaluate(() => {
    const c = document.querySelector('.cover')!.getBoundingClientRect();
    scrollTo(0, scrollY + c.top + c.height / 2);
  });
  await frames(desk.page);
  let s = await state(desk.page, STILL);
  assert.deepEqual([s.tx, s.ty, s.s, s.vars.join('')], [0, 0, 1, '']);

  const phone = await track(await open(browser, 'phone', '/', { context: { reducedMotion: 'reduce' } }));
  await phone.ctx.addInitScript(`${ASK} try { localStorage.setItem('cover-tilt', '1'); } catch {}`);
  await phone.page.reload({ waitUntil: 'load' });
  await phone.page.waitForSelector(ON, { timeout: 30_000 });
  await tiltBack(phone.page);
  s = await state(phone.page, STILL);
  assert.deepEqual([s.tx, s.ty, s.s], [0, 0, 1], 'switched on before, still nothing');
  await openCoverPicker(phone.page);
  assert.equal(await phone.page.locator('.pk-tilt').count(), 0, 'not offered');
  assert.deepEqual([...desk.problems, ...phone.problems], []);
});
