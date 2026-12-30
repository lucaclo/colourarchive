/**
 * #116: a chapter move has an Undo, like Remove and Leave out. The Book has its
 * own note (round 18, "Moved to Blue: DSC0123"); Add & remove uses the shared
 * bar (lib/ui/undo-bar); the photo viewer puts its Undo in the chapter menu's own
 * line, beside "Reload to see it in place", since the bar would stand over the
 * photo (decision 2026-12-04). Add & remove's and the viewer's moves write the
 * throwaway archive's overrides and are put back after; the Book's saves are
 * answered here.
 *
 *   E2E_ORIGIN=http://localhost:4442 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round21-move-undo.e2e.ts
 *
 * Strings, not functions, for anything run in the page (tsx's `__name`).
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { request, type APIRequestContext, type Browser, type Page } from 'playwright';
import { launch, open, ORIGIN, type Opened } from './r13';

let browser: Browser;
let api: APIRequestContext;
let opened: Opened | null = null;
/** Photos a test filed by hand, handed back to automatic after. */
const touched = new Set<string>();

before(async () => {
  browser = await launch();
  api = await request.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true, extraHTTPHeaders: { Origin: ORIGIN } });
});
afterEach(async () => {
  const problems = opened?.problems ?? [];
  await opened?.ctx.close();
  opened = null;
  assert.deepEqual(problems, []);
});
after(async () => {
  if (touched.size) {
    await api.post('/api/chapter', { data: Buffer.from(JSON.stringify({ ids: [...touched], chapter: null })), headers: { 'content-type': 'application/json' } });
  }
  await api?.dispose();
  await browser?.close();
});

async function page(path: string): Promise<Page> {
  opened = await open(browser, 'desk', path);
  opened.page.setDefaultTimeout(10_000);
  return opened.page;
}

test('#116 Add & remove: a photo moved to another chapter comes back with Undo, on the Mac too', async () => {
  const p = await page('/upload');
  // A photo filed by colour, and a chapter that isn't its own.
  const pick = await p.evaluate(`(() => {
    const cell = [...document.querySelectorAll('#manage .cell')].find((c) => c.querySelector('.cell-chapter')?.value === 'auto');
    if (!cell) return null;
    const sel = cell.querySelector('.cell-chapter');
    const to = [...sel.options].map((o) => o.value).find((v) => v !== 'auto' && v !== cell.dataset.auto);
    return { id: cell.dataset.id, to, name: cell.querySelector('.cell-ch-name').textContent };
  })()`) as { id: string; to: string; name: string } | null;
  assert.ok(pick?.to, 'a photo filed by colour');
  touched.add(pick.id);
  const cell = p.locator(`#manage .cell[data-id="${pick.id}"]`);
  const select = cell.locator('.cell-chapter');
  await cell.scrollIntoViewIfNeeded();
  await cell.hover();
  await select.selectOption(pick.to);
  const bar = p.locator('.undo-bar:not([hidden])');
  await bar.waitFor();
  assert.match((await bar.textContent()) ?? '', /^Moved to \S/);
  await p.waitForFunction(`document.querySelector('#manage .cell[data-id="${pick.id}"]').dataset.base === ${JSON.stringify(pick.to)}`);

  await bar.getByRole('button', { name: 'Undo' }).click();
  await p.waitForFunction(`document.querySelector('#manage .cell[data-id="${pick.id}"] .cell-chapter').value === 'auto'`);
  assert.equal(await cell.locator('.cell-ch-name').textContent(), pick.name, 'its caption names the chapter it was in');
  // It leaves in 150 ms (round 20's undo-life), then hides.
  await bar.waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});
  assert.equal(await bar.count(), 0, 'the bar goes');

  // The Mac has it back where it was.
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(800);
  assert.equal(await p.locator(`#manage .cell[data-id="${pick.id}"] .cell-chapter`).inputValue(), 'auto');
  touched.delete(pick.id);
});

