/**
 * Issue #170, the Book page side: Proof in the Print panel, the proof view in
 * Spreads, its marks, and Upload to Blurb. The main flow runs against the real
 * proof API on a throwaway archive with Blurb's profile already in its
 * `.archive/.book-print/` (see tests/r13.ts), in Chromium at the desk and WebKit
 * at iPad size. book.json is copied aside first and put back, byte for byte.
 *
 *   E2E_ORIGIN=http://127.0.0.1:4441 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/round15-proof.e2e.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { webkit, type Browser, type Page } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { DATA, launch, open } from './r13';

const BOOK = path.join(DATA, '.archive', 'src', 'data', 'book.json');
const BAK = `${BOOK}.bak`;
const PRINT_DIR = path.join(DATA, '.archive', '.book-print');
const PROOF_DIR = path.join(PRINT_DIR, 'proof');
// The throwaway book's marks, from the proof engine (docs/decisions.md, #170).
// They depend on that archive's pagination: another throwaway names its own,
// e.g. E2E_PROOF_MARKED=24,28,33,59,73,90 for round 18's 110 photos.
const MARKED = (process.env.E2E_PROOF_MARKED ?? '25,33,39,57,77,91').split(',').map(Number);
const REASON = 'Shadows close up on paper';
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const SHOTS = 'design-shots/round-15';

let original: Buffer | null = null;
let hadBak = false;
let chromiumB: Browser;
let webkitB: Browser;

before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  assert.ok(fs.existsSync(path.join(PRINT_DIR, 'Blurb_ICC_Profile.icc')), 'Blurb’s profile is in the throwaway folder, so nothing downloads');
  original = fs.existsSync(BOOK) ? fs.readFileSync(BOOK) : null;
  hadBak = fs.existsSync(BAK);
  chromiumB = await launch();
  webkitB = await webkit.launch();
});
after(async () => {
  await chromiumB?.close();
  await webkitB?.close();
  if (original) fs.writeFileSync(BOOK, original);
  else fs.rmSync(BOOK, { force: true });
  if (!hadBak) fs.rmSync(BAK, { force: true });
});

async function axeClean(page: Page, include: string, what: string, exclude?: string) {
  const axe = new AxeBuilder({ page }).include(include).withTags(WCAG);
  if (exclude) axe.exclude(exclude);
  const r = await axe.analyze();
  const found = r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 4).map((n) => n.target.join(' ')).join(', ')}`);
  assert.deepEqual(found, [], `${what}: no WCAG 2.2 A or AA violations`);
}

/** Every label the Proof button is given, even ones a frame never paints. */
const recordProofLabels = (page: Page) => page.evaluate(`(() => {
  window.__proofLabels = [];
  const b = document.getElementById('book-proof');
  new MutationObserver((recs) => { for (const r of recs) for (const n of r.addedNodes) window.__proofLabels.push(n.textContent); })
    .observe(b, { childList: true });
})()`);

const COUNTING = /^Proofing… (\d+) of (\d+)$/;

