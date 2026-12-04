/**
 * Albums (replica/albums/plan.md), which open on the Archive itself. An album:
 * create, the empty state, the picker, reorder, cover, rename, Public, the viewer,
 * remove and delete. The home page: the brand menu and New album, the lightbox's Album
 * menu, and the brand on a phone. And a page left open on an album deleted and
 * made again under the same name. Needs the throwaway server; see tests/r13.ts.
 * Cleans up its own albums.
 *
 *   E2E_ORIGIN=https://localhost:4420 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/albums.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { request, type APIRequestContext, type Browser, type Page } from 'playwright';
import { DATA, launch, open, inViewport, ORIGIN, type Opened } from './r13';

const NAME = 'E2E album';
const RENAMED = 'E2E renamed';
const MENU = 'E2E menu';          // two photos
const EMPTY = 'E2E empty';        // none
const MADE = 'E2E new';           // made from the brand menu
const FROM_PHOTO = 'E2E from photo'; // made from the lightbox
const STALE = 'E2E stale';        // deleted and made again under a page left open
const NAMES = new Set([NAME, RENAMED, MENU, EMPTY, MADE, FROM_PHOTO, STALE]);

let browser: Browser;
let api: APIRequestContext;
let opened: Opened | null = null;
let slug = '';
let menuSlug = '';

type View = { slug: string; name: string; photos: string[]; cover: string | null; public: boolean; count: number; created: string };

async function post(body: unknown): Promise<{ status: number; data: { ok: boolean; album?: View; albums?: View[]; error?: string } }> {
  // A Buffer, so the request context sends the JSON as it is (known-issues).
  const res = await api.post('/api/albums', { data: Buffer.from(JSON.stringify(body)), headers: { 'content-type': 'application/json' } });
  return { status: res.status(), data: await res.json() };
}
async function albums(): Promise<View[]> {
  return (await (await api.get('/api/albums')).json()).albums;
}
/** A deleted album's slug is kept two minutes for Undo (#198); here it is free again at once. */
function forgetDeleted() {
  const file = path.join(DATA, '.archive', 'albums.json');
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete data.deleted;
  fs.writeFileSync(file, JSON.stringify(data));
}
const mine = async () => (await albums()).find((a) => a.slug === slug);

async function page(urlPath = `/album/${slug}`, size: 'desk' | 'phone' = 'desk'): Promise<Page> {
  opened = await open(browser, size, urlPath);
  return opened.page;
}
const saved = (p: Page) => p.waitForResponse((r) => r.url().endsWith('/api/albums') && r.request().method() === 'POST');
const frameIds = (p: Page) => p.locator('#album-collage .mcol > .frame').evaluateAll((fs) => fs.map((f) => (f as HTMLElement).dataset.id));
async function reload(p: Page) {
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(800);
}
async function edit(p: Page) {
  await p.click('#album-edit');
  await p.waitForSelector('#album-bar:not([hidden])');
}
/** A change is shown once the server has it, as the photos glide to their places. */
async function until(what: () => Promise<boolean>, said: string) {
  for (let i = 0; i < 40; i++) {
    if (await what()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(said);
}
const order = (p: Page, want: (string | undefined)[], said = 'the order') => until(async () => (await frameIds(p)).join() === want.join(), said);
/** The photo behind the album's title. */
const backdrop = async (p: Page) => ((await p.locator('#cover-photo .photo').getAttribute('src')) ?? '').split('/').pop()!.split('-')[0];
const titleIs = (p: Page, name: string) => until(async () => (await p.locator('#cover-title').textContent()) === name, `the title ${name}`);
function noProblems() {
  assert.deepEqual(opened?.problems ?? [], []);
}

before(async () => {
  browser = await launch();
  api = await request.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true, extraHTTPHeaders: { Origin: ORIGIN } });
  // A run that stopped half way leaves its albums behind.
  for (const a of await albums()) if (NAMES.has(a.name)) await post({ op: 'delete', slug: a.slug, created: a.created });
  forgetDeleted();
});
afterEach(async () => {
  await opened?.ctx.close();
  opened = null;
});
after(async () => {
  for (const a of await albums()) if (NAMES.has(a.name)) await post({ op: 'delete', slug: a.slug, created: a.created });
  await api?.dispose();
  await browser?.close();
});

