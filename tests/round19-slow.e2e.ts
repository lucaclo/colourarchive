/**
 * Issue #215: Slow in the moving-photo maker. A 2 s pick with Slow on makes loops
 * at 60/1 that last twice as long as a normal make of the same pick, with twice its
 * frames and none repeated; the maker shows 4.0 s and plays the proxy at half speed;
 * a restore makes it slow again. Needs the throwaway server and ffmpeg, on a Mac
 * with macOS 15.4 or later; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4446 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round19-slow.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';
import type { Motion } from '../src/lib/types';

const NAME = 'r19-slow';
const CLIPS = path.resolve('node_modules/.cache/motion-clips');
const CLIP = path.join(CLIPS, `${NAME}.mp4`);
const DIALOG = '[role="dialog"][aria-label="Moving photo"]';
const SHOTS = process.env.E2E_SHOTS ?? path.resolve('design-shots/round-19');
const FRAME = 1 / 60;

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
const KEPT = (id: string) => path.join(DATA, 'Photos', '.motion', id, 'recipe.json');
const store = (): StoredPhoto[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const ours = () => store().filter((p) => p.filename.startsWith(`${NAME}.`));
const fileOf = (mp4: string) => path.join(IMG(), path.basename(mp4));
const own = { origin: ORIGIN, 'content-type': 'application/json' };

/** Rate, frame count and length of a loop file, as ffprobe reads them. */
function probe(file: string): { rate: string; frames: number; duration: number } {
  const [rate, duration, frames] = execFileSync('ffprobe', [
    '-v', 'error', '-select_streams', 'v:0', '-count_frames',
    '-show_entries', 'stream=r_frame_rate,duration,nb_read_frames', '-of', 'csv=p=0', file,
  ], { encoding: 'utf8' }).trim().split(',');
  return { rate, frames: Number(frames), duration: Number(duration) };
}

/** Each frame's md5: a frame shown twice in a row is a repeat. */
function repeats(file: string): number {
  const sums = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'framemd5', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    .split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split(',').pop()!.trim());
  return sums.filter((s, i) => i > 0 && s === sums[i - 1]).length;
}

async function cleanUp() {
  const api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    for (const p of ours()) {
      const r = await api.post('/api/remove', { headers: own, data: Buffer.from(JSON.stringify({ id: p.id })) });
      assert.equal(r.status(), 200, `removed ${p.id}`);
    }
    const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(`${NAME}.`)) : [];
    if (names.length) await api.post('/api/removed/empty', { headers: own, data: Buffer.from(JSON.stringify({ names })) });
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
  fs.mkdirSync(SHOTS, { recursive: true });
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

async function openMaker(page: Page) {
  await page.setInputFiles('#file', CLIP);
  await page.waitForSelector(`${DIALOG}[data-ready]`, { timeout: 120_000 });
}

/** The upload's reply, straight from the API (a routed upload loses its body), then dropped from staging. */
async function clipReply(): Promise<{ ok: boolean; token: string; frames: unknown }> {
  const api = await pwRequest.newContext({ baseURL: ORIGIN });
  try {
    const r = await api.post('/api/motion/clip', { headers: { origin: ORIGIN, 'x-file-name': `${NAME}.mp4` }, data: fs.readFileSync(CLIP), timeout: 120_000 });
    const body = await r.json();
    await api.delete(`/api/motion/clip?token=${body.token}`, { headers: { origin: ORIGIN } });
    return body;
  } finally {
    await api.dispose();
  }
}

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

const lengthShown = (page: Page) => page.locator(`${DIALOG} .mm-len`).textContent();
const slowSwitch = (page: Page) => page.locator(DIALOG).getByRole('checkbox', { name: 'Slow', exact: true });
/** The end handle to `t` whole seconds, a second a key (the start stays at 0). */
async function endAt(page: Page, t: number) {
  const end = page.getByRole('slider', { name: 'Loop end' });
  await end.focus();
  const steps = Math.round(t - Number(await end.getAttribute('aria-valuenow')));
  for (let i = 0; i < Math.abs(steps); i++) await page.keyboard.press(steps > 0 ? 'PageUp' : 'PageDown');
  assert.equal(Number(await end.getAttribute('aria-valuenow')), t);
}

