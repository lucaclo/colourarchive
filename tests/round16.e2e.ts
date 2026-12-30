/**
 * Round 16 (#190–#202): search by date, camera and film; Select; Save; "Not in an
 * album"; albums from a search or a colour, from Add & remove and from ⌘K; their
 * names, order, Undo and slideshow; the home page's cover. Needs
 * the throwaway server; see tests/r13.ts. Cleans up after itself.
 *
 *   E2E_ORIGIN=http://localhost:4440 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round16.e2e.ts
 */
import { test, before, after, afterEach, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import sharp from 'sharp';
import { request, type APIRequestContext, type Browser, type Page } from 'playwright';
import { launch, open, ORIGIN, type Opened } from './r13';
import { sortAlbum } from '../src/lib/album-sets';

type View = { slug: string; name: string; photos: string[]; cover: string | null; public: boolean; created: string };
type Photo = { id: string; medium: string; captured?: string; camera?: string; chapter: string; rank: string };

let browser: Browser;
let api: APIRequestContext;
let opened: Opened | null = null;
let photos: Photo[] = [];

const albums = async (): Promise<View[]> => (await (await api.get('/api/albums')).json()).albums;
async function post(body: unknown): Promise<View> {
  const res = await api.post('/api/albums', { data: Buffer.from(JSON.stringify(body)), headers: { 'content-type': 'application/json' } });
  return (await res.json()).album;
}
const clear = async () => { for (const a of await albums()) await post({ op: 'delete', slug: a.slug, created: a.created }); };
const ids = (from: number, to: number) => photos.slice(from, to).map((p) => p.id);

async function page(path: string, size: 'desk' | 'phone' = 'desk'): Promise<Page> {
  await opened?.ctx.close();
  opened = await open(browser, size, path);
  opened.page.setDefaultTimeout(8000);
  return opened.page;
}
const shown = (p: Page) => p.locator('.archive .frame:visible').count();
const inAlbum = (p: Page) => p.locator('#album-collage .mcol > .frame').evaluateAll((fs) => fs.map((f) => (f as HTMLElement).dataset.id!));
const shows = (p: Page, want: string[]) => until(async () => (await inAlbum(p)).join() === want.join(), 'the album’s photos, in order');
/** The top bar slides away on the way down the page; its buttons still work. */
const press = (p: Page, id: string) => p.locator(id).evaluate((b) => (b as HTMLElement).click());
async function until(what: () => Promise<boolean>, said: string) {
  for (let i = 0; i < 40; i++) {
    if (await what()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  assert.fail(said);
}

before(async () => {
  browser = await launch();
  api = await request.newContext({ baseURL: ORIGIN, ignoreHTTPSErrors: true, extraHTTPHeaders: { Origin: ORIGIN } });
  const p = await page('/');
  photos = await p.locator('.archive .frame').evaluateAll((fs) => fs.map((f) => ({ ...(f as HTMLElement).dataset })) as unknown as Photo[]);
  assert.ok(photos.length > 40);
});
beforeEach(clear);
afterEach(async () => {
  assert.deepEqual(opened?.problems ?? [], []);
});
after(async () => {
  await clear();
  await opened?.ctx.close();
  await api?.dispose();
  await browser?.close();
});

// ── #190 ────────────────────────────────────────────────────────────────────

test('#190 film, a year and a camera narrow the archive exactly, and survive a reload', async () => {
  const digital = photos.filter((p) => p.medium === 'digital');
  const want = {
    film: photos.filter((p) => p.medium === 'film').length,
    2025: digital.filter((p) => p.captured?.startsWith('2025')).length,
    Sony: digital.filter((p) => /sony/i.test(p.camera ?? '')).length,
    'Sony 2025': digital.filter((p) => /sony/i.test(p.camera ?? '') && p.captured?.startsWith('2025')).length,
    'Ricoh 1999': 0,
  };
  const p = await page('/');
  await p.click('#genre-btn');
  for (const [q, n] of Object.entries(want)) {
    await p.fill('#search-input', q);
    await until(async () => (await shown(p)) === n, `${q}: ${await shown(p)} shown, not ${n}`);
    assert.equal(await p.locator('#search-box.busy').count(), 0, 'nothing waits on the Mac');
  }
  await p.fill('#search-input', 'film');
  await p.waitForFunction(() => new URL(location.href).searchParams.get('q') === 'film');
  await p.reload({ waitUntil: 'load' });
  await until(async () => (await shown(p)) === want.film, 'the same after a reload');
});

test('#190 words left over go to the picture search, within the facts', async () => {
  const p = await page('/');
  await p.route('**/api/search?**', (r) => {
    assert.equal(new URL(r.request().url()).searchParams.get('q'), 'boat');
    return r.fulfill({ json: { ok: true, ready: true, matches: photos.slice(0, 30).map(({ id }) => ({ id })) } });
  });
  await p.click('#genre-btn');
  await p.fill('#search-input', 'boat on film');
  const n = photos.slice(0, 30).filter((x) => x.medium === 'film').length;
  await until(async () => (await shown(p)) === n, 'the matches that are film');
  // The picture search broke: the facts still answer, and the tray says so.
  await p.unroute('**/api/search?**');
  await p.route('**/api/search?**', (r) => r.fulfill({ json: { ok: false } }));
  await p.fill('#search-input', 'boat film');
  await p.getByText('Couldn’t search for “boat” just now.').waitFor();
  await until(async () => (await shown(p)) === photos.filter((x) => x.medium === 'film').length, 'all the film');
});

// ── #191, #196 ──────────────────────────────────────────────────────────────

test('#191 Select: three photos into an album; Shift picks a run; Escape leaves', async () => {
  const coast = await post({ op: 'create', name: 'Coast', photos: ids(40, 41) });
  const p = await page('/');
  assert.ok(await p.locator('#select-btn').isHidden(), 'from ⌘K alone');
  await p.keyboard.press('Meta+k');
  await p.keyboard.type('select');
  await p.keyboard.press('Enter');
  const f = p.locator('.archive .frame');
  const run = photos.slice(0, 3).map((x) => x.id);
  await f.nth(0).click();
  assert.equal(await p.locator('#lightbox').isVisible(), false, 'a click picks it');
  await p.locator(`.frame[data-id="${run[2]}"]`).click({ modifiers: ['Shift'] });
  assert.equal(await p.textContent('#select-count'), '3 selected');
  await p.click('#select-add');
  await p.locator(`#sel-menu [data-slug="${coast.slug}"]`).click();
  await until(async () => (await albums())[0].photos.length === 4, 'saved');
  assert.deepEqual((await albums())[0].photos, [...ids(40, 41), ...run]);
  await p.keyboard.press('Escape');
  await p.locator('#select-bar').waitFor({ state: 'hidden' });
  assert.equal(await p.evaluate(() => (document.activeElement as HTMLElement)?.dataset.id), run[0], 'focus is where the run began');
  // The brand menu's count follows without a reload.
  await until(async () => /4/.test((await p.locator('.bm-album').first().textContent()) ?? ''), 'the menu’s count');
  await f.nth(0).click();
  await p.locator('#lightbox').waitFor({ state: 'visible' });
});

test('#196 a new album’s name is made from its photos: Return keeps it, typing replaces it', async () => {
  const p = await page('/');
  const red = photos.filter((x) => x.chapter === photos[0].chapter).slice(0, 2);
  for (const typed of ['', 'Mine']) {
    await p.locator(`.frame[data-id="${red[0].id}"]`).click();
    await press(p, '#lb-album');
    await p.click('#lba-new');
    const offered = await p.inputValue('#lba-field');
    assert.ok(offered, 'a name is offered');
    if (typed) await p.keyboard.type(typed);
    await p.keyboard.press('Enter');
    await until(async () => (await albums()).some((a) => a.name === (typed || offered)), typed || offered);
    for (let i = 0; i < 4 && await p.locator('#lightbox').isVisible(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
  }
});

// ── #192 ────────────────────────────────────────────────────────────────────

test('#192 Save: one photo as a JPEG, three and an album as a numbered zip, no place in any', async () => {
  const names = (zip: string) => JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys,json;z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None;print(json.dumps(z.namelist()))', zip], { encoding: 'utf8' })) as string[];
  const save = async (p: Page, id: string) => {
    const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), press(p, id)]);
    return { name: d.suggestedFilename(), file: await d.path() };
  };
  const p = await page('/');
  await p.locator('.archive .frame').nth(0).click();
  await p.waitForTimeout(500);
  const one = await save(p, '#lb-save');
  assert.match(one.name, /\.jpg$/);
  const meta = await sharp(fs.readFileSync(one.file)).metadata();
  assert.equal(meta.format, 'jpeg');
  assert.ok(meta.width! > 2000, `full size: ${meta.width}`);
  await p.keyboard.press('Escape');
  await p.waitForTimeout(500);
  await press(p, '#select-btn');
  for (const i of [0, 1, 2]) await p.locator('.archive .frame').nth(i).click();
  const three = await save(p, '#select-save');
  assert.equal(three.name, 'Photos.zip');
  assert.deepEqual(names(three.file).map((n) => n.slice(0, 3)), ['01 ', '02 ', '03 ']);
  await p.locator('#select-bar').waitFor({ state: 'hidden' });

  const album = await post({ op: 'create', name: 'Coast', photos: ids(3, 5) });
  const q = await page(`/album/${album.slug}`);
  const all = await save(q, '#album-save');
  assert.equal(all.name, 'Coast.zip');
  assert.equal(names(all.file).length, 2);
});

test('#192 on an iPhone Save opens the share sheet, or waits as Share when the tap is too old', async () => {
  const p = await page('/', 'phone');
  await p.evaluate(() => {
    const w = window as unknown as { shared: number[]; late: boolean };
    w.shared = [];
    w.late = true;
    navigator.canShare = () => true;
    navigator.share = async (d) => {
      if (w.late) { w.late = false; throw new DOMException('late', 'NotAllowedError'); }
      w.shared.push(d!.files!.length);
    };
  });
  await press(p, '#select-btn');
  for (const i of [0, 1, 2]) await p.locator('.archive .frame').nth(i).tap();
  await p.tap('#select-save');
  await until(async () => (await p.textContent('#select-save')) === 'Share', 'the button says Share');
  await p.tap('#select-save');
  await until(async () => (await p.evaluate(() => (window as unknown as { shared: number[] }).shared.join())) === '3', 'three photos shared');
});

test('#192 a failure says Couldn’t save', async () => {
  const p = await page('/');
  await p.route('**/api/save', (r) => r.abort());
  await p.locator('.archive .frame').nth(0).click();
  await p.waitForTimeout(500);
  await press(p, '#lb-save');
  await p.getByText('Couldn’t save', { exact: true }).waitFor();
});

// ── #193, #194 ──────────────────────────────────────────────────────────────

test('#193 Not in an album: its count, its photos, and one fewer once it’s in one', async () => {
  const coast = await post({ op: 'create', name: 'Coast', photos: ids(0, 5) });
  const p = await page('/');
  await p.click('#brand');
  const row = p.locator('#bm-loose');
  assert.equal(await row.locator('.bm-count').textContent(), String(photos.length - 5));
  await row.click();
  await until(async () => (await shown(p)) === photos.length - 5, 'only those');
  await p.reload({ waitUntil: 'load' });
  await until(async () => (await shown(p)) === photos.length - 5, 'after a reload too');
  await post({ op: 'add', slug: coast.slug, created: coast.created, ids: ids(5, 6) });
  await p.reload({ waitUntil: 'load' });
  await until(async () => (await shown(p)) === photos.length - 6, 'one fewer');
});

test('#194 New album from a colour and from words, with the same photos in the same order', async () => {
  let p = await page('/');
  await p.locator('.cf-sug').nth(1).evaluate((b) => (b as HTMLElement).click());
  await p.locator('#cf-tray-album').waitFor();
  const want = (await p.getAttribute('#cf-tray-album', 'data-ids'))!.split(' ');
  await p.click('#cf-tray-album');
  const name = await p.inputValue('#cf-tray-name');
  assert.ok(photos.some((x) => x.chapter === name), `the colour’s chapter: ${name}`);
  await p.keyboard.press('Enter');
  // Making it leaves the Archive where it was (Luca, 8 Dec): no jump into the album.
  await until(async () => (await p.textContent('#cf-tray-album')) === 'Saved', 'says Saved');
  assert.equal(new URL(p.url()).pathname, '/', 'still the Archive');
  assert.equal(await p.evaluate(() => document.documentElement.classList.contains('in-album')), false);
  const made = p.locator('#brand-menu .bm-album', { hasText: name });
  await made.waitFor({ state: 'attached' });
  p = await page(`/album/${await made.getAttribute('data-slug')}`);
  await shows(p, want);

  p = await page('/?q=film');
  await p.locator('#cf-tray-album').waitFor();
  await p.click('#cf-tray-album');
  assert.equal(await p.inputValue('#cf-tray-name'), 'film');
  await p.keyboard.press('Enter');
  await until(async () => (await p.textContent('#cf-tray-album')) === 'Saved', 'says Saved');
  assert.equal(new URL(p.url()).pathname, '/');
  p = await page('/album/film');
  await until(async () => (await inAlbum(p)).length === photos.filter((x) => x.medium === 'film').length, 'the film photos');

  p = await page('/?q=Ricoh+1999');
  await p.getByText('Nothing matches “Ricoh 1999”.').first().waitFor();
  assert.equal(await p.locator('#cf-tray-album').isVisible(), false, 'nothing to make one of');
});

// ── #195 ────────────────────────────────────────────────────────────────────

test('#195 Add & remove: selected photos into an album, and into a new one', async () => {
  const coast = await post({ op: 'create', name: 'Coast', photos: ids(0, 1) });
  const p = await page('/upload');
  const cell = p.locator('#grid .cell > img');
  for (const i of [0, 1, 2]) await cell.nth(i).click({ position: { x: 20, y: 60 } });
  await p.selectOption('#bulk-album', coast.slug);
  await until(async () => (await albums())[0].photos.length === 3, 'the one already there left alone');
  await until(async () => (await p.inputValue('#bulk-album')) === '', 'back to Album…');
  await p.selectOption('#bulk-album', '+');
  await p.getByRole('textbox', { name: 'Album name' }).fill('Inn');
  await p.keyboard.press('Enter');
  await until(async () => (await albums()).some((a) => a.name === 'Inn' && a.photos.length === 3), 'a new album');
  assert.ok((await p.locator('#bulk-album').textContent())!.includes('Inn'), 'and it’s in the list');
});

test('#195 a new arrival goes into a new album from its own row', async () => {
  const p = await page('/upload');
  const color = `#${Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, '0')}`;
  const buffer = await sharp({ create: { width: 900, height: 600, channels: 3, background: color } }).jpeg().toBuffer();
  await p.setInputFiles('#file', { name: `e2e-${Date.now()}.jpg`, mimeType: 'image/jpeg', buffer });
  const row = p.locator('.results [data-album-select]');
  await row.waitFor({ timeout: 60_000 });
  const id = (await row.getAttribute('data-album-for'))!;
  try {
    await row.selectOption('+');
    await p.getByRole('textbox', { name: 'Album name' }).fill('Arrivals');
    await p.keyboard.press('Enter');
    await until(async () => (await albums()).some((a) => a.name === 'Arrivals' && a.photos.join() === id), 'in the new album');
  } finally {
    await api.post('/api/remove', { data: Buffer.from(JSON.stringify({ id })), headers: { 'content-type': 'application/json' } });
  }
});

// ── An open album: #197–#199 ───────────────────────────────────────────────

test('#197 Sort by colour; Undo brings the order by hand back; dragging still works', async () => {
  // Five dated digital photos (film has no date to sort by), held in an order
  // neither sort keeps: a sort that changes nothing saves nothing and offers no
  // Undo. Fixed places in the archive were film past the first on some copies.
  const pool = photos.flatMap((x, i) => (x.medium !== 'film' && x.captured ? [i] : []));
  const five = [0, 0.25, 0.5, 0.75, 1].map((f) => pool[Math.round(f * (pool.length - 1))]);
  const sortable = (i: number) => ({ id: photos[i].id, rank: Number(photos[i].rank), medium: photos[i].medium, captured: photos[i].captured });
  const keeps = (o: number[], by: 'colour' | 'date') => sortAlbum(o.map(sortable), by).map((x) => x.id).join() === o.map((i) => photos[i].id).join();
  const order = [[4, 0, 2, 1, 3], [3, 0, 4, 1, 2], [1, 4, 0, 3, 2]].map((o) => o.map((k) => five[k])).find((o) => !keeps(o, 'colour') && !keeps(o, 'date'));
  assert.ok(order && new Set(order).size === 5, 'five dated photos out of colour and date order');
  const hand = order.map((i) => photos[i].id);
  const a = await post({ op: 'create', name: 'Coast', photos: hand });
  const p = await page(`/album/${a.slug}`);
  assert.equal(await p.locator('#album-sort').isVisible(), false);
  await p.click('#album-edit');
  await press(p, '#album-sort');
  await p.getByRole('menuitem', { name: 'Colour' }).click();
  // The archive's own order is the colour order.
  const sorted = [...order].sort((x, y) => x - y).map((i) => photos[i].id);
  await shows(p, sorted);
  await until(async () => (await albums())[0].photos.join() === sorted.join(), 'saved');
  await p.reload({ waitUntil: 'load' });
  await shows(p, sorted);

  await post({ op: 'order', slug: a.slug, created: a.created, ids: hand });
  await p.reload({ waitUntil: 'load' });
  await p.waitForTimeout(600);
  await p.click('#album-edit');
  await press(p, '#album-sort');
  await p.getByRole('menuitem', { name: 'Date' }).click();
  await p.getByText('Sorted', { exact: true }).waitFor();
  await p.getByRole('button', { name: 'Undo' }).click();
  await shows(p, hand);
  await until(async () => (await albums())[0].photos.join() === hand.join(), 'saved');

  await p.locator('#album-collage .frame').first().focus();
  await p.keyboard.press('Alt+ArrowRight');
  await shows(p, [hand[1], hand[0], ...hand.slice(2)]);
  await until(async () => (await albums())[0].photos[0] === hand[1], 'saved');

  await p.locator('#album-collage').evaluate((el) => el.scrollIntoView());
  await p.waitForTimeout(400);
  const [from, to] = await Promise.all(['first', 'last'].map((c) => p.locator(`#album-collage .mcol:${c}-child > .frame`).first().boundingBox()));
  // Their middles: the collage sits at the top of the window, under the desk's
  // top bar, which takes a press 60 px down from a photo's top.
  await p.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await p.mouse.down();
  await p.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 12 });
  await p.mouse.up();
  await until(async () => (await albums())[0].photos.indexOf(hand[1]) > 0, 'dragged by the mouse');
});

