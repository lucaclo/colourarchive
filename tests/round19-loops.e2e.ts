/**
 * Issue #210: every moving photo's loop at 60 fps. A new moving photo's loops come
 * out at 60/1; a loop made before at 30 is made again the first time it plays, once
 * per page; the grid plays six at once, and keeps 60 fps doing it (frame times at
 * 1440 px). Needs the throwaway server and ffmpeg, on a Mac with macOS 15.4 or later;
 * see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4442 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round19-loops.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import type { Motion } from '../src/lib/types';

const NAME = 'r19-loops';
const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const CLIP = path.join(CLIPS, `${NAME}.mp4`);
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';

type StoredPhoto = { id: string; filename: string; motion?: Motion };

let browser: Browser;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};

const IMG = () => path.join(DATA, '.archive/public/img');
const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const store = (): StoredPhoto[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const ours = () => store().filter((p) => p.filename.startsWith(`${NAME}.`));
const moving = () => store().filter((p) => p.motion?.loops.length);
const fileOf = (mp4: string) => path.join(IMG(), path.basename(mp4));
const rate = (file: string) =>
  execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim();
const frameOf = (id: string) => `.frame[data-id="${id}"]`;

async function until(what: string, ok: () => boolean, ms: number) {
  const end = Date.now() + ms;
  while (!ok()) {
    if (Date.now() > end) assert.fail(`timed out: ${what}`);
    await new Promise((r) => setTimeout(r, 500));
  }
}

async function cleanUp() {
  const api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    for (const p of ours()) {
      const r = await api.post('/api/remove', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ id: p.id })) });
      assert.equal(r.status(), 200, `removed ${p.id}`);
    }
    const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(`${NAME}.`)) : [];
    if (names.length) {
      await api.post('/api/removed/empty', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ names })) });
    }
  } finally {
    await api.dispose();
  }
}

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  if (!fs.existsSync(CLIP)) {
    fs.mkdirSync(CLIPS, { recursive: true });
    // 1920 wide, so it gets both loop widths; 30 fps, so its frames are made.
    execFileSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=size=1920x1080:rate=30:duration=5',
      '-vf', 'scroll=horizontal=0.004', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', CLIP,
    ]);
  }
  await cleanUp();
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  await cleanUp();
  await browser?.close();
});

async function brushRightHalf(page: Page) {
  const box = await page.locator(`${DIALOG} canvas`).boundingBox();
  assert.ok(box, 'the stage has a canvas');
  const at = (fx: number, fy: number): [number, number] => [box.x + box.width * fx, box.y + box.height * fy];
  await page.mouse.move(...at(0.55, 0.1));
  await page.mouse.down();
  for (const fy of [0.1, 0.3, 0.5, 0.7, 0.9]) {
    await page.mouse.move(...at(0.55, fy), { steps: 5 });
    await page.mouse.move(...at(0.95, fy), { steps: 10 });
  }
  await page.mouse.up();
}

test('a new moving photo’s loops come out at 60/1, both widths', async () => {
  const o = track(await open(browser, 'desk', '/upload'));
  await o.page.setInputFiles('#file', CLIP);
  await o.page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
  await brushRightHalf(o.page);
  const reply = o.page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 300_000 });
  await o.page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  const id: string = body.results[0].id;
  await o.page.waitForSelector(DIALOG, { state: 'hidden', timeout: 10_000 });

  const photo = store().find((p) => p.id === id);
  assert.ok(photo?.motion, 'a moving photo');
  assert.deepEqual(photo.motion.loops.map((l) => l.width), [960, 1920]);
  assert.equal(photo.motion.fps, 60, 'the store says 60');
  for (const l of photo.motion.loops) assert.equal(rate(fileOf(l.mp4)), '60/1', l.mp4);
  assert.deepEqual(fs.readdirSync(IMG()).filter((n) => n.startsWith('.') && n.includes(id)), [], 'no temporary file left');

  // Not asked to be made smooth again.
  const home = track(await open(browser, 'desk', '/'));
  assert.equal(await home.page.locator(`${frameOf(id)}[data-smooth]`).count(), 0);
  assert.deepEqual([...o.problems, ...home.problems], []);
});

test('a loop made at 30 fps is made again at 60 the first time it plays, asked once per page', async () => {
  // One of the throwaway's photos, put back as it was before loops were smooth:
  // a 30 fps loop and no rate in the store (written through the app's own store code).
  const photo = moving().find((p) => p.motion!.loops.length === 1 && !p.motion!.cover && !p.filename.startsWith(`${NAME}.`));
  assert.ok(photo?.motion, 'the throwaway has a moving photo with one loop');
  const file = fileOf(photo.motion.loops[0].mp4);
  const part = `${file}.r19.mp4`;
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-vf', 'fps=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', part]);
  fs.renameSync(part, file);
  process.env.COLOUR_ARCHIVE_DATA = DATA;
  const { setMotion } = await import('../src/lib/manifest');
  const { fps: _fps, ...old } = photo.motion;
  assert.ok(await setMotion(photo.id, old));
  assert.equal(rate(file), '30/1');

  const o = track(await open(browser, 'desk', '/'));
  const asks: string[] = [];
  o.page.on('request', (r) => {
    // Its neighbours may be asked for too, on the first run; this photo is the one watched.
    if (r.url().endsWith('/api/motion/loops') && JSON.parse(r.postData() ?? '{}').id === photo.id) asks.push(r.postData() ?? '');
  });
  assert.equal(await o.page.locator(`${frameOf(photo.id)}[data-smooth]`).count(), 1, 'the page knows it’s under 50 fps');
  assert.deepEqual(asks, [], 'not asked before it plays');
  await o.page.locator(frameOf(photo.id)).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await o.page.waitForSelector(`${frameOf(photo.id)} > video.loop.on`, { timeout: 30_000 });
  await until('the page asks', () => asks.length > 0, 5_000);
  assert.deepEqual(asks.map((a) => JSON.parse(a).id), [photo.id]);

  await until('the loop at 60 fps', () => store().find((p) => p.id === photo.id)?.motion?.fps === 60, 120_000);
  assert.equal(rate(file), '60/1');
  assert.deepEqual(fs.readdirSync(IMG()).filter((n) => n.startsWith('.') && n.includes(photo.id)), [], 'no temporary file left');

  // Away and back, and in the viewer: still asked once.
  await o.page.evaluate(() => scrollTo(0, 0));
  await o.page.waitForTimeout(500);
  await o.page.locator(frameOf(photo.id)).evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await o.page.locator(frameOf(photo.id)).click();
  await o.page.waitForSelector('#lb-loop.on', { timeout: 30_000 });
  assert.equal(asks.length, 1, 'once per page');

  const again = track(await open(browser, 'desk', '/'));
  assert.equal(await again.page.locator(`${frameOf(photo.id)}[data-smooth]`).count(), 0, 'not asked on the next page');
  assert.deepEqual([...o.problems, ...again.problems], []);
});

test('the grid plays six at once, at 60 fps, with frame times ≤ 17 ms at 1440 px', async () => {
  // Every moving photo smooth first, the way the page asks for it.
  const api = await pwRequest.newContext({ baseURL: ORIGIN });
  for (const p of moving()) {
    if ((p.motion!.fps ?? 0) >= 50) continue;
    const r = await api.post('/api/motion/loops', { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify({ id: p.id })) });
    assert.equal(r.status(), 202);
  }
  await api.dispose();
  await until('every loop at 60 fps', () => moving().every((p) => p.motion!.fps === 60), 300_000);
  assert.ok(moving().length >= 6, 'six moving photos in the throwaway');

  const o = track(await open(browser, 'desk', '/'));
  // They sit in one column; the window is made tall enough (still 1440 wide) to show six.
  const sixTogether = () => o.page.evaluate(() => {
    const tops = [...document.querySelectorAll<HTMLElement>('.frame[data-loops]')]
      .map((f) => { const r = f.getBoundingClientRect(); return { top: r.top + scrollY, bottom: r.bottom + scrollY }; })
      .sort((a, b) => a.top - b.top);
    let best = { top: 0, height: Infinity };
    for (let i = 0; i + 6 <= tops.length; i++) {
      const height = Math.max(...tops.slice(i, i + 6).map((t) => t.bottom)) - tops[i].top;
      if (height < best.height) best = { top: tops[i].top, height };
    }
    return best;
  });
  await o.page.setViewportSize({ width: 1440, height: Math.ceil((await sixTogether()).height) + 40 });
  await o.page.waitForTimeout(500);
  // The chapter openers are sized by the window, so where the six are moves with it.
  await o.page.evaluate((top) => scrollTo(0, top - 20), (await sixTogether()).top);
  await o.page.waitForFunction(() => document.querySelectorAll('.frame > video.loop.on').length >= 6, null, { timeout: 30_000 });
  await o.page.waitForTimeout(1_000);

  // tsx names the functions inside with a helper the page doesn't have.
  await o.page.evaluate('window.__name = (f) => f');
  const result = await o.page.evaluate(async () => {
    const videos = [...document.querySelectorAll<HTMLVideoElement>('.frame > video.loop')].filter((v) => !v.paused);
    const raf: number[] = [];
    const vfc: number[][] = videos.map(() => []);
    let last = 0;
    const stop = performance.now() + 4_000;
    await new Promise<void>((done) => {
      const tick = (t: number) => {
        if (last) raf.push(t - last);
        last = t;
        if (t < stop) requestAnimationFrame(tick);
        else done();
      };
      requestAnimationFrame(tick);
      videos.forEach((v, i) => {
        let prev = 0;
        const frame = (now: number) => {
          if (prev) vfc[i].push(now - prev);
          prev = now;
          if (now < stop) v.requestVideoFrameCallback(frame);
        };
        v.requestVideoFrameCallback(frame);
      });
    });
    const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : Infinity; };
    return {
      playing: videos.length,
      srcs: videos.map((v) => new URL(v.currentSrc).pathname),
      raf: { median: median(raf), n: raf.length },
      vfc: vfc.map((d) => ({ median: median(d), n: d.length })),
      all: median(vfc.flat()),
      // Shown frames a second, all six together, and the slowest tenth of the gaps.
      fps: vfc.reduce((a, d) => a + d.length, 0) / videos.length / 4,
      p90: [...vfc.flat()].sort((a, b) => a - b)[Math.floor(vfc.flat().length * 0.9)],
    };
  });
  console.log(`# frame times: rAF median ${result.raf.median.toFixed(2)} ms (${result.raf.n}); video frames median ${result.all.toFixed(2)} ms, p90 ${result.p90.toFixed(2)} ms, ${result.fps.toFixed(1)} shown a second; per video ${result.vfc.map((v) => `${v.median.toFixed(1)}/${v.n}`).join(' ')}`);
  assert.equal(result.playing, 6, 'six at once, no more');
  for (const src of result.srcs) assert.equal(rate(fileOf(src)), '60/1', src);
  assert.ok(result.raf.median <= 17, `rAF median ${result.raf.median}`);
  assert.ok(result.all <= 17, `video frame median ${result.all}`);
  assert.deepEqual(o.problems, []);
});
