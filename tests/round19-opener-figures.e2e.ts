/**
 * #220: each colour chapter's opener shows its strongest figure, cut out, in front of
 * the chapter's name. The Mac finds them in the background the first time the
 * Archive is drawn (lib/opener-figures.ts); "Opener figure" in the viewer's Chapter
 * menu picks another. A chapter with no clear subject keeps the plain opener. Needs
 * the throwaway server and the Command Line Tools; see tests/r13.ts.
 *
 *   E2E_ORIGIN=http://localhost:4449 E2E_DATA=<throwaway data dir> [E2E_SHOTS=<dir>] \
 *     node --import tsx --test tests/round19-opener-figures.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { request as pwRequest, type APIRequestContext, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open, type Opened } from './r13';

const SHOTS = process.env.E2E_SHOTS ?? 'design-shots/round-19';
const KEPT = () => path.join(DATA, '.archive/opener-figures.json');
const MANIFEST = () => path.join(DATA, '.archive/src/data/manifest.json');
const PHONE = { context: { viewport: { width: 390, height: 844 } } };

type Kept = { picks: Record<string, string>; found: Record<string, string | null> };
type MPhoto = { id: string; motion?: unknown; coverMask?: unknown; figure?: unknown };
const readKept = (): Kept => JSON.parse(fs.readFileSync(KEPT(), 'utf8'));
const chapters = (): { key: string; photos: MPhoto[] }[] => JSON.parse(fs.readFileSync(MANIFEST(), 'utf8')).chapters;

let browser: Browser;
let api: APIRequestContext;
let keptBefore: string | null = null;
const opened: Opened[] = [];
const track = (o: Opened) => {
  opened.push(o);
  return o;
};
const post = (url: string, body: unknown) =>
  api.post(url, { headers: { origin: ORIGIN, 'content-type': 'application/json' }, data: Buffer.from(JSON.stringify(body)) });

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  api = await pwRequest.newContext({ ignoreHTTPSErrors: true, baseURL: ORIGIN });
  keptBefore = fs.existsSync(KEPT()) ? fs.readFileSync(KEPT(), 'utf8') : null;
  // Drawing the Archive starts the walk; wait until every chapter has an answer.
  assert.equal((await api.get('/')).status(), 200);
  const deadline = Date.now() + 5 * 60_000;
  for (;;) {
    const keys = chapters().map((c) => c.key);
    const found = fs.existsSync(KEPT()) ? readKept().found : {};
    if (keys.every((k) => k in found)) break;
    assert.ok(Date.now() < deadline, `the walk answered for ${Object.keys(found).length} of ${keys.length} chapters`);
    await new Promise((r) => setTimeout(r, 1000));
  }
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
afterEach(async () => {
  while (opened.length) await opened.pop()!.ctx.close().catch(() => {});
});
after(async () => {
  // Any pick a failed test left behind goes; the found figures stay (they're the walk's).
  for (const id of Object.values(fs.existsSync(KEPT()) ? readKept().picks : {})) await post('/api/opener-figure', { id, on: false }).catch(() => {});
  if (keptBefore !== null) {
    const before: Kept = JSON.parse(keptBefore);
    assert.deepEqual(readKept().picks, before.picks, 'picks as they were');
  }
  await api?.dispose();
  await browser?.close();
});

const withFigure = () => Object.entries(readKept().found).filter((e): e is [string, string] => typeof e[1] === 'string');
const plain = () => Object.entries(readKept().found).filter(([, id]) => id === null).map(([k]) => k);

/** What an opener shows, read from the page. */
const opener = (page: Page, key: string) =>
  page.locator(`.archive .chapter-gap[data-key="${key}"]`).evaluate(async (gap: HTMLElement) => {
    const img = gap.querySelector<HTMLImageElement>(':scope > .chapter-figure');
    if (img) {
      img.loading = 'eager';
      await img.decode().catch(() => {});
    }
    const title = gap.querySelector<HTMLElement>('.chapter-title')!;
    const r = img?.getBoundingClientRect();
    const t = title.getBoundingClientRect();
    return {
      figure: gap.dataset.figure ?? null,
      picked: gap.dataset.figurePicked !== undefined,
      hasClass: gap.classList.contains('has-figure'),
      src: img ? new URL(img.currentSrc || img.src).pathname : null,
      loaded: Boolean(img?.naturalWidth),
      alt: img?.getAttribute('alt') ?? null,
      hidden: img?.getAttribute('aria-hidden') ?? null,
      z: { figure: img ? getComputedStyle(img).zIndex : null, title: getComputedStyle(title).zIndex, index: getComputedStyle(gap.querySelector('.chapter-index')!).zIndex },
      overlapsName: Boolean(r && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top),
      onFoot: r ? Math.abs(r.bottom - gap.getBoundingClientRect().bottom) < 2 : null,
      covered: img?.dataset.covered ?? null,
      letter: img?.dataset.letter ?? null,
      beside: Boolean(img?.hasAttribute('data-beside')),
      heading: title.tagName,
      animation: img ? getComputedStyle(img).animationName : null,
    };
  });