test('#198 a deleted album comes back as it was, beside one made since under its name', async () => {
  const a = await post({ op: 'create', name: 'Coast', photos: ids(0, 4) });
  await post({ op: 'cover', slug: a.slug, created: a.created, id: photos[2].id });
  await post({ op: 'public', slug: a.slug, created: a.created, value: true });
  const [was] = await albums();
  const del = async (p: Page) => {
    await p.click('#album-edit');
    await p.click('#album-delete');
    await p.waitForURL(`${ORIGIN}/`);
    await p.getByText('Album deleted').waitFor();
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Undo');
    assert.deepEqual(await albums(), []);
  };
  let p = await page(`/album/${a.slug}`);
  await del(p);
  await p.keyboard.press('Enter');
  await until(async () => (await albums()).length === 1, 'back');
  assert.deepEqual((await albums())[0], was);
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'brand');

  // Another made under the same name meanwhile keeps to itself.
  p = await page(`/album/${a.slug}`);
  await del(p);
  const other = await post({ op: 'create', name: 'Coast' });
  assert.notEqual(other.slug, a.slug);
  await p.getByRole('button', { name: 'Undo' }).click();
  await until(async () => (await albums()).length === 2, 'both');
  const now = await albums();
  assert.deepEqual(now.find((x) => x.slug === a.slug), was);
  assert.equal(now.find((x) => x.slug === other.slug)?.photos.length, 0);

  // Left alone, it goes for good and the focus moves to the Archive's title.
  p = await page(`/album/${a.slug}`);
  await p.click('#album-edit');
  await p.click('#album-delete');
  await p.waitForURL(`${ORIGIN}/`);
  await p.getByText('Album deleted').waitFor();
  await p.waitForTimeout(6300);
  assert.equal(await p.locator('.undo-bar').isVisible(), false);
  assert.equal(await p.evaluate(() => document.activeElement?.id), 'brand');
  assert.deepEqual((await albums()).map((x) => x.slug), [other.slug]);
});