test('1. an album made through the API opens at /album/<slug>', async () => {
  const made = await post({ op: 'create', name: NAME });
  assert.equal(made.status, 200);
  slug = made.data.album!.slug;
  assert.equal(slug, 'e2e-album');
  const p = await page();
  assert.equal(await p.locator('h1#cover-title').textContent(), NAME);
  assert.equal(await p.locator('.cover-kicker').textContent(), '0 photographs');
  assert.equal(await p.title(), `${NAME} — Colour Archive`);
  for (const gone of ['.chapter-gap', '#cover-spectrum', '#spectrum']) {
    assert.equal(await p.locator(`${gone}:visible`).count(), 0, `no ${gone} in an album`);
  }
  assert.equal((await p.request.get(`${ORIGIN}/album/no-such-album`)).status(), 404, 'an unknown slug is 404');
  noProblems();
});

test('2. an empty album has Add, and no photo behind its name', async () => {
  const p = await page();
  assert.ok(await p.locator('#album-add').isVisible());
  assert.equal(await p.locator('.archive .frame:visible').count(), 0);
  for (const gone of ['#cover-photo', '#album-cover', '#album-save', '#archive-empty']) assert.ok(await p.locator(gone).isHidden(), gone);
  noProblems();
});

test('3. Add 3 photos through the picker', async () => {
  const p = await page();
  await p.click('#album-add');
  const picker = p.getByRole('dialog', { name: 'Add' });
  await picker.waitFor();
  assert.equal(await p.locator('#pk-add').isDisabled(), true, 'Add is disabled at 0');
  assert.equal((await p.locator('#pk-add').textContent())?.trim(), 'Add');
  const items = p.locator('.pk-item:not([disabled])');
  const picked: string[] = [];
  for (let i = 0; i < 3; i++) {
    await items.nth(i).click();
    picked.push((await items.nth(i).getAttribute('data-id'))!);
  }
  assert.equal(await p.locator('.pk-item[aria-checked="true"]').count(), 3);
  assert.equal((await p.locator('#pk-add').textContent())?.trim(), 'Add 3');
  // A second tap unticks.
  await items.nth(0).click();
  assert.equal((await p.locator('#pk-add').textContent())?.trim(), 'Add 2');
  await items.nth(0).click();
  const post3 = saved(p);
  await p.click('#pk-add');
  assert.equal((await post3).status(), 200);
  await order(p, picked);
  assert.equal(await p.locator('.cover-kicker').textContent(), '3 photographs');
  assert.deepEqual((await mine())?.photos, picked);

  // Back in the picker, they show ticked and can't be changed.
  await p.click('#album-add');
  await picker.waitFor();
  for (const id of picked) {
    const b = p.locator(`.pk-item[data-id="${id}"]`);
    assert.equal(await b.getAttribute('aria-checked'), 'true');
    assert.equal(await b.isDisabled(), true);
  }
  await p.keyboard.press('Escape');
  await picker.waitFor({ state: 'hidden' });
  noProblems();
});

test('4. Alt+arrows reorder, and the order holds after a reload', async () => {
  const p = await page();
  const [a, b, c] = await frameIds(p);
  await edit(p);
  await p.locator(`.frame[data-id="${a}"]`).focus();
  for (const [key, want] of [['Alt+ArrowRight', [b, a, c]], ['Alt+ArrowRight', [b, c, a]], ['Alt+ArrowLeft', [b, a, c]]] as [string, typeof a[]][]) {
    const s = saved(p);
    await p.keyboard.press(key);
    assert.equal((await s).status(), 200);
    await order(p, want, key);
    assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement)?.dataset.id), a, 'the moved photo keeps focus');
  }
  await reload(p);
  assert.deepEqual(await frameIds(p), [b, a, c]);
  assert.deepEqual((await mine())?.photos, [b, a, c]);
  noProblems();
});

test('5. Cover picks the photo behind the title; until then it is one of the album’s', async () => {
  const p = await page();
  const ids = await frameIds(p);
  const first = await backdrop(p);
  assert.ok(ids.includes(first), 'one of its photos');
  const other = ids.find((id) => id !== first)!;
  await p.click('#album-cover');
  const sheet = p.getByRole('dialog', { name: 'Cover' });
  assert.equal(await sheet.getByRole('radio').count(), 3, 'the album’s own photos');
  const s = saved(p);
  await sheet.locator(`[data-id="${other}"]`).click();
  assert.equal((await s).status(), 200);
  await sheet.waitFor({ state: 'hidden' });
  await until(async () => (await backdrop(p)) === other, 'behind the title');
  await reload(p);
  assert.equal(await backdrop(p), other);
  assert.equal((await mine())?.cover, other);
  noProblems();
});