/**
 * No letter's ink more than this share behind the figure, counted from the figure's
 * pixels as drawn and the letter drawn in the title's own font. The placer keeps
 * each under 0.2 on a 48 × 48 grid (LETTER_COVER); 0.25 allows for that grid.
 */
const LETTER_MAX = 0.25;

/** Each letter of a chapter's name and the share of its ink behind the figure. */
const letterCover = (page: Page, key: string): Promise<{ letters: string; each: number[]; worst: number } | null> =>
  page.evaluate(`(async () => {
    const gap = document.querySelector('.archive .chapter-gap[data-key="${key}"]');
    const img = gap && gap.querySelector(':scope > .chapter-figure');
    if (!img || img.hidden) return null;
    await img.decode().catch(() => {});
    const f = img.getBoundingClientRect();
    const W = Math.round(f.width), H = Math.round(f.height);
    const fc = document.createElement('canvas');
    fc.width = W; fc.height = H;
    const fx = fc.getContext('2d');
    fx.drawImage(img, 0, 0, W, H);
    const fa = fx.getImageData(0, 0, W, H).data;
    const title = gap.querySelector('.chapter-title');
    const cs = getComputedStyle(title);
    const font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    const walker = document.createTreeWalker(title, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const each = [];
    let letters = '';
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = n.textContent;
      for (let i = 0; i < t.length; i++) {
        if (t[i].trim() === '') continue;
        range.setStart(n, i); range.setEnd(n, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const pad = Math.ceil(r.height * 0.4);
        const cw = Math.ceil(r.width + 2 * pad), ch = Math.ceil(r.height);
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        const x = c.getContext('2d');
        x.font = font;
        x.fillText(t[i], pad, x.measureText(t[i]).fontBoundingBoxAscent);
        const ink = x.getImageData(0, 0, cw, ch).data;
        let total = 0, hit = 0;
        for (let yy = 0; yy < ch; yy++) for (let xx = 0; xx < cw; xx++) {
          const v = ink[(yy * cw + xx) * 4 + 3] / 255;
          if (!v) continue;
          total += v;
          const px = Math.floor(r.left - pad + xx - f.left), py = Math.floor(r.top + yy - f.top);
          if (px >= 0 && py >= 0 && px < W && py < H) hit += (v * fa[(py * W + px) * 4 + 3]) / 255;
        }
        each.push(Math.round((hit / total) * 1000) / 1000);
        letters += t[i];
      }
    }
    return { letters, each, worst: Math.max(0, ...each) };
  })()`);

async function scrollTo(page: Page, key: string) {
  await page.locator(`.archive .chapter-gap[data-key="${key}"]`).scrollIntoViewIfNeeded();
  await page.waitForTimeout(700);
}