async function add(page: Page): Promise<string> {
  await brushRightHalf(page);
  const reply = page.waitForResponse((r) => r.url().endsWith('/api/motion/make'), { timeout: 300_000 });
  await page.locator(`${DIALOG} .btn-primary`).click();
  const body = await (await reply).json();
  assert.equal(body.ok, true, `made: ${JSON.stringify(body)}`);
  await page.waitForSelector(DIALOG, { state: 'hidden', timeout: 10_000 });
  return body.results[0].id as string;
}

test('a 2 s pick with Slow on: loops at 60/1, twice as long as a normal make, twice the frames, none repeated; a restore keeps it slow', async () => {
  // A normal make of the same pick first, to compare with.
  const reply = await clipReply();
  assert.equal(reply.ok, true);
  assert.equal(reply.frames, true, 'this Mac makes the frames, so Slow is offered');
  const o = track(await open(browser, 'desk', '/upload'));
  await openMaker(o.page);
  assert.equal(await slowSwitch(o.page).isVisible(), true);
  assert.equal(await slowSwitch(o.page).isChecked(), false);
  await endAt(o.page, 2);
  assert.equal(await lengthShown(o.page), '2.0 s');
  const id = await add(o.page);
  const normal = store().find((p) => p.id === id)!.motion!;
  assert.equal(normal.fps, 60);
  const plain = Object.fromEntries(normal.loops.map((l) => [l.width, probe(fileOf(l.mp4))]));

  // Again with Slow: a 5 s span comes in to 4 (8.0 s shown), then the 2 s pick shows 4.0 s.
  await o.page.goto(`${ORIGIN}/upload`);
  await openMaker(o.page);
  await endAt(o.page, 5);
  assert.equal(await lengthShown(o.page), '5.0 s');
  await slowSwitch(o.page).check();
  assert.equal(await lengthShown(o.page), '8.0 s', 'the 8 s limit counts the slowed length');
  assert.equal(await o.page.getByRole('slider', { name: 'Loop end' }).getAttribute('aria-valuenow'), '4', 'the end came in to fit');
  await endAt(o.page, 2);
  assert.equal(await lengthShown(o.page), '4.0 s');
  assert.equal(await o.page.locator(`${DIALOG} video.mm-src`).nth(1).evaluate((v: HTMLVideoElement) => v.playbackRate), 0.5, 'the preview plays at half speed');
  await o.page.mouse.move(560, 30); // the app's cursor ring off the switch, for the shot
  await o.page.waitForTimeout(600);
  await o.page.screenshot({ path: path.join(SHOTS, '215-slow-1440.png') });
  const made = o.page.waitForRequest((r) => r.url().endsWith('/api/motion/make'));
  const again = add(o.page);
  assert.equal(JSON.parse((await made).postData() ?? '{}').slow, true, 'Add sends slow');
  assert.equal(await again, id, 'the same still: its loops replaced');

  const motion = store().find((p) => p.id === id)!.motion!;
  assert.equal(motion.fps, 60);
  assert.ok(Math.abs(motion.duration - 2 * normal.duration) < 0.002, `the store says the slowed length: ${motion.duration} vs ${normal.duration}`);
  assert.deepEqual(motion.loops.map((l) => l.width), [960, 1920]);
  for (const l of motion.loops) {
    const p = probe(fileOf(l.mp4));
    console.log(`# ${l.width}: slow ${p.rate} ${p.frames} frames ${p.duration} s; normal ${plain[l.width].frames} frames ${plain[l.width].duration} s`);
    assert.equal(p.rate, '60/1', l.mp4);
    assert.equal(p.frames, 2 * plain[l.width].frames, `${l.width}: twice the frames`);
    assert.ok(Math.abs(p.duration - 2 * plain[l.width].duration) <= FRAME + 1e-6, `${l.width}: twice as long (±1 frame)`);
    assert.ok(Math.abs(p.duration - motion.duration) <= FRAME + 1e-6, `${l.width}: as long as the store says`);
    assert.equal(repeats(fileOf(l.mp4)), 0, `${l.width}: no frame repeated`);
  }
  assert.deepEqual(JSON.parse(fs.readFileSync(KEPT(id), 'utf8')).recipe, { start: 0, end: 2, still: 0, slow: true }, 'the recipe keeps slow');
  assert.deepEqual(fs.readdirSync(IMG()).filter((n) => n.startsWith('.') && n.includes(id)), [], 'no temporary file left');

  // Removed and restored: the loops are made again from the recipe, slow.
  const api = await pwRequest.newContext({ baseURL: ORIGIN });
  try {
    const filename = store().find((p) => p.id === id)!.filename;
    assert.equal((await api.post('/api/remove', { headers: own, data: Buffer.from(JSON.stringify({ id })) })).status(), 200);
    assert.equal(store().some((p) => p.id === id), false);
    const r = await api.post('/api/removed/restore', { headers: own, data: Buffer.from(JSON.stringify({ name: filename })), timeout: 300_000 });
    assert.equal(r.status(), 200, await r.text());
  } finally {
    await api.dispose();
  }
  const restored = store().find((p) => p.id === id)?.motion;
  assert.ok(restored, 'a moving photo again');
  assert.equal(restored.fps, 60);
  assert.ok(Math.abs(restored.duration - motion.duration) < 0.002, `restored slow: ${restored.duration}`);
  for (const l of restored.loops) {
    const p = probe(fileOf(l.mp4));
    assert.equal(p.rate, '60/1');
    assert.equal(p.frames, 2 * plain[l.width].frames, `restored ${l.width}: twice the frames`);
  }
  assert.deepEqual(o.problems, []);
});