test('#199 an album’s slideshow: pause, a move by hand, Escape, and the last photo', async () => {
  const a = await post({ op: 'create', name: 'Coast', photos: ids(0, 3) });
  const p = await page(`/album/${a.slug}`);
  const at = () => p.textContent('#lb-count');
  const playing = () => p.locator('#lightbox.playing').count();
  await p.locator('#album-collage .frame').first().click();
  await p.getByRole('button', { name: 'Play slideshow' }).click();
  assert.equal(await playing(), 1);
  await p.getByRole('button', { name: 'Pause slideshow' }).click();
  assert.equal(await playing(), 0);
  await p.keyboard.press('p');
  assert.equal(await playing(), 1);
  await p.keyboard.press('ArrowRight');
  assert.deepEqual([await at(), await playing()], ['2 / 3', 0], 'a move by hand stops it');
  await p.keyboard.press('ArrowLeft');
  await p.keyboard.press('p');
  await p.keyboard.press('Escape');
  assert.deepEqual([await playing(), await p.locator('#lightbox').isVisible()], [0, true], 'Escape stops it first');
  await p.keyboard.press('p');
  await p.waitForTimeout(4400);
  assert.deepEqual([await at(), await playing()], ['2 / 3', 1]);
  await p.waitForTimeout(4000);
  assert.deepEqual([await at(), await playing()], ['3 / 3', 0], 'it stops at the last');
  await p.keyboard.press('Escape');
  await p.locator('#lightbox').waitFor({ state: 'hidden' });
});

