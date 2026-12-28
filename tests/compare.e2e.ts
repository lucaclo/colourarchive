/**
 * Compare grades (#231, 0.4): /compare shows the newest round's next pair,
 * sides at random, and Left, Right and Same pick by button, by ← → ↓ and by a
 * swipe. Each pick lands in the round's choices.jsonl; when every pair is
 * picked the buttons are disabled; with no round, "Nothing to compare".
 *
 * Against a throwaway server only. The test makes its own small round in the
 * data folder (made here with sharp, not by the renderer), moves any other
 * rounds aside while it runs, and puts them back after.
 *
 *   E2E_ORIGIN=https://localhost:4431 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/compare.e2e.ts
 *
 * E2E_SHOTS=<folder> also takes the page at phone, iPad and desk, light and dark.
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import type { Browser, BrowserContext, BrowserContextOptions, Page } from 'playwright';
import { DATA, launch, ORIGIN, SIZES } from './r13';

const COMPARE = path.join(DATA, '.archive', 'compare');
/** Where the data folder's own rounds wait while the test runs. */
const ASIDE = path.join(DATA, '.archive', 'compare.e2e-aside');
const NAME = 'e2e-compare';
const ROUND = path.join(COMPARE, NAME);
const PAIRS = 12;

let browser: Browser;
let ctx: BrowserContext | null = null;
let problems: string[] = [];
let filesBefore: string[] = [];

type Pair = { id: string; photo: string; board: string; a: string; b: string; files: Record<string, string> };
let pairs: Pair[] = [];

function listFiles(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const at = path.join(dir, d.name);
    if (at === COMPARE || at === ASIDE) return [];
    return d.isDirectory() ? listFiles(at, base) : [path.relative(base, at)];
  }).sort();
}

/** A small picture: a sky and a ground, tinted by version, landscape or portrait. */
function picture(hue: number, tall: boolean): Promise<Buffer> {
  const [w, h] = tall ? [400, 600] : [600, 400];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="hsl(${hue} 45% 70%)"/><stop offset="0.6" stop-color="hsl(${hue + 30} 35% 45%)"/><stop offset="1" stop-color="hsl(${hue + 60} 30% 20%)"/>
    </linearGradient></defs>
    <rect width="100%" height="100%" fill="url(#s)"/><circle cx="${w * 0.7}" cy="${h * 0.3}" r="${h * 0.08}" fill="hsl(${hue + 20} 80% 85%)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).jpeg({ quality: 80 }).toBuffer();
}

/** The round: PAIRS pairs between versions x and y, no picks yet. */
async function makeRound() {
  fs.rmSync(ROUND, { recursive: true, force: true });
  fs.mkdirSync(ROUND, { recursive: true });
  pairs = [];
  for (let i = 0; i < PAIRS; i++) {
    const files = { x: `e2e${i}x.jpg`, y: `e2e${i}y.jpg` };
    fs.writeFileSync(path.join(ROUND, files.x), await picture(20 + i * 7, i % 3 === 0));
    fs.writeFileSync(path.join(ROUND, files.y), await picture(190 + i * 7, i % 3 === 0));
    pairs.push({ id: `pair${i}`, photo: `photo${i % 4}`, board: `board${i % 3}`, a: 'x', b: 'y', files });
  }
  const round = { name: NAME, made: new Date().toISOString(), versions: { x: {}, y: { zoneMix: 0 } }, pairs };
  fs.writeFileSync(path.join(ROUND, 'round.json'), JSON.stringify(round, null, 2));
}

type Line = { pair: string; left: string; right: string; pick: string; at: string };
const picks = (): Line[] => {
  const file = path.join(ROUND, 'choices.jsonl');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
};