async function proofFlow(browser: Browser, size: 'desk' | 'ipad') {
  // No cache, so the count is seen.
  fs.rmSync(PROOF_DIR, { recursive: true, force: true });
  const o = await open(browser, size, '/book');
  const { page } = o;
  const press = (sel: string) => (size === 'ipad' ? page.locator(sel).first().tap() : page.locator(sel).first().click());
  try {
    await press('#book-print-open');
    const proofBtn = page.locator('#book-proof');
    assert.equal(await proofBtn.isVisible(), true, 'Proof shows for a Blurb size');
    assert.equal(await proofBtn.textContent(), 'Proof');
    assert.equal(await proofBtn.getAttribute('class'), 'book-cover-btn', 'a secondary button; Make PDF stays the filled one');
    await axeClean(page, '#book-printpop', 'the open panel');

    // Print › Proof counts the pages.
    await recordProofLabels(page);
    await press('#book-proof');
    await page.waitForFunction((re) => new RegExp(re).test(document.getElementById('book-proof')?.textContent ?? ''), COUNTING.source, { timeout: 60_000 });
    assert.equal(await proofBtn.isDisabled(), true);
    // The page stays usable meanwhile.
    await press('[data-bookview="spreads"]');
    assert.equal(await page.locator('#book-spreads').isVisible(), true, 'Spreads opens while it proofs');

    // Then the proof view, with its capsule.
    await page.locator('#book-proofbar').waitFor({ state: 'visible', timeout: 150_000 });
    const counted = ((await page.evaluate('window.__proofLabels')) as string[]).map((l) => l.match(COUNTING)).filter((m): m is RegExpMatchArray => !!m);
    assert.ok(counted.length > 10, `it counted page by page (${counted.length} labels)`);
    const total = Number(counted[counted.length - 1][2]);
    assert.equal(Number(counted[counted.length - 1][1]), total, 'to the last page');
    assert.equal(await proofBtn.textContent(), 'Proof', 'the button has its label back');
    assert.equal(await page.locator('#book-chapters').isHidden(), true, 'Spreads, not the list');
    assert.equal((await page.locator('#book-proofbar > span').textContent())?.trim(), 'Proof');
    assert.equal(await page.getByRole('button', { name: 'Close proof' }).isVisible(), true);
    const view = page.locator('#book-spread-list');
    assert.equal(await view.locator('.bs-proof-img').count(), total, 'every page shows its proof');
    assert.equal(await view.locator('.bs-page img:not(.bs-proof-img)').count(), 0, 'no plates');
    assert.equal(await view.locator('.bs-cap').count(), 0, 'no note lines');
    assert.equal(await view.locator('.bs-num').count(), total, 'the page numbers stay');
    assert.equal((await view.innerText()).includes('ΔE'), false, 'no ΔE on the page');

    // The marks: the soft badge, the reason's first word, the reason in the label.
    const markedNs = await view.locator('.bs-page:has(.bs-mark)').evaluateAll((els) => els.map((el) => Number((el as HTMLElement).dataset.n)));
    assert.deepEqual(markedNs, MARKED);
    assert.deepEqual(await view.locator('.bs-mark').allTextContents(), MARKED.map(() => 'Shadows'));
    const p25 = view.locator(`.bs-page[data-n="${MARKED[0]}"]`);
    assert.match((await p25.getAttribute('aria-label')) ?? '', new RegExp(`^Page ${MARKED[0]}: .+, Shadows close up on paper$`));
    // The rhythm strip (#141) is Spreads' own, unchanged here, and already
    // fails nested-interactive and target-size in the screen view.
    await axeClean(page, '#book-spreads', 'the proof view', '#book-rhythm');

    // A marked page's badge, tapped, shows its reason.
    const badge = p25.locator('.bs-mark');
    await badge.scrollIntoViewIfNeeded();
    if (size === 'ipad') await badge.tap(); else await badge.click();
    const note = page.locator('#book-proof-note');
    await note.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await note.textContent(), REASON);
    assert.equal(await p25.getAttribute('aria-pressed'), 'true');

    // Escape returns to the screen view, with focus on Print.
    await page.keyboard.press('Escape');
    await page.locator('#book-proofbar').waitFor({ state: 'hidden', timeout: 5000 });
    assert.equal(await view.locator('.bs-proof-img').count(), 0);
    assert.ok((await view.locator('.bs-page img').count()) > 0, 'the plates are back');
    assert.equal(await page.locator('#book-spreads').isVisible(), true, 'still Spreads');
    assert.equal(await note.isHidden(), true);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'book-print-open');

    // The panel's soft list names the marked pages.
    await press('#book-print-open');
    assert.equal(await page.locator('#book-soft').isVisible(), true);
    const nSoft = await page.locator('#book-soft-list [data-soft-page]:not([data-proof-mark])').count();
    assert.equal(
      await page.locator('#book-soft-head').textContent(),
      nSoft ? `${nSoft} ${nSoft === 1 ? 'photo' : 'photos'} may print soft, ${MARKED.length} change on paper` : `${MARKED.length} pages change on paper`,
    );
    await press('#book-soft-head');
    const items = page.locator('#book-soft-list [data-proof-mark]');
    assert.deepEqual(await items.allTextContents(), MARKED.map((n) => `p. ${n} · ${REASON}`));
    assert.deepEqual(await items.evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.softPage)), MARKED.map((n) => String(n - 1)));
    assert.equal(await items.first().isVisible(), true);

    // One of them opens the proof at that page.
    await (size === 'ipad' ? items.nth(1).tap() : items.nth(1).click());
    await page.locator('#book-proofbar').waitFor({ state: 'visible', timeout: 5000 });
    await note.waitFor({ state: 'visible', timeout: 5000 });
    assert.equal(await view.locator(`.bs-page[data-n="${MARKED[1]}"]`).getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('#book-proofbar').waitFor({ state: 'hidden', timeout: 5000 });
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
}

test('Chromium, desk: Print › Proof counts, shows the proof and its marks; Escape returns to Print', () => proofFlow(chromiumB, 'desk'));

test('WebKit, iPad: Print › Proof counts, shows the proof and its marks; Escape returns to Print', () => proofFlow(webkitB, 'ipad'));