test('each opener with a subject shows its figure in front of the name, at 1440 and 390', async () => {
  const keys = withFigure();
  assert.ok(keys.length >= 3, `three chapters with a figure on the throwaway, found ${keys.length}`);
  for (const [size, opts, w] of [['desk', {}, 1440], ['phone', PHONE, 390]] as const) {
    const o = track(await open(browser, size, '/', opts));
    for (const [key, id] of keys) {
      await scrollTo(o.page, key);
      const got = await opener(o.page, key);
      assert.equal(got.figure, id, `${key}: the one found`);
      assert.equal(got.src, `/img/${id}-figure.avif`);
      assert.deepEqual(
        [got.hasClass, got.loaded, got.alt, got.hidden, got.heading, got.z, got.onFoot, got.overlapsName || got.beside],
        [true, true, '', 'true', 'H2', { figure: '2', title: '1', index: '3' }, true, true],
        `${key} at ${w}`,
      );
      const covered = parseFloat(got.covered ?? 'NaN');
      assert.ok(covered <= 0.5, `${key} at ${w}: at most half the name behind it (${got.covered})`);
      // Every letter still reads: its ink, counted pixel by pixel against the figure as drawn.
      const each = await letterCover(o.page, key);
      assert.ok(each, `${key} at ${w}: a figure to count`);
      console.log(`# ${key} at ${w}: name ${got.covered}, letters ${each!.letters} ${JSON.stringify(each!.each)}, worst ${each!.worst}${got.beside ? ', beside' : ''}`);
      assert.ok(each!.worst <= LETTER_MAX, `${key} at ${w}: no letter's ink more than ${LETTER_MAX} behind it (${each!.letters}: ${each!.each})`);
      assert.ok(parseFloat(got.letter ?? 'NaN') <= 0.2, `${key} at ${w}: the placer's own count (${got.letter})`);
    }
    for (const [key] of keys.slice(0, 3)) {
      await scrollTo(o.page, key);
      await o.page.locator(`.archive .chapter-gap[data-key="${key}"]`).screenshot({ path: path.join(SHOTS, `opener-figure-${key}-${w}.png`) });
    }
    assert.deepEqual(o.problems, []);
  }
});

test('a chapter with no clear subject keeps the plain opener', async () => {
  const keys = plain();
  assert.ok(keys.length >= 1, 'a chapter with no subject on the throwaway');
  for (const [size, opts, w] of [['desk', {}, 1440], ['phone', PHONE, 390]] as const) {
    const o = track(await open(browser, size, '/', opts));
    for (const key of keys) {
      const got = await opener(o.page, key);
      assert.deepEqual([got.figure, got.hasClass, got.src], [null, false, null], key);
    }
    await scrollTo(o.page, keys[0]);
    await o.page.locator(`.archive .chapter-gap[data-key="${keys[0]}"]`).screenshot({ path: path.join(SHOTS, `opener-plain-${keys[0]}-${w}.png`) });
    assert.deepEqual(o.problems, []);
  }
});

