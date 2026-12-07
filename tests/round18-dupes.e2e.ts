/**
 * Round 18, U3: "Same photo twice, caught at the door". On Add & remove, a
 * photo already in the archive under another name is skipped and its line
 * names the photo it matches; a RAW beside its JPEG (in the batch, or already
 * in the archive) belongs to that photo and is counted neither way. Needs the
 * throwaway server; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4418 E2E_DATA=$PWD/node_modules/.cache/r18-archive \
 *     node --import tsx --test tests/round18-dupes.e2e.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open } from './r13';

const SHOTS = 'node_modules/.cache/r18';
const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const store = (): { id: string; filename: string }[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const trashed = (prefix: string) => (fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(prefix)) : []);
const stemOf = (p: { id: string; filename: string }) => p.filename.replace(`.${p.id}`, '').replace(/\.[^.]+$/, '');

let browser: Browser;
let startCount = 0;
before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  startCount = store().length;
  browser = await launch();
});
after(async () => {
  await browser?.close();
  assert.equal(store().length, startCount, 'the throwaway holds what it held before');
});

/** Take out everything a test added under `prefix`: from the store, then those files (only) from the trash. */
async function cleanUp(prefix: string) {
  const api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  try {
    for (const p of store().filter((s) => s.filename.startsWith(prefix))) {
      await api.post('/api/remove', { headers: { origin: ORIGIN }, data: { id: p.id } });
    }
    const names = trashed(prefix);
    if (names.length) await api.post('/api/removed/empty', { headers: { origin: ORIGIN }, data: { names } });
  } finally {
    await api.dispose();
  }
}

async function addFiles(page: Page, files: string[]): Promise<string> {
  await page.setInputFiles('#file', files);
  await page.waitForFunction(() => {
    const t = document.getElementById('status-text')?.textContent ?? '';
    return /added/.test(t) && !/Sending|Processing/.test(t);
  }, null, { timeout: 120_000 });
  return (await page.locator('#status-text').textContent())?.trim() ?? '';
}