test('6. the title renames in place; Escape puts it back', async () => {
  const p = await page();
  await edit(p);
  const field = p.getByRole('textbox', { name: 'Album name' });
  await field.fill('Not this');
  await field.press('Escape');
  assert.equal(await field.inputValue(), NAME);
  assert.equal(await p.locator('h1#cover-title').textContent(), NAME);
  await field.fill(RENAMED);
  const s = saved(p);
  await field.press('Enter');
  assert.equal((await s).status(), 200);
  await titleIs(p, RENAMED);
  await reload(p);
  assert.equal(await p.locator('h1#cover-title').textContent(), RENAMED);
  assert.equal(await p.title(), `${RENAMED} — Colour Archive`);
  assert.equal((await mine())?.slug, slug, 'the slug stays');
  noProblems();
});

test('7. Public turns on and stays on', async () => {
  const p = await page();
  const box = p.getByRole('checkbox', { name: 'Public' });
  assert.equal(await box.isChecked(), false);
  const s = saved(p);
  await box.check();
  assert.equal((await s).status(), 200);
  await reload(p);
  assert.equal(await p.getByRole('checkbox', { name: 'Public' }).isChecked(), true);
  assert.equal((await mine())?.public, true);
  noProblems();
});

test('8. the viewer steps 1 → 2 → 3 with the arrows, and Escape closes it', async () => {
  const p = await page();
  const fulls = await p.locator('#album-collage .frame').evaluateAll((fs) => fs.map((f) => (f as HTMLElement).dataset.full));
  await p.locator('#album-collage .frame').first().click();
  const viewer = p.getByRole('dialog', { name: 'Photograph' });
  await viewer.waitFor();
  await p.waitForSelector('#lightbox.show');
  const count = viewer.locator('#lb-count');
  const img = viewer.locator('.lb-stage img');
  assert.equal(await count.textContent(), '1 / 3');
  assert.equal(await img.getAttribute('src'), fulls[0]);
  await p.keyboard.press('ArrowRight');
  assert.equal(await count.textContent(), '2 / 3');
  assert.equal(await img.getAttribute('src'), fulls[1]);
  await p.keyboard.press('ArrowRight');
  assert.equal(await count.textContent(), '3 / 3');
  assert.equal(await img.getAttribute('src'), fulls[2]);
  await p.keyboard.press('ArrowRight');
  assert.equal(await count.textContent(), '3 / 3', 'the last photo is the end');
  assert.ok(await p.locator('#lb-chapter').isHidden(), 'no chapter to move it to');
  await p.keyboard.press('Escape');
  await viewer.waitFor({ state: 'hidden' });
  noProblems();
});

test('9. Remove takes a photo out of the album', async () => {
  const p = await page();
  const [a, b, c] = await frameIds(p);
  await edit(p);
  const s = saved(p);
  await p.locator(`.frame[data-id="${b}"]`).getByRole('button', { name: 'Remove' }).click();
  assert.equal((await s).status(), 200);
  await order(p, [a, c]);
  assert.equal(await p.locator('.cover-kicker').textContent(), '2 photographs');
  await reload(p);
  assert.deepEqual(await frameIds(p), [a, c]);
  assert.deepEqual((await mine())?.photos, [a, c]);
  noProblems();
});

test('10. Delete album deletes in one press and goes to the Archive', async () => {
  const p = await page();
  await edit(p);
  const home = p.waitForURL(`${ORIGIN}/`);
  const s = saved(p);
  await p.locator('#album-delete').click();
  assert.equal((await s).status(), 200);
  await home;
  assert.equal(await mine(), undefined);
  slug = '';
  noProblems();
});

// ── The home page ────────────────────────────────────────────────────────────
const brandBtn = (p: Page) => p.getByRole('button', { name: 'Colour Archive', exact: true });
const brandMenu = (p: Page) => p.getByRole('menu', { name: 'Colour Archive' });
const focusedText = (p: Page) => p.evaluate(() => (document.activeElement as HTMLElement | null)?.innerText.replace(/\s+/g, ' ').trim() ?? '');