/** The viewer open on a photo, its Chapter menu open. */
async function menuOn(page: Page, id: string) {
  await page.goto('about:blank'); // a hash alone wouldn't load the page again
  await page.goto(`${ORIGIN}/#photo=${id}`, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const tool = page.locator('#lb-chapter');
  if (!(await tool.isVisible())) await page.locator('#lb-more').click();
  await tool.click();
  await page.waitForSelector('#lb-chapters:not([hidden])');
  return page.getByRole('menuitemcheckbox', { name: 'Opener figure' });
}

test('“Opener figure” picks another photo for its chapter, kept over a reload, and gives it back', async () => {
  // A chapter with a figure and another still in it with a subject.
  const pickable = chapters().flatMap((c) => {
    const found = readKept().found[c.key];
    const other = c.photos.find((p) => p.id !== found && !p.motion && p.coverMask);
    return found && other ? [{ key: c.key, found, other: other.id }] : [];
  })[0];
  assert.ok(pickable, 'a chapter with a second subject on the throwaway');
  const { key, found, other } = pickable;

  const o = track(await open(browser, 'desk', '/'));
  const item = await menuOn(o.page, other);
  assert.equal(await item.getAttribute('aria-checked'), 'false');
  await item.click();
  await o.page.waitForFunction(([k, id]) => document.querySelector<HTMLElement>(`.chapter-gap[data-key="${k}"]`)?.dataset.figure === id, [key, other], { timeout: 60_000 });
  assert.equal(await item.getAttribute('aria-checked'), 'true');
  assert.equal(await o.page.locator('#lbc-status').textContent(), '');
  assert.deepEqual(readKept().picks[key], other, 'kept on the Mac');

  // Over a reload: the pick, drawn by the page itself.
  await o.page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await o.page.waitForTimeout(1000);
  await scrollTo(o.page, key);
  const after = await opener(o.page, key);
  assert.deepEqual([after.figure, after.picked, after.src, after.loaded], [other, true, `/img/${other}-figure.avif`, true]);
  const each = await letterCover(o.page, key);
  console.log(`# picked ${key} at 1440: letters ${each?.letters} ${JSON.stringify(each?.each)}, worst ${each?.worst}${after.beside ? ', beside' : ''}`);
  assert.ok(each && each.worst <= LETTER_MAX, `the picked figure keeps every letter too (${each?.each})`);
  await o.page.locator(`.archive .chapter-gap[data-key="${key}"]`).screenshot({ path: path.join(SHOTS, `opener-picked-${key}-1440.png`) });

  // Unticked: back to the one found.
  const again = await menuOn(o.page, other);
  assert.equal(await again.getAttribute('aria-checked'), 'true');
  await again.click();
  await o.page.waitForFunction(([k, id]) => document.querySelector<HTMLElement>(`.chapter-gap[data-key="${k}"]`)?.dataset.figure === id, [key, found], { timeout: 30_000 });
  assert.equal(await again.getAttribute('aria-checked'), 'false');
  assert.equal(readKept().picks[key], undefined);
  await o.page.goto(`${ORIGIN}/`, { waitUntil: 'load' });
  await o.page.waitForTimeout(800);
  const back = await opener(o.page, key);
  assert.deepEqual([back.figure, back.picked], [found, false]);
  assert.deepEqual(o.problems, []);
});

test('a photo with no subject can’t be one, and a moving photo isn’t offered', async () => {
  const o = track(await open(browser, 'desk', '/'));
  const none = chapters().flatMap((c) => c.photos).find((p) => !p.motion && p.coverMask === null);
  assert.ok(none, 'a still with no subject on the throwaway');
  const item = await menuOn(o.page, none!.id);
  await item.click();
  await o.page.waitForFunction(() => document.getElementById('lbc-status')?.textContent === 'No subject found', null, { timeout: 30_000 });
  assert.equal(await item.getAttribute('aria-checked'), 'false');

  const moving = chapters().flatMap((c) => c.photos).find((p) => p.motion);
  if (moving) {
    await menuOn(o.page, moving.id);
    assert.equal(await o.page.locator('#lbc-figure').isHidden(), true, 'a moving photo’s cover does that job');
  }
  // 422 is the answer for no subject; nothing else went wrong.
  assert.deepEqual(o.problems, []);
});

test('Reduce Motion: the same figure, nothing moving', async () => {
  const [key, id] = withFigure()[0];
  const o = track(await open(browser, 'desk', '/', { context: { reducedMotion: 'reduce' } }));
  await scrollTo(o.page, key);
  const got = await opener(o.page, key);
  assert.deepEqual([got.figure, got.loaded, got.animation], [id, true, 'none']);
  assert.deepEqual(o.problems, []);
});
