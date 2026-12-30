/**
 * #174 on Add & remove: what arrives from the share sheet (a multipart POST to
 * /api/upload with no Origin, as the Shortcut sends it) shows in an Arrived
 * strip until Keep all; each tile moves and removes like its cell; a tile
 * named like a Match download offers Check. /get offers the Shortcut only when
 * the Mac serves it. Needs the throwaway server; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4443 E2E_DATA=<throwaway> \
 *   [E2E_STATIC_ORIGIN=<a PUBLIC_STATIC=true server>] \
 *     node --import tsx --test --test-concurrency=1 tests/round21-arrivals.e2e.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import sharp from 'sharp';
import { request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open } from './r13';

const STATIC_ORIGIN = process.env.E2E_STATIC_ORIGIN ?? '';
const PREFIX = 'R21ARR-';

let browser: Browser;
before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  browser = await launch();
  await keepAll();
});
after(async () => {
  await cleanUp();
  await keepAll();
  await browser?.close();
});

const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const store = (): { id: string; filename: string }[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const DOWNLOADS = () => path.join(DATA, '.archive/.match-calibration/downloads');

async function api<T>(fn: (a: Awaited<ReturnType<typeof pwRequest.newContext>>) => Promise<T>): Promise<T> {
  const a = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try { return await fn(a); } finally { await a.dispose(); }
}

/** Every arrival so far marked seen, so each test starts with none. */
async function keepAll() {
  await api(async (a) => {
    const d = await (await a.get('/api/arrivals')).json();
    const keep = (d.batches ?? []).map((b: { id: string }) => b.id);
    if (keep.length) await a.post('/api/arrivals', { headers: { origin: ORIGIN }, data: { keep } });
  });
}

/** Take out everything this file added: from the store, then those files (only) from the trash. */
async function cleanUp() {
  await api(async (a) => {
    for (const p of store().filter((s) => s.filename.startsWith(PREFIX))) {
      await a.post('/api/remove', { headers: { origin: ORIGIN }, data: { id: p.id } });
    }
    const names = fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(PREFIX)) : [];
    if (names.length) await a.post('/api/removed/empty', { headers: { origin: ORIGIN }, data: { names } });
  });
}

/** A new photo each run: an archive photo, cropped at random, so it is never a duplicate. */
async function photo(i: number): Promise<Buffer> {
  const p = store().filter((s) => !s.filename.startsWith(PREFIX))[10 + i * 17];
  const img = sharp(fs.readFileSync(path.join(DATA, 'Photos', p.filename))).rotate();
  const { width = 800, height = 600 } = await img.metadata();
  const f = 0.55 + (randomBytes(1)[0] / 255) * 0.3;
  return img
    .extract({ left: 0, top: 0, width: Math.round(width * f), height: Math.round(height * f) })
    .resize(1400, 1400, { fit: 'inside' })
    .jpeg({ quality: 86 })
    .toBuffer();
}

/** One multipart POST, built by hand so no Origin (or anything else) is added: the Shortcut's request. */
function share(files: { name: string; buf: Buffer }[]): Promise<{ status: number; body: { results: { status: string; id: string }[] }; sent: http.OutgoingHttpHeaders }> {
  const boundary = `----r21${randomBytes(8).toString('hex')}`;
  const parts: Buffer[] = [];
  for (const f of files) {
    parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photos"; filename="${f.name}"\r\nContent-Type: image/jpeg\r\n\r\n`));
    parts.push(f.buf, Buffer.from('\r\n'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const body = Buffer.concat(parts);
  const url = new URL('/api/upload', ORIGIN);
  const headers = { 'content-type': `multipart/form-data; boundary=${boundary}`, 'content-length': String(body.length) };
  const lib = url.protocol === 'https:' ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(url, { method: 'POST', headers, rejectUnauthorized: false }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body: JSON.parse(Buffer.concat(chunks).toString('utf8')), sent: req.getHeaders() }));
    });
    req.on('error', reject);
    req.end(body);
  });
}

async function shareNew(names: string[]): Promise<string[]> {
  const files = await Promise.all(names.map(async (n, i) => ({ name: `${PREFIX}${n}`, buf: await photo(i) })));
  const r = await share(files);
  assert.equal(r.sent.origin, undefined, 'the request carries no Origin');
  assert.equal(r.status, 200, JSON.stringify(r.body));
  const added = r.body.results.filter((x) => x.status === 'added').map((x) => x.id);
  assert.equal(added.length, names.length, `all added: ${JSON.stringify(r.body.results)}`);
  return added;
}