test('11. the brand menu lists the albums with their counts; New album makes one and opens it', async () => {
  const p = await page('/');
  const ids = await p.locator('.archive .frame').evaluateAll((fs) => fs.slice(0, 2).map((f) => (f as HTMLElement).dataset.id));
  const made = await post({ op: 'create', name: MENU, photos: ids });
  assert.equal(made.status, 200);
  menuSlug = made.data.album!.slug;
  assert.equal((await post({ op: 'create', name: EMPTY })).status, 200);
  await reload(p);

  const brand = brandBtn(p);
  assert.equal(await brand.getAttribute('aria-haspopup'), 'menu');
  await brand.click();
  const menu = brandMenu(p);
  await menu.waitFor();
  assert.equal(await brand.getAttribute('aria-expanded'), 'true');
  const items = (await menu.getByRole('menuitem').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
  assert.equal(items[0], 'All photos');
  assert.equal(items.at(-1), 'New album');
  assert.ok(items.includes(`${MENU} 2`), `the album and its count: ${items.join(' | ')}`);
  assert.ok(items.includes(`${EMPTY} 0`), 'empty albums are listed too');
  assert.ok(items.indexOf(`${EMPTY} 0`) < items.indexOf(`${MENU} 2`), 'newest first');
  assert.equal(await menu.getByRole('menuitem', { name: `${MENU} 2`, exact: true }).getAttribute('href'), `/album/${menuSlug}`);

  // The keys: focus starts on All photos, arrows move, End reaches New album,
  // Escape closes the menu and hands focus back to the brand.
  assert.equal(await focusedText(p), 'All photos');
  await p.keyboard.press('ArrowDown');
  assert.notEqual(await focusedText(p), 'All photos');
  await p.keyboard.press('End');
  assert.equal(await focusedText(p), 'New album');
  await p.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.equal(await brand.getAttribute('aria-expanded'), 'false');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'brand');
  // A click elsewhere closes it too.
  await brand.click();
  await menu.waitFor();
  await p.locator('#cover-title').click();
  await menu.waitFor({ state: 'hidden' });

  // New album turns into the name field; Escape puts it back.
  await brand.click();
  await menu.getByRole('menuitem', { name: 'New album' }).click();
  const field = p.getByRole('textbox', { name: 'Album name' });
  await field.waitFor();
  assert.equal(await field.getAttribute('placeholder'), 'Album name');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'bm-field');
  await p.keyboard.press('Escape');
  await field.waitFor({ state: 'hidden' });
  assert.equal(await focusedText(p), 'New album');
  // Enter makes the album and opens it.
  await p.keyboard.press('Enter');
  await field.waitFor();
  await field.fill(MADE);
  const s = saved(p);
  const there = p.waitForURL(`${ORIGIN}/album/e2e-new`);
  await field.press('Enter');
  assert.equal((await s).status(), 200);
  await there;
  await titleIs(p, MADE);
  assert.ok((await albums()).some((a) => a.slug === 'e2e-new' && a.name === MADE));
  noProblems();
});

test('12. an album opens in place from the menu; Back or the Archive tab leaves it, with every photo still in its chapter', async () => {
  const p = await page('/');
  const chapters = () => p.locator('.archive .frame:visible').evaluateAll((fs) => fs.map((f) => {
    const { id, chapter } = (f as HTMLElement).dataset;
    return `${f.closest('.collage')?.id === 'album-collage' ? 'album' : chapter} ${id}`;
  }).sort().join());
  const before = await chapters();
  assert.ok(!before.includes('album'));
  await p.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  assert.equal(await p.locator('.cover a[href^="/album/"]').count(), 0, 'no albums on the home page');
  const album = async () => {
    await p.locator('#brand').click();
    await p.getByRole('menuitem', { name: `${MENU} 2`, exact: true }).click();
    await titleIs(p, MENU);
    await until(async () => (await p.locator('.archive .frame:visible').count()) === 2, '2 photos');
  };
  const home = async () => {
    await titleIs(p, 'Colour Archive');
    await until(async () => (await chapters()) === before, 'every photo is back where it was');
  };
  await album();
  assert.equal(new URL(p.url()).pathname, `/album/${menuSlug}`);
  await p.goBack();
  await home();
  await album();
  await p.locator('#tabbar a[href="/"]').click();
  await home();
  assert.ok(await p.evaluate(() => (window as unknown as { same: boolean }).same), 'the page never reloaded');
  await reload(p);
  await home();
  noProblems();
});

