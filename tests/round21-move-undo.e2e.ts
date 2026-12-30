/**
 * #116: a chapter move has an Undo, like Remove and Leave out. The Book has its
 * own note (round 18, "Moved to Blue: DSC0123"); Add & remove uses the shared
 * bar (lib/ui/undo-bar). Add & remove's move writes the throwaway archive's
 * overrides and is put back after; the Book's saves are answered here.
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