const READ = `(() => {
  const s = document.getElementById('arrived');
  return {
    shown: !!s && !s.hidden && s.getBoundingClientRect().height > 0,
    n: document.getElementById('arrived-n')?.textContent ?? null,
    tiles: [...document.querySelectorAll('#arrived .arr:not([hidden])')].map((t) => t.dataset.id),
  };
})()`;
type Strip = { shown: boolean; n: string | null; tiles: string[] };
const strip = (page: Page) => page.evaluate(READ) as Promise<Strip>;

test('a share with no Origin lands, and shows in Arrived after a reload', async () => {
  const ids = await shareNew(['a.jpg', 'b.jpg']);
  const o = await open(browser, 'desk', '/upload');
  try {
    const s = await strip(o.page);
    assert.equal(s.shown, true, 'the strip is shown');
    assert.equal(s.n, '2');
    assert.deepEqual([...s.tiles].sort(), [...ids].sort());
    assert.equal((await o.page.locator('#arrived-title').textContent())?.replace(/\s+/g, ' ').trim(), 'Arrived 2');
    await o.page.reload({ waitUntil: 'load' });
    await o.page.waitForTimeout(800);
    assert.deepEqual((await strip(o.page)).n, '2', 'still there after a reload');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await keepAll();
  }
});

test('Keep all clears the strip, and it stays cleared after a reload', async () => {
  await shareNew(['c.jpg']);
  const o = await open(browser, 'desk', '/upload');
  try {
    assert.equal((await strip(o.page)).shown, true);
    const kept = o.page.waitForResponse((r) => r.url().endsWith('/api/arrivals') && r.request().method() === 'POST');
    await o.page.locator('#arrived-keep').click();
    assert.equal((await kept).status(), 200);
    await o.page.waitForFunction(`document.getElementById('arrived').hidden`, null, { timeout: 5000 });
    await o.page.reload({ waitUntil: 'load' });
    await o.page.waitForTimeout(800);
    assert.equal(await o.page.locator('#arrived').count(), 0, 'no strip, and no empty text');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});

test('a tile moves to a chapter with Undo, and removes with Undo', async () => {
  const [id] = await shareNew(['d.jpg']);
  const o = await open(browser, 'desk', '/upload');
  const page = o.page;
  try {
    const tile = page.locator(`#arrived .arr[data-id="${id}"]`);
    const sel = tile.locator('select.arr-chapter');
    const before = await tile.locator('.arr-swatch').evaluate((e) => getComputedStyle(e).backgroundColor);
    const auto = await tile.getAttribute('data-auto');
    const values = await sel.locator('option').evaluateAll((os) => os.map((x) => (x as HTMLOptionElement).value));
    const target = values.find((v) => v !== 'auto' && v !== auto)!;
    const moved = page.waitForResponse((r) => r.url().endsWith('/api/chapter') && r.request().method() === 'POST');
    await sel.selectOption(target);
    assert.equal((await moved).status(), 200);
    await page.waitForFunction(`document.querySelector('#arrived .arr[data-id="${id}"]').classList.contains('moved')`, null, { timeout: 5000 });
    const bar = page.locator('.undo-bar:not([hidden])').filter({ hasText: 'Moved to' });
    await bar.waitFor({ timeout: 5000 });
    assert.notEqual(await tile.locator('.arr-swatch').evaluate((e) => getComputedStyle(e).backgroundColor), before, 'the swatch takes the new chapter’s colour');
    assert.equal(await sel.inputValue(), target);
    await bar.locator('.undo-btn').click();
    await page.waitForFunction(`!document.querySelector('#arrived .arr[data-id="${id}"]').classList.contains('moved')`, null, { timeout: 8000 });
    assert.equal(await sel.inputValue(), 'auto', 'back to automatic');

    const n = Number((await strip(page)).n);
    await tile.locator('.arr-remove').click();
    assert.equal(await tile.isHidden(), true, 'the tile goes with its cell');
    assert.equal((await strip(page)).n, String(n - 1));
    await page.locator('.undo-bar:not([hidden])').filter({ hasText: 'Removed' }).locator('.undo-btn').click();
    assert.equal(await tile.isVisible(), true, 'Undo brings it back');
    assert.equal((await strip(page)).n, String(n));
    assert.equal(await page.locator(`figure.cell[data-id="${id}"]`).count(), 1, 'and its cell');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await keepAll();
  }
});

test('an arrival named like a Match download offers Check, which opens the Check and runs only when pressed', { timeout: 300_000 }, async () => {
  // A real match whose photo is DSC09001.jpg, and its preset downloaded.
  const insp: { id: string }[] = JSON.parse(fs.readFileSync(path.join(DATA, '.archive/src/data/inspiration.json'), 'utf8'));
  const dlBefore = new Set(fs.existsSync(DOWNLOADS()) ? fs.readdirSync(DOWNLOADS()) : []);
  const matchId = await api(async (a) => {
    const r = await a.post('/api/match/analyse', {
      headers: { origin: ORIGIN }, timeout: 240_000,
      multipart: { ref: insp[0].id, baseline: 'export', photo: { name: `${PREFIX}DSC09001.jpg`, mimeType: 'image/jpeg', buffer: await photo(3) } },
    });
    const d = await r.json();
    assert.equal(d.ok, true, JSON.stringify(d).slice(0, 300));
    const p = await a.get(`/api/match/preset?id=${d.id}&strength=0.5&variant=full`);
    assert.equal(p.status(), 200);
    return d.id as string;
  });
  const [id] = await shareNew(['DSC09001.jpg']);
  const [plain] = await shareNew(['DSC09002.jpg']);
  const o = await open(browser, 'desk', '/upload');
  const page = o.page;
  try {
    assert.equal(await page.locator(`#arrived .arr[data-id="${plain}"] .arr-check`).count(), 0, 'no Check on a name with no download');
    const check = page.locator(`#arrived .arr[data-id="${id}"] .arr-check`);
    assert.equal(await check.textContent(), 'Check');
    const posts: string[] = [];
    page.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/api/match/roundtrip')) posts.push(r.url()); });
    await check.click();
    await page.waitForURL(/\/inspiration\?check=/, { timeout: 30_000 });
    await page.waitForSelector('#mx-result:not([hidden])', { timeout: 60_000 });
    await page.waitForSelector('.mx-rt-arrival', { timeout: 15_000 });
    assert.equal(await page.locator('#mx-tab-check').getAttribute('aria-selected'), 'true', 'the Check tab is open');
    assert.equal((await page.locator('.mx-rt-applied legend').textContent())?.trim(), 'After applying it, you…', 'with its usual question');
    assert.equal((await page.locator('.mx-rt-arrival-name').textContent())?.trim(), `${PREFIX}DSC09001.jpg`);
    const chosen = await page.locator('#mx-rt-dl').inputValue();
    const download = JSON.parse(fs.readFileSync(path.join(DOWNLOADS(), `${chosen}.json`), 'utf8'));
    assert.equal(download.matchId, matchId, 'the download it matched is the one chosen');
    await page.waitForTimeout(1500);
    assert.deepEqual(posts, [], 'nothing runs unasked');
    const done = page.waitForResponse((r) => r.url().endsWith('/api/match/roundtrip') && r.request().method() === 'POST', { timeout: 120_000 });
    await page.locator('#mx-rt-arrival-go').click();
    assert.equal((await done).status(), 200);
    await page.waitForSelector('.mx-rt-result', { timeout: 15_000 });
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await keepAll();
    for (const f of fs.existsSync(DOWNLOADS()) ? fs.readdirSync(DOWNLOADS()) : []) {
      if (!dlBefore.has(f)) fs.rmSync(path.join(DOWNLOADS(), f));
    }
  }
});

test('/get offers Get Shortcut when the Mac serves it', async () => {
  const o = await open(browser, 'desk', '/get');
  try {
    const block = o.page.locator('#get-shortcut');
    await block.waitFor({ state: 'visible', timeout: 10_000 });
    assert.equal((await o.page.locator('#get-shortcut-btn').textContent())?.trim(), 'Get Shortcut');
    assert.equal(await o.page.locator('#get-shortcut-btn').getAttribute('href'), '/api/shortcut');
    assert.equal((await o.page.locator('.get-shortcut-for').textContent())?.trim(), 'Share from Lightroom or Photos.');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});

test('/get on the published site has no Shortcut', { skip: !STATIC_ORIGIN && 'needs E2E_STATIC_ORIGIN' }, async () => {
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  try {
    const page = await ctx.newPage();
    await page.goto(`${STATIC_ORIGIN}/get`, { waitUntil: 'load', timeout: 60_000 });
    await page.waitForTimeout(1500);
    assert.ok(await page.locator('#get-btn').count(), 'the /get page itself is there');
    assert.equal(await page.locator('#get-shortcut').count(), 0, 'no Shortcut block');
    assert.equal(await page.getByText('Get Shortcut').count(), 0);
  } finally {
    await ctx.close();
  }
});