test('13. the lightbox Album menu adds and removes the open photo', async () => {
  const p = await page('/');
  await p.locator('.archive .frame').nth(5).click();
  await p.waitForSelector('#lightbox.show');
  const id = (await p.locator('#lb-img').getAttribute('data-id'))!;
  assert.ok(id);
  const tool = p.locator('#lb-album');
  assert.equal((await tool.textContent())?.trim(), 'Album');
  await tool.click();
  const menu = p.getByRole('menu', { name: 'Album' });
  await menu.waitFor();
  assert.equal(await tool.getAttribute('aria-expanded'), 'true');
  const box = menu.getByRole('menuitemcheckbox', { name: MENU });
  await box.waitFor();
  assert.equal(await box.getAttribute('aria-checked'), 'false');
  const inMenu = async () => (await albums()).find((a) => a.slug === menuSlug)!.photos.includes(id);

  let s = saved(p);
  await box.click();
  assert.equal((await s).status(), 200);
  assert.equal(await box.getAttribute('aria-checked'), 'true');
  assert.equal(await inMenu(), true, 'added');
  s = saved(p);
  await box.click();
  assert.equal((await s).status(), 200);
  assert.equal(await box.getAttribute('aria-checked'), 'false');
  assert.equal(await inMenu(), false, 'removed');

  // New album makes an album holding the open photo, ticked at the top.
  await menu.getByRole('menuitem', { name: 'New album' }).click();
  const field = p.locator('#lba-field');
  await field.waitFor();
  await field.fill(FROM_PHOTO);
  s = saved(p);
  await field.press('Enter');
  assert.equal((await s).status(), 200);
  const made = menu.getByRole('menuitemcheckbox', { name: FROM_PHOTO });
  await made.waitFor();
  assert.equal(await made.getAttribute('aria-checked'), 'true');
  assert.deepEqual((await albums()).find((a) => a.name === FROM_PHOTO)?.photos, [id]);

  // Escape closes the menu before the photo; stepping on closes it as well.
  await p.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  assert.ok(await p.locator('#lightbox').isVisible(), 'the photo stays open');
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'lb-album');
  await tool.click();
  await menu.waitFor();
  await p.keyboard.press('ArrowRight');
  await menu.waitFor({ state: 'hidden' });
  assert.notEqual(await p.locator('#lb-img').getAttribute('data-id'), id);
  noProblems();
});

test('14. on an iPhone the brand shows in the top bar, and its menu opens', async () => {
  const p = await page('/', 'phone');
  const brand = brandBtn(p);
  assert.ok(await brand.isVisible());
  assert.ok(await inViewport(p, '#brand'));
  // Two rows at most: the brand's, and the controls'.
  const rows = await p.evaluate(`new Set([...document.querySelectorAll('#topbar > *')]
    .filter((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).position !== 'absolute')
    .map((e) => { const r = e.getBoundingClientRect(); return Math.round((r.top + r.height / 2) / 6); })).size`);
  assert.equal(rows, 2);
  await brand.tap();
  const menu = brandMenu(p);
  await menu.waitFor();
  const item = menu.getByRole('menuitem', { name: `${MENU} 2`, exact: true });
  assert.ok(await item.isVisible());
  assert.ok(await item.evaluate((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }));
  noProblems();
});

test('15. a page left open on an album deleted and made again under the same name says Changed elsewhere, with Reload', async () => {
  const first = (await post({ op: 'create', name: STALE })).data.album!;
  const p = await page(`/album/${first.slug}`);
  // Elsewhere: deleted, and another made under the same name, so the same slug.
  assert.equal((await post({ op: 'delete', slug: first.slug, created: first.created })).status, 200);
  forgetDeleted();
  const second = (await post({ op: 'create', name: STALE })).data.album!;
  assert.equal(second.slug, first.slug);
  assert.notEqual(second.created, first.created);

  // The old page can't change the new album.
  const box = p.getByRole('checkbox', { name: 'Public' });
  let s = saved(p);
  await box.click();
  assert.equal((await s).status(), 409);
  const note = p.getByRole('status').filter({ hasText: 'Changed elsewhere' });
  await note.waitFor();
  assert.equal(await box.isChecked(), false, 'the switch is put back');
  assert.equal((await albums()).find((a) => a.slug === first.slug)?.public, false, 'the new album is untouched');
  // Nothing more goes out from this page.
  let posted = false;
  p.on('request', (r) => { if (r.url().endsWith('/api/albums') && r.method() === 'POST') posted = true; });
  await box.click();
  await p.waitForTimeout(400);
  assert.equal(posted, false, 'a second change is not sent');
  assert.equal(await box.isChecked(), false);

  // Reload opens the album that is there now, and that one takes changes.
  const loaded = p.waitForEvent('load');
  await note.getByRole('button', { name: 'Reload' }).click();
  await loaded;
  await p.waitForTimeout(800);
  s = saved(p);
  await p.getByRole('checkbox', { name: 'Public' }).click();
  assert.equal((await s).status(), 200);
  assert.equal((await albums()).find((a) => a.slug === first.slug)?.public, true);
  noProblems();
});
