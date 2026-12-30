/**
 * Round 21: By shoot, the archive as contact sheets (replica/round-15/ideas.md L3),
 * opened in place on the Archive like an album; and the zine filled from a list of
 * photos (/book/zine?ids=…), which a sheet's "Zine from this" opens. Needs the
 * throwaway server; see tests/r13.ts. Puts the throwaway's zine.json back as it was.
 *
 *   E2E_ORIGIN=http://localhost:4446 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round21-sheets.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, Page } from 'playwright';
import { DATA, launch, open, ORIGIN, type Opened } from './r13';
import { groupShoots, sheetHead, type Sheet } from '../src/lib/shoots';
import { spreadAcross } from '../src/lib/zine/fill';
import { COVER_PANEL, readingOrder, type ZineFormat } from '../src/lib/zine/imposition';
import { freshDoc } from '../src/lib/zine/doc';

let browser: Browser;
let opened: Opened | null = null;
let sheets: Sheet[] = [];
type Stored = { id: string; filename: string; width: number; height: number; medium?: string; exif: Record<string, string>; derivatives: { avif: string }[] };
let photos: Stored[] = [];
const zineFile = () => path.join(DATA, '.archive', 'zine.json');
const kept = new Map<string, Buffer | null>();

before(async () => {
  assert.ok(DATA, 'E2E_DATA names the throwaway data folder');
  browser = await launch();
  // What the page should show, from the archive the server reads.
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA, '.archive', 'src', 'data', 'manifest.json'), 'utf8'));
  photos = manifest.chapters.flatMap((c: { photos: Stored[] }) => c.photos);
  sheets = groupShoots(photos.map((p) => ({ id: p.id, filename: p.filename, medium: p.medium, camera: p.exif.camera, software: p.exif.software, capturedAt: p.exif.capturedAt })));
  assert.ok(sheets.some((s) => s.kind === 'digital') && sheets.some((s) => s.kind === 'film'), 'the throwaway has shoots and rolls');
  for (const f of [zineFile(), `${zineFile()}.bak`]) kept.set(f, fs.existsSync(f) ? fs.readFileSync(f) : null);
});
afterEach(async () => {
  await opened?.ctx.close();
  opened = null;
});
after(async () => {
  for (const [f, bytes] of kept) {
    if (bytes) fs.writeFileSync(f, bytes);
    else fs.rmSync(f, { force: true });
  }
  await browser?.close();
});

async function page(urlPath: string): Promise<Page> {
  opened = await open(browser, 'desk', urlPath);
  return opened.page;
}
function noProblems() {
  assert.deepEqual(opened?.problems ?? [], []);
}
async function until(what: () => Promise<boolean>, said: string) {
  for (let i = 0; i < 50; i++) {
    if (await what()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(said);
}
const total = () => sheets.reduce((n, s) => n + s.ids.length, 0);
const drawn = (p: Page) => p.locator('#album-collage .sheet').evaluateAll((els) => els.map((el) => ({
  key: (el as HTMLElement).dataset.sheet,
  head: el.querySelector('.sh-title')?.textContent ?? '',
  ids: [...el.querySelectorAll<HTMLElement>('.sh-cell')].map((c) => c.dataset.id),
  frames: [...el.querySelectorAll<HTMLElement>('.sh-cell')].map((c) => c.querySelector('.frame')?.getAttribute('data-id')),
})));
async function toByShoot(p: Page) {
  await p.locator('#brand').click();
  await p.getByRole('menuitem', { name: `By shoot ${total()}`, exact: true }).click();
  await until(async () => (await p.locator('#cover-title').textContent()) === 'By shoot', 'the title By shoot');
  await until(async () => (await p.locator('#album-collage .sheet').count()) === sheets.length, 'every sheet drawn');
}
/** Each photo, and the collage it sits in. */
const places = (p: Page) => p.locator('.archive .frame').evaluateAll((fs) => fs.map((f) => `${f.closest('.collage, .sheet')?.className} ${(f as HTMLElement).dataset.id}`).sort().join());

test('the brand menu opens By shoot: its sheets newest first, under the count line', async () => {
  const p = await page('/');
  await toByShoot(p);
  assert.equal(new URL(p.url()).pathname, '/album/by-shoot');
  assert.equal((await p.locator('.cover-kicker').textContent())?.trim(), `${total()} photographs`);
  assert.equal(await p.locator('.chapter-gap:visible').count(), 0, 'the chapters give way');

  const got = await drawn(p);
  assert.deepEqual(got.map((s) => s.key), sheets.map((s) => s.key), 'one sheet per shoot or roll, newest first');
  assert.deepEqual(got.map((s) => s.ids), sheets.map((s) => s.ids), 'each in its own order');
  assert.deepEqual(got.map((s) => s.frames), got.map((s) => s.ids), 'every photo in its cell');
  sheets.forEach((s, i) => assert.ok(got[i].head.startsWith(sheetHead(s).name + (sheetHead(s).scanned ? ` ${sheetHead(s).scanned}` : '')), got[i].head));
  // Newest first, read off the page: each digital sheet starts before the one above it.
  const starts = await p.locator('#album-collage .sheet[data-kind="digital"] .sh-cell:first-child .frame').evaluateAll((fs) => fs.map((f) => (f as HTMLElement).dataset.captured!));
  assert.deepEqual([...starts].sort().reverse(), starts);
  assert.ok((await p.locator('#album-collage .sheet[data-kind="film"] .sh-when').first().textContent())?.startsWith(' scanned '), 'a roll says when it was scanned');
  noProblems();
});