test('the time row at 390 px: Slow after the length, on one line', async () => {
  const o = track(await open(browser, 'phone', '/upload', { context: { viewport: { width: 390, height: 844 } } }));
  await openMaker(o.page);
  await slowSwitch(o.page).check();
  assert.equal(await lengthShown(o.page), '8.0 s');
  await o.page.waitForTimeout(600);
  // tsx names the functions inside with a helper the page doesn't have.
  await o.page.evaluate('window.__name = (f) => f');
  const boxes = await o.page.evaluate(() => {
    const box = (sel: string) => {
      const r = document.querySelector(`.mm-time ${sel}`)!.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    const row = document.querySelector('.mm-time')!.getBoundingClientRect();
    return { row: { left: row.left, right: row.right }, track: box('.mm-track'), len: box('.mm-len'), slow: box('.mm-slow'), width: innerWidth };
  });
  assert.equal(boxes.width, 390);
  const mid = (b: { top: number; bottom: number }) => (b.top + b.bottom) / 2;
  assert.ok(Math.abs(mid(boxes.slow) - mid(boxes.len)) < 2 && Math.abs(mid(boxes.slow) - mid(boxes.track)) < 2, `one line: ${JSON.stringify(boxes)}`);
  assert.ok(boxes.len.right <= boxes.slow.left && boxes.slow.right <= boxes.row.right + 0.5, 'Slow after the length, inside the row');
  assert.ok(boxes.track.right - boxes.track.left >= 150, `the track keeps room: ${boxes.track.right - boxes.track.left}`);
  await o.page.screenshot({ path: path.join(SHOTS, '215-slow-390.png') });
  await o.page.getByRole('button', { name: 'Cancel' }).click();
  assert.deepEqual(o.problems, []);
});