// ── #201, #202 ──────────────────────────────────────────────────────────────

test('#201 ⌘K opens an album from another page by part of its name, and New album', async () => {
  await post({ op: 'create', name: 'Málaga', photos: ids(0, 2) });
  const p = await page('/upload');
  await p.keyboard.press('Meta+k');
  await p.keyboard.type('mala');
  await p.keyboard.press('Enter');
  await p.waitForURL('**/album/malaga');
  for (const from of ['/', '/scout']) {
    const q = await page(from);
    await q.keyboard.press('Meta+k');
    await q.keyboard.type('new album');
    await q.keyboard.press('Enter');
    await q.locator('#bm-field').waitFor();
    await until(async () => (await q.evaluate(() => document.activeElement?.id)) === 'bm-field', `from ${from}`);
  }
});

test('#202 the home page’s cover is black until a photo is picked; a tap opens it; None takes it away', async () => {
  const none = () => api.post('/api/cover', { data: { id: null } });
  await none();
  const p = await page('/');
  const cover = p.locator('#cover-photo');
  const pick = async (n: number) => {
    await p.click('#brand');
    await p.getByRole('menuitem', { name: 'Cover', exact: true }).click();
    await p.getByRole('dialog', { name: 'Cover' }).getByRole('radio').nth(n).click();
  };
  assert.ok(await cover.isHidden());
  try {
    await pick(5); // None is the first
    await cover.waitFor({ state: 'visible' });
    await p.reload({ waitUntil: 'load' });
    await cover.waitFor({ state: 'visible' });
    await cover.click({ position: { x: 200, y: 500 } });
    await p.locator('#lightbox').waitFor({ state: 'visible' });
    assert.equal(await p.getAttribute('#lb-img', 'data-id'), photos[4].id);
    await p.keyboard.press('Escape');
    await p.locator('#lightbox').waitFor({ state: 'hidden' });
    await pick(0);
    await cover.waitFor({ state: 'hidden' });
    await p.reload({ waitUntil: 'load' });
    await p.waitForTimeout(500);
    assert.ok(await cover.isHidden(), 'black again after a reload');
  } finally {
    await none();
  }
});