test('a frame opens the photo viewer at that photo, stepping in the sheets’ order', async () => {
  const p = await page('/album/by-shoot');
  const order = sheets.flatMap((s) => s.ids);
  const film = sheets.find((s) => s.kind === 'film' && s.ids.length > 1)!;
  const id = film.ids[0];
  const frame = p.locator(`#album-collage .frame[data-id="${id}"]`);
  await frame.scrollIntoViewIfNeeded();
  await frame.click();
  await p.waitForSelector('#lightbox.show');
  assert.equal(await p.locator('#lb-img').getAttribute('data-id'), id);
  await p.keyboard.press('ArrowRight');
  await until(async () => (await p.locator('#lb-img').getAttribute('data-id')) === order[order.indexOf(id) + 1], 'the next frame of the roll');
  await p.keyboard.press('Escape');
  await p.waitForSelector('#lightbox', { state: 'hidden' });
  noProblems();
});

test('Back leaves By shoot for the Archive, every photo back in its chapter', async () => {
  const p = await page('/');
  const before = await places(p);
  await toByShoot(p);
  assert.ok(await p.evaluate(() => document.documentElement.classList.contains('by-shoot')));
  await p.goBack();
  await until(async () => (await p.locator('#cover-title').textContent()) === 'Colour Archive', 'the title Colour Archive');
  assert.equal(new URL(p.url()).pathname, '/');
  await until(async () => (await places(p)) === before, 'every photo is back where it was');
  assert.ok((await p.locator('.chapter-gap:visible').count()) > 0, 'the chapters are back');
  assert.equal(await p.locator('#album-collage .sheet').count(), 0);
  assert.ok(!(await p.evaluate(() => document.documentElement.classList.contains('by-shoot'))));
  noProblems();
});

/** The zine's photos, page by page in reading order. */
async function zinePages(p: Page): Promise<{ version: string; ids: (string | null)[]; format: ZineFormat }> {
  const j = await (await p.request.get(`${ORIGIN}/api/zine`)).json();
  const format = j.doc.format as ZineFormat;
  return { version: j.version, format, ids: readingOrder(format).map((slot) => j.doc.pages[slot].photo?.id ?? null) };
}
async function zineFrom(p: Page, sheet: Sheet, ask: boolean) {
  await p.goto(`${ORIGIN}/album/by-shoot`, { waitUntil: 'load' });
  const btn = p.locator(`#album-collage .sheet[data-sheet="${sheet.key}"] a`, { hasText: 'Zine from this' });
  await btn.scrollIntoViewIfNeeded();
  const saved = p.waitForResponse((r) => r.url().endsWith('/api/zine') && r.request().method() === 'POST' && r.status() === 200);
  await btn.click();
  await p.waitForSelector('html[data-zine-loaded]', { timeout: 20_000 });
  assert.equal(new URL(p.url()).search, '', 'the address is /book/zine again');
  const confirm = p.locator('#zn-confirm');
  if (ask) {
    await until(() => confirm.evaluate((d) => (d as HTMLDialogElement).open), 'Replace these pages? is asked');
    assert.equal(await p.locator('#zn-confirm-title').textContent(), 'Replace these pages?');
    await p.click('#zn-confirm-ok');
  } else {
    assert.equal(await confirm.evaluate((d) => (d as HTMLDialogElement).open), false, 'an empty zine is filled at once');
  }
  await saved;
}

test('Zine from this spreads a sheet’s photos across the zine in order, asking first over a full one', async () => {
  const p = await page('/album/by-shoot');
  // Start from an empty zine, on the paper and at the page count it has.
  const start = await zinePages(p);
  const had = JSON.parse(fs.readFileSync(zineFile(), 'utf8'));
  fs.writeFileSync(zineFile(), JSON.stringify(freshDoc(had.paper, start.format)));

  const long = sheets.find((s) => s.ids.length > readingOrder(start.format).length) ?? [...sheets].sort((a, b) => b.ids.length - a.ids.length)[0];
  await zineFrom(p, long, false);
  let now = await zinePages(p);
  assert.deepEqual(now.ids, spreadAcross(long.ids, now.ids.length).map((id) => id ?? null), 'the sheet across every page, in order');

  const short = sheets.find((s) => s.ids.length >= 2 && s.ids.length < now.ids.length && s.key !== long.key)!;
  await zineFrom(p, short, true);
  now = await zinePages(p);
  assert.deepEqual(now.ids, spreadAcross(short.ids, now.ids.length).map((id) => id ?? null), 'its first pages, each photo once');
  noProblems();
});

test('/book/zine?ids= with an unknown id leaves the zine as it was', async () => {
  // A zine with a photo on its cover, as the page would save it.
  const doc = freshDoc();
  const ph = photos[0];
  doc.pages[COVER_PANEL].photo = { kind: 'archive', id: ph.id, thumb: ph.derivatives[0].avif, full: ph.derivatives.at(-1)!.avif, w: ph.width, h: ph.height, panX: 0, panY: 0 };
  fs.writeFileSync(zineFile(), JSON.stringify(doc));
  const p = await page('/book/zine');
  await p.waitForSelector('html[data-zine-loaded]', { timeout: 20_000 });
  const was = await zinePages(p);
  assert.ok(was.ids.some(Boolean), 'a zine with photos in it');
  for (const q of ['?ids=nope0000000000ff', '?ids=']) {
    await p.goto(`${ORIGIN}/book/zine${q}`, { waitUntil: 'load' });
    await p.waitForSelector('html[data-zine-loaded]', { timeout: 20_000 });
    await p.waitForTimeout(800);
    assert.equal(await p.locator('#zn-confirm').evaluate((d) => (d as HTMLDialogElement).open), false, 'nothing is asked');
    assert.deepEqual(await zinePages(p), was, `${q}: the same zine, unsaved`);
  }
  noProblems();
});