test('shots: the panel, the proof view and a marked page, at 1440 and 1024, light and dark', async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const width of [1440, 1024]) {
    for (const scheme of ['light', 'dark'] as const) {
      const o = await open(chromiumB, 'desk', '/book', { context: { viewport: { width, height: width === 1440 ? 900 : 768 } } });
      const { page } = o;
      try {
        await page.emulateMedia({ colorScheme: scheme });
        await page.locator('#book-print-open').click();
        await page.locator('#book-proof').click();
        await page.locator('#book-proofbar').waitFor({ state: 'visible', timeout: 150_000 });
        await page.mouse.move(1, 1);
        await page.waitForTimeout(1000);
        await page.screenshot({ path: `${SHOTS}/170-proof-${width}-${scheme}.png` });

        const p25 = page.locator(`.bs-page[data-n="${MARKED[0]}"]`);
        await p25.locator('.bs-mark').click();
        await page.locator('#book-proof-note').waitFor({ state: 'visible', timeout: 5000 });
        await p25.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await page.mouse.move(1, 1);
        await page.waitForTimeout(1200);
        await page.screenshot({ path: `${SHOTS}/170-marked-${width}-${scheme}.png` });

        await page.keyboard.press('Escape');
        await page.evaluate(() => scrollTo(0, 0));
        await page.locator('#book-print-open').click();
        await page.locator('#book-soft-head').click();
        await page.mouse.move(1, 1);
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${SHOTS}/170-panel-${width}-${scheme}.png` });
        assert.deepEqual(o.problems, []);
      } finally {
        await o.ctx.close();
      }
    }
  }
});

test('no profile, or any failure: the reason sits quietly in the status, and no proof view', async () => {
  const o = await open(chromiumB, 'desk', '/book');
  const { page } = o;
  const error = 'Blurb’s profile didn’t download.';
  await page.route((u) => u.pathname === '/api/book/proof', (route) =>
    route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: `${JSON.stringify({ type: 'done', ok: false, error, code: 'no-profile' })}\n` }));
  try {
    await page.locator('#book-print-open').click();
    await page.locator('#book-proof').click();
    await page.waitForFunction((t) => document.getElementById('book-pdf-status')?.textContent === t, error, { timeout: 10_000 });
    assert.equal(await page.locator('#book-proofbar').isHidden(), true);
    assert.equal(await page.locator('#book-chapters').isVisible(), true, 'still the list');
    assert.equal(await page.locator('#book-proof').textContent(), 'Proof');
    assert.equal(await page.locator('#book-proof').isEnabled(), true);
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});

test('Proof is only for Blurb sizes', async () => {
  const o = await open(chromiumB, 'desk', '/book');
  const { page } = o;
  // The size select saves the book; keep this one off the disk.
  await page.route((u) => u.pathname === '/api/book', (route) =>
    route.request().method() === 'POST' ? route.fulfill({ json: { ok: true, version: 'test' } }) : route.continue());
  try {
    await page.locator('#book-print-open').click();
    assert.equal(await page.locator('#book-proof').isVisible(), true);
    await page.locator('#book-trim').selectOption('a4-land');
    assert.equal(await page.locator('#book-proof').isHidden(), true);
    await page.locator('#book-trim').selectOption('blurb-land');
    assert.equal(await page.locator('#book-proof').isVisible(), true);
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});

test('Upload to Blurb shows once the pages and the cover have both come back PDF/X', async () => {
  const o = await open(chromiumB, 'desk', '/book');
  const { page } = o;
  // The PDFs themselves are #170's engine, tested in its unit tests; here only
  // what the page does with the answers.
  await page.route((u) => u.pathname === '/api/book/pdf', (route) => {
    const req = route.request();
    if (req.method() === 'GET') {
      return route.fulfill({ status: 200, headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="test.pdf"' }, body: '%PDF-1.3\n' });
    }
    if (new URL(req.url()).searchParams.get('cover') === '1') {
      return route.fulfill({ json: { ok: true, href: '/api/book/pdf?file=cover.pdf', spineMM: 10, pdfx: 'made' } });
    }
    const lines = [{ type: 'progress', done: 1, total: 1 }, { type: 'done', ok: true, href: '/api/book/pdf?file=pages.pdf', check: null, pdfx: 'made' }];
    return route.fulfill({ status: 200, contentType: 'application/x-ndjson', body: lines.map((l) => `${JSON.stringify(l)}\n`).join('') });
  });
  const openPanel = async () => { if (await page.locator('#book-printpop').isHidden()) await page.locator('#book-print-open').click(); };
  try {
    await openPanel();
    const link = page.locator('#book-upload');
    assert.equal(await link.isHidden(), true, 'not before either file');
    await page.locator('#book-pdf').click();
    await page.waitForFunction(() => document.querySelector('#book-pdf-status a')?.textContent === 'Download', null, { timeout: 10_000 });
    await openPanel();
    assert.equal(await link.isHidden(), true, 'not with the pages alone');
    await page.locator('#book-cover').click();
    await page.waitForFunction(() => document.querySelector('#book-pdf-status a')?.textContent === 'Download cover', null, { timeout: 10_000 });
    await openPanel();
    assert.equal(await link.isVisible(), true);
    assert.equal(await link.textContent(), 'Upload to Blurb');
    assert.equal(await link.getAttribute('href'), 'https://www.blurb.com/pdf-to-book');
    assert.equal(await link.getAttribute('target'), '_blank');
    assert.equal(await link.getAttribute('rel'), 'noopener');
    assert.ok(((await link.boundingBox())?.height ?? 0) >= 36, 'a 36 px target');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});