test('#116 the Book: a photo moved to another chapter comes back to its place with Undo', async () => {
  const p = await page('/book');
  // Nothing of the Book is saved by this test.
  await opened!.ctx.route(`${ORIGIN}/api/book**`, (r) => (r.request().method() === 'GET' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' })));
  const from = await p.evaluate(`(() => {
    const list = document.querySelector('[data-chapter-list]');
    const cell = list.querySelectorAll('.book-cell')[1] || list.querySelector('.book-cell');
    return { id: cell.dataset.id, list: list.dataset.chapterList, at: [...list.children].indexOf(cell) };
  })()`) as { id: string; list: string; at: number };
  const cell = p.locator(`.book-cell[data-id="${from.id}"]`);
  const select = cell.locator('.book-move');
  await cell.scrollIntoViewIfNeeded();
  await cell.hover();
  await select.focus(); // fills its menu (it ships with only its own chapter)
  const where = `document.querySelector('.book-cell[data-id="${from.id}"]')`;
  const to = await p.evaluate(`[...${where}.querySelector('.book-move').options].map((o) => o.value).find((v) => v && v !== ${JSON.stringify(from.list)})`) as string;
  assert.ok(to, 'another chapter to move to');
  await select.selectOption(to);
  const note = p.locator('#book-undo');
  await note.waitFor();
  assert.match((await p.locator('#book-undo-text').textContent()) ?? '', /^Moved to \S.*: /);
  assert.equal(await p.evaluate(`${where}.parentElement.dataset.chapterList`), to, 'in the other chapter');

  await p.locator('#book-undo-btn').click();
  const back = await p.evaluate(`(() => { const c = ${where}; return { list: c.parentElement.dataset.chapterList, at: [...c.parentElement.children].indexOf(c) }; })()`);
  assert.deepEqual(back, { list: from.list, at: from.at }, 'back in its chapter, in its place');
  assert.equal(await select.inputValue(), from.list);
  assert.equal(await note.isHidden(), true);
});

test('#116 the photo viewer: Undo sits in the chapter menu’s own line, beside Reload, and puts the photo back', async () => {
  const p = await page('/');
  // A photo filed by colour, near the top, and a chapter that isn't its own.
  const pick = await p.evaluate(`(() => {
    const f = [...document.querySelectorAll('.frame')].find((x) => x.dataset.base && x.dataset.base === x.dataset.auto);
    return f ? { id: f.dataset.id, base: f.dataset.base, chapter: f.dataset.chapter } : null;
  })()`) as { id: string; base: string; chapter: string } | null;
  assert.ok(pick, 'a photo filed by colour');
  touched.add(pick.id);
  const frame = p.locator(`.frame[data-id="${pick.id}"]`);
  await frame.scrollIntoViewIfNeeded();
  await frame.click();
  await p.locator('#lightbox').waitFor({ state: 'visible' });
  await p.locator('#lb-chapter').click();
  await p.locator('#lb-chapters').waitFor({ state: 'visible' });
  const opt = p.locator(`#lb-chapters .lbc-opt[data-chapter]:not([data-chapter="auto"]):not([data-chapter="${pick.base}"])`).first();
  await opt.click();
  const status = p.locator('#lbc-status');
  await p.waitForFunction(`document.querySelector('.frame[data-id="${pick.id}"]').dataset.base !== ${JSON.stringify(pick.base)}`);
  const undo = status.getByRole('button', { name: 'Undo' });
  await undo.waitFor();
  assert.match((await status.textContent()) ?? '', /^Now in \S.*\. Reload to see it in place · Undo$/);
  assert.equal(await status.locator('[data-reload]').count(), 1, 'beside Reload');
  // Nothing over the photo (decision 2026-12-04): not the floating bar, and the line is the menu's.
  assert.equal(await p.locator('.undo-bar').count(), 0, 'no floating bar');
  assert.equal(await undo.evaluate((b) => Boolean(b.closest('#lb-chapters'))), true, 'in the chapter menu');
  const moved = await p.evaluate(`document.querySelector('.frame[data-id="${pick.id}"]').dataset.chapter`) as string;
  assert.notEqual(moved, pick.chapter, 'moved');

  await undo.click();
  await p.waitForFunction(`document.querySelector('.frame[data-id="${pick.id}"]').dataset.base === ${JSON.stringify(pick.base)}`);
  await p.waitForFunction(`!document.querySelector('#lbc-status [data-undo]')`);
  // Back in the chapter the page drew it in, so there's nothing to reload.
  assert.equal(((await status.textContent()) ?? '').trim(), `Now in ${pick.chapter}.`);
  assert.equal(await p.locator('#lb-chapters .lbc-opt[aria-checked="true"]').getAttribute('data-chapter'), 'auto', 'filed by colour again');
  assert.equal(await p.evaluate(`document.activeElement && document.activeElement.dataset.chapter`), 'auto', 'focus on where it is now');
  assert.ok(((await p.locator('#lb-caption').textContent()) ?? '').startsWith(pick.chapter), 'its caption names its chapter');

  // The Mac has it back where it was.
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(800);
  assert.deepEqual(await p.evaluate(`(() => { const f = document.querySelector('.frame[data-id="${pick.id}"]'); return { base: f.dataset.base, auto: f.dataset.auto, chapter: f.dataset.chapter }; })()`), { base: pick.base, auto: pick.base, chapter: pick.chapter });
  touched.delete(pick.id);
});