before(async () => {
  assert.ok(DATA && fs.existsSync(path.join(DATA, '.archive')), 'E2E_DATA names a throwaway data folder');
  assert.ok(!fs.existsSync(ASIDE), `${ASIDE} is left from a run that stopped: put its rounds back in ${COMPARE} first`);
  if (fs.existsSync(COMPARE)) fs.renameSync(COMPARE, ASIDE);
  filesBefore = listFiles(DATA);
  browser = await launch();
});
after(async () => {
  await browser?.close();
  fs.rmSync(COMPARE, { recursive: true, force: true });
  if (fs.existsSync(ASIDE)) fs.renameSync(ASIDE, COMPARE);
});
afterEach(async () => {
  await ctx?.close();
  ctx = null;
});

async function page(size: keyof typeof SIZES = 'desk', extra: BrowserContextOptions = {}): Promise<Page> {
  ctx = await browser.newContext({ ...SIZES[size], ignoreHTTPSErrors: true, serviceWorkers: 'block', ...extra });
  const p = await ctx.newPage();
  problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('response', (r) => {
    if (r.url().startsWith(ORIGIN) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url().slice(ORIGIN.length)}`);
  });
  await p.goto(`${ORIGIN}/compare`, { waitUntil: 'load', timeout: 60_000 });
  await p.waitForTimeout(800);
  await p.addStyleTag({ content: 'astro-dev-toolbar{display:none!important}' }).catch(() => {});
  return p;
}

const countIs = (p: Page, text: string) =>
  p.waitForFunction(`document.getElementById('cmp-count')?.textContent === ${JSON.stringify(text)}`, undefined, { timeout: 10_000 });

/** Both pictures loaded, side by side, and nothing over either. */
async function twoPictures(p: Page) {
  await p.waitForFunction(`[...document.querySelectorAll('.cmp-pic')].every((i) => !i.hidden && i.complete && i.naturalWidth > 0)`, undefined, { timeout: 10_000 });
  const seen = await p.evaluate(`[...document.querySelectorAll('.cmp-pic')].map((i) => {
    const r = i.getBoundingClientRect();
    return { x: r.left, w: r.width, h: r.height, top: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === i };
  })`) as { x: number; w: number; h: number; top: boolean }[];
  assert.equal(seen.length, 2);
  assert.ok(seen.every((s) => s.w > 100 && s.h > 100 && s.top), JSON.stringify(seen));
  assert.ok(seen[0].x < seen[1].x, 'side by side');
}

/** The left picture's file, and the right's. */
const shown = (p: Page) => p.evaluate(`['cmp-left', 'cmp-right'].map((id) => new URL(document.getElementById(id).src).searchParams.get('file'))`) as Promise<string[]>;

/** The last pick says what was asked, and its sides are the pictures that were showing. */
function lastPick(want: string, files: string[]) {
  const all = picks();
  const line = all[all.length - 1];
  assert.equal(line.pick, want);
  const pair = pairs.find((x) => x.id === line.pair)!;
  assert.ok(pair, `a pair of the round: ${line.pair}`);
  assert.deepEqual([pair.files[line.left], pair.files[line.right]], files, 'recorded sides are the shown ones');
  assert.ok(!Number.isNaN(Date.parse(line.at)));
}

test('keys and buttons each pick, sides vary, and the end disables the buttons', async () => {
  await makeRound();
  const p = await page('desk');
  await twoPictures(p);
  assert.equal(await p.locator('#cmp-count').textContent(), `1 of ${PAIRS}`);
  assert.equal(await p.locator('#cmp-count').getAttribute('aria-live'), 'polite');
  assert.deepEqual(await p.locator('.cmp-picks .btn').allTextContents(), ['Left', 'Same', 'Right']);

  const steps: [string, string, () => Promise<void>][] = [
    ['← picks Left', 'left', () => p.keyboard.press('ArrowLeft')],
    ['→ picks Right', 'right', () => p.keyboard.press('ArrowRight')],
    ['↓ picks Same', 'same', () => p.keyboard.press('ArrowDown')],
    ['Left', 'left', () => p.getByRole('button', { name: 'Left' }).click()],
    ['Right', 'right', () => p.getByRole('button', { name: 'Right' }).click()],
    ['Same', 'same', () => p.getByRole('button', { name: 'Same' }).click()],
  ];
  let n = 1;
  for (const [what, want, act] of steps) {
    const files = await shown(p);
    await act();
    await countIs(p, `${++n} of ${PAIRS}`);
    assert.equal(picks().length, n - 1, what);
    lastPick(want, files);
    await twoPictures(p);
  }
  // A held key picks once: its repeats pick nothing.
  const files = await shown(p);
  await p.keyboard.down('ArrowLeft');
  await countIs(p, `${++n} of ${PAIRS}`);
  await p.keyboard.down('ArrowLeft');
  await p.waitForTimeout(400);
  await p.keyboard.up('ArrowLeft');
  assert.equal(picks().length, n - 1);
  assert.equal(await p.locator('#cmp-count').textContent(), `${n} of ${PAIRS}`);
  lastPick('left', files);
  // The rest; the last pick leaves the count at its total, with the buttons disabled.
  for (; n <= PAIRS; n++) {
    await twoPictures(p);
    await p.keyboard.press(n % 2 ? 'ArrowRight' : 'ArrowLeft');
    if (n < PAIRS) await countIs(p, `${n + 1} of ${PAIRS}`);
    else await p.waitForFunction(`document.querySelectorAll('.cmp-picks .btn:disabled').length === 3`, undefined, { timeout: 10_000 });
  }
  const all = picks();
  assert.equal(all.length, PAIRS, 'one pick per pair');
  assert.equal(new Set(all.map((l) => l.pair)).size, PAIRS, 'every pair once');
  assert.deepEqual([...new Set(all.map((l) => l.left))].sort(), ['x', 'y'], 'sides vary across pairs');
  assert.notDeepEqual(all.map((l) => l.pair), pairs.map((x) => x.id), 'pairs come shuffled');

  // The end: buttons disabled, every pair counted, the pictures gone; a key does nothing.
  assert.equal(await p.locator('#cmp-count').textContent(), `${PAIRS} of ${PAIRS}`);
  assert.equal(await p.locator('.cmp-picks .btn:disabled').count(), 3);
  assert.equal(await p.locator('.cmp-pic:visible').count(), 0);
  await p.keyboard.press('ArrowLeft');
  await p.waitForTimeout(300);
  assert.equal(picks().length, PAIRS);
  // And it stays so on a reload.
  await p.reload({ waitUntil: 'load' });
  await countIs(p, `${PAIRS} of ${PAIRS}`);
  assert.equal(await p.locator('.cmp-picks .btn:disabled').count(), 3);
  assert.deepEqual(problems, []);
  assert.deepEqual(listFiles(DATA), filesBefore, 'nothing else in the data folder changed');
});

test('a reload keeps the order, and a pick goes to the pair shown', async () => {
  await makeRound();
  const p = await page('desk');
  await twoPictures(p);
  const first = (await shown(p)).sort();
  await p.reload({ waitUntil: 'load' });
  await twoPictures(p);
  assert.deepEqual((await shown(p)).sort(), first, 'the same pair first, sides drawn again');
  // The API refuses a pick that names the wrong versions, a pair picked already, and a path out of the round.
  const api = p.request;
  const headers = { 'content-type': 'application/json', origin: ORIGIN };
  const bad = await api.post(`${ORIGIN}/api/compare`, { headers, data: Buffer.from(JSON.stringify({ round: NAME, pair: 'pair0', left: 'x', right: 'z', pick: 'left' })) });
  assert.equal(bad.status(), 400);
  const ok = await api.post(`${ORIGIN}/api/compare`, { headers, data: Buffer.from(JSON.stringify({ round: NAME, pair: 'pair0', left: 'y', right: 'x', pick: 'same' })) });
  assert.equal(ok.status(), 200);
  const again = await api.post(`${ORIGIN}/api/compare`, { headers, data: Buffer.from(JSON.stringify({ round: NAME, pair: 'pair0', left: 'x', right: 'y', pick: 'left' })) });
  assert.equal(again.status(), 409);
  assert.deepEqual(picks().map((l) => [l.pair, l.left, l.right, l.pick]), [['pair0', 'y', 'x', 'same']]);
  for (const file of ['../e2e-compare/round.json', 'round.json', '..%2Fround.json', 'nope.jpg']) {
    assert.equal((await api.get(`${ORIGIN}/api/compare/image?round=${NAME}&file=${file}`)).status(), 404, file);
  }
  assert.equal((await api.get(`${ORIGIN}/api/compare/image?round=..&file=e2e0x.jpg`)).status(), 404);
  assert.equal((await api.get(`${ORIGIN}/api/compare/image?round=${NAME}&file=e2e0x.jpg`)).status(), 200);
  assert.deepEqual(problems, []);
});

test('on a phone, a swipe left picks Left, right picks Right, down picks Same', async () => {
  await makeRound();
  const p = await page('phone');
  await twoPictures(p);
  const cdp = await ctx!.newCDPSession(p);
  const box = (await p.locator('#cmp-stage').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const swipe = async (dx: number, dy: number) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
    for (let k = 1; k <= 6; k++) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx + (dx * k) / 6, y: cy + (dy * k) / 6 }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  let n = 1;
  for (const [dx, dy, want] of [[-120, 10, 'left'], [120, -10, 'right'], [8, 140, 'same']] as const) {
    const files = await shown(p);
    await swipe(dx, dy);
    await countIs(p, `${++n} of ${PAIRS}`);
    lastPick(want, files);
    await twoPictures(p);
  }
  // A short drag picks nothing.
  await swipe(-15, 0);
  await p.waitForTimeout(400);
  assert.equal(picks().length, 3);
  assert.deepEqual(problems, []);
});

test('with no round: "Nothing to compare"', async () => {
  fs.rmSync(COMPARE, { recursive: true, force: true });
  const p = await page('desk');
  assert.equal((await p.locator('.cmp-none').textContent())?.trim(), 'Nothing to compare');
  assert.equal(await p.locator('.cmp-picks .btn').count(), 0);
  assert.equal(await p.locator('.cmp-pic').count(), 0);
  assert.equal((await p.request.get(`${ORIGIN}/api/compare`)).status(), 404);
  assert.deepEqual(problems, []);
});

test('Shots: a pair, the end and no round, at phone, iPad and desk, light and dark', { skip: !process.env.E2E_SHOTS }, async () => {
  const out = process.env.E2E_SHOTS!;
  fs.mkdirSync(out, { recursive: true });
  await makeRound();
  for (const size of ['phone', 'ipad', 'desk'] as const) {
    for (const scheme of ['light', 'dark'] as const) {
      const p = await page(size, { colorScheme: scheme });
      await twoPictures(p);
      await p.mouse.move(0, 0);
      await p.screenshot({ path: path.join(out, `compare-${size}-${scheme}.png`) });
      await ctx?.close();
      ctx = null;
    }
  }
  // Every pair picked, then no round at all.
  const at = new Date().toISOString();
  fs.writeFileSync(path.join(ROUND, 'choices.jsonl'), pairs.map((x) => `${JSON.stringify({ pair: x.id, left: 'x', right: 'y', pick: 'same', at })}\n`).join(''));
  for (const [state, setup] of [['done', () => {}], ['none', () => fs.rmSync(COMPARE, { recursive: true, force: true })]] as const) {
    setup();
    for (const size of ['phone', 'ipad', 'desk'] as const) {
      const p = await page(size, { colorScheme: 'dark' });
      await p.screenshot({ path: path.join(out, `compare-${size}-${state}.png`) });
      await ctx?.close();
      ctx = null;
    }
  }
});