const manageCount = (page: Page) => page.locator('#manage-count').textContent().then((t) => Number(t));
/** The line for the file called `name`, in either list. */
const lineFor = (page: Page, list: '#results' | '#not-added', name: string) =>
  page.locator(`${list} li`).filter({ has: page.locator('.fn', { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(600);   // the rows' entrance
  await page.locator('#status').scrollIntoViewIfNeeded();
  await page.screenshot({ path: `${SHOTS}/u3-${name}.png` });
}

test('desk: a photo already in the archive, under a new name, says which photo and adds nothing', async () => {
  const stamp = `r18-dup-${Date.now()}`;
  const there = store().find((p) => fs.existsSync(path.join(DATA, 'Photos', p.filename)));
  assert.ok(there, 'an archive photo with its original on disk');
  const copy = path.join(DATA, '..', `${stamp}-renamed.jpg`);
  fs.copyFileSync(path.join(DATA, 'Photos', there.filename), copy);
  const o = await open(browser, 'desk', '/upload');
  try {
    const page = o.page;
    const count = await manageCount(page);
    const status = await addFiles(page, [copy]);
    assert.equal(status, '1 not added');
    const line = lineFor(page, '#not-added', `${stamp}-renamed.jpg`);
    assert.equal(await line.count(), 1);
    const says = line.locator('.ch.skip');
    assert.equal((await says.textContent())?.trim(), `Already in: ${stemOf(there)}`);
    assert.equal(await says.getAttribute('href'), `/#photo=${there.id}`, 'and links to it');
    assert.equal(await manageCount(page), count, 'the count did not rise');
    assert.equal(store().length, startCount, 'nothing new in the store');
    assert.equal(store().filter((p) => p.filename.startsWith(stamp)).length, 0);
    assert.ok(await page.locator('#review-open').isHidden(), 'nothing to review');
    await shot(page, 'already-in');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await cleanUp(`${stamp}-`);
    fs.rmSync(copy, { force: true });
  }
});

test('desk: a RAW beside its JPEG belongs to it, not to "not added"; a lone RAW is still refused', async () => {
  const stamp = `r18-raw-${Date.now()}`;
  const dir = path.join(DATA, '..');
  const jpeg = path.join(dir, `${stamp}-x.jpg`);
  const twin = path.join(dir, `${stamp}-X.ARW`);           // the same stem, another case
  const lone = path.join(dir, `${stamp}-lone.arw`);
  const archived = store().find((p) => /^[A-Za-z0-9_-]+$/.test(stemOf(p)))!;
  const archivedRaw = path.join(dir, `${stemOf(archived)}.ARW`);   // its JPEG is already in
  await sharp({ create: { width: 360, height: 240, channels: 3, background: { r: 170, g: 90, b: 150 } } })
    .withMetadata({ exif: { IFD0: { ImageDescription: stamp } } })
    .jpeg()
    .toFile(jpeg);
  // Not real RAWs: the page pairs by name and never sends them.
  for (const f of [twin, lone, archivedRaw]) fs.writeFileSync(f, Buffer.from(`fake raw ${stamp}`));
  const ours = () => store().filter((p) => p.filename.startsWith(`${stamp}-`));
  const o = await open(browser, 'desk', '/upload');
  try {
    const page = o.page;
    const count = await manageCount(page);
    const status = await addFiles(page, [twin, jpeg, lone, archivedRaw]);
    assert.equal(status, '1 added · 1 not added', 'the paired RAWs are counted neither way');
    assert.equal(ours().length, 1, 'the JPEG went in');
    assert.equal(await manageCount(page), count + 1);

    // Each paired RAW sits with the added rows, quietly, not as an error.
    for (const [name, partner] of [[`${stamp}-X.ARW`, `${stamp}-x`], [`${stemOf(archived)}.ARW`, stemOf(archived)]]) {
      const line = lineFor(page, '#results', name);
      assert.equal(await line.count(), 1, `${name} has a line`);
      assert.equal((await line.locator('.ch').textContent())?.trim(), `With ${partner}`);
      assert.equal(await line.locator('.err').count(), 0, `${name} is not an error`);
      assert.equal(await lineFor(page, '#not-added', name).count(), 0, `${name} is not in "not added"`);
    }
    // A RAW with no JPEG keeps today's words.
    const notAdded = await page.locator('#not-added li').allTextContents();
    assert.equal(notAdded.length, 1);
    assert.ok(notAdded[0].includes(`${stamp}-lone.arw`) && notAdded[0].includes('Camera RAW isn’t supported'), notAdded[0]);
    await shot(page, 'raw-paired');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await cleanUp(`${stamp}-`);
    for (const f of [jpeg, twin, lone, archivedRaw]) fs.rmSync(f, { force: true });
  }
});

test('desk: a RAW whose JPEG fails is refused with it, never left reading "With …"; a RAW alone with its photo in says so', async () => {
  const stamp = `r18-rawfail-${Date.now()}`;
  const dir = path.join(DATA, '..');
  const broken = path.join(dir, `${stamp}-b.jpg`);
  const twin = path.join(dir, `${stamp}-b.ARW`);
  fs.writeFileSync(broken, Buffer.from(`not a jpeg ${stamp}`));   // the Mac can't read it
  fs.writeFileSync(twin, Buffer.from(`fake raw ${stamp}`));
  const archived = store().find((p) => /^[A-Za-z0-9_-]+$/.test(stemOf(p)))!;
  const archivedRaw = path.join(dir, `${stemOf(archived)}.ARW`);
  fs.writeFileSync(archivedRaw, Buffer.from(`fake raw ${stamp}`));
  const o = await open(browser, 'desk', '/upload');
  try {
    const page = o.page;
    const status = await addFiles(page, [twin, broken]);
    assert.equal(status, '2 not added', 'the JPEG and its RAW');
    assert.equal(await lineFor(page, '#results', `${stamp}-b.ARW`).count(), 0, 'no "With …" line left behind');
    const raw = lineFor(page, '#not-added', `${stamp}-b.ARW`);
    assert.equal(await raw.count(), 1);
    assert.match((await raw.textContent()) ?? '', /Camera RAW isn’t supported/);

    await page.setInputFiles('#file', [archivedRaw]);
    await page.waitForFunction(() => /already in/.test(document.getElementById('status-text')?.textContent ?? ''), null, { timeout: 30_000 });
    assert.equal((await page.locator('#status-text').textContent())?.trim(), '1 already in');
    assert.equal((await lineFor(page, '#results', `${stemOf(archived)}.ARW`).locator('.ch').last().textContent())?.trim(), `With ${stemOf(archived)}`);
    assert.equal(store().length, startCount);
    assert.deepEqual(o.problems.filter((p) => !/\b(415|422|400|500)\b|Failed to load resource/.test(p)), []);
  } finally {
    await o.ctx.close();
    await cleanUp(`${stamp}-`);
    for (const f of [broken, twin, archivedRaw]) fs.rmSync(f, { force: true });
  }
});
