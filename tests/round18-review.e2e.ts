/**
 * Round 18, U2: "Out with one key, back with one". After a batch is added on
 * Add & remove, Review shows the new photos one at a time: ↓ (or a swipe down)
 * puts one Out to Removed, Z brings the whole run back. Needs the throwaway
 * server; see tests/r13.ts. Desk runs in Chromium, the phone in WebKit.
 *
 *   E2E_ORIGIN=http://localhost:4418 E2E_DATA=$PWD/node_modules/.cache/r18-archive \
 *     node --import tsx --test tests/round18-review.e2e.ts
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { webkit, request as pwRequest, type Browser, type Page } from 'playwright';
import { ORIGIN, DATA, launch, open } from './r13';

let chrome: Browser;
let safari: Browser;
before(async () => {
  assert.ok(DATA, 'E2E_DATA must name the throwaway data folder');
  [chrome, safari] = await Promise.all([launch(), webkit.launch()]);
});
after(async () => {
  await Promise.all([chrome?.close(), safari?.close()]);
});

const SHOTS = 'node_modules/.cache/r18';
const STORE = () => path.join(DATA, '.archive/src/data/photos.json');
const TRASH = () => path.join(DATA, 'Photos', '.trash');
const store = (): { id: string; filename: string }[] => JSON.parse(fs.readFileSync(STORE(), 'utf8'));
const trashed = (prefix: string) => (fs.existsSync(TRASH()) ? fs.readdirSync(TRASH()).filter((n) => n.startsWith(prefix)) : []);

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

/** Three small JPEGs, each its own colour and description so none is a duplicate. */
async function makePhotos(stamp: string): Promise<string[]> {
  const colours = [{ r: 190, g: 70, b: 60 }, { r: 70, g: 160, b: 90 }, { r: 60, g: 90, b: 190 }];
  return Promise.all(colours.map(async (background, i) => {
    const file = path.join(DATA, '..', `${stamp}-${'abc'[i]}.jpg`);
    await sharp({ create: { width: 300, height: 200, channels: 3, background } })
      .withMetadata({ exif: { IFD0: { ImageDescription: `${stamp}-${i}` } } })
      .jpeg()
      .toFile(file);
    return file;
  }));
}

const removedCount = (page: Page) => page.locator('#removed-count').textContent().then((t) => Number(t));
const pos = (page: Page) => page.locator('#rv-pos').textContent().then((t) => t?.trim());
const inReview = (page: Page) => page.evaluate(`document.getElementById('review').contains(document.activeElement)`) as Promise<boolean>;

async function waitRemoved(page: Page, n: number) {
  await page.waitForFunction((want) => Number(document.getElementById('removed-count')?.textContent) === want, n, { timeout: 60_000 });
}
async function waitPos(page: Page, text: string) {
  await page.waitForFunction((want) => document.getElementById('rv-pos')?.textContent?.trim() === want, text, { timeout: 60_000 });
}

/** A finger on the photo, `dx`/`dy` px, as pointer events (WebKit's Playwright has no touch drag). */
async function swipe(page: Page, dx: number, dy: number) {
  await page.evaluate(`(() => {
    const stage = document.getElementById('rv-stage');
    const r = stage.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const at = (type, px, py) => stage.dispatchEvent(new PointerEvent(type, { pointerId: 41, pointerType: 'touch', isPrimary: true, clientX: px, clientY: py, bubbles: true, cancelable: true }));
    at('pointerdown', x, y);
    at('pointermove', x + ${dx} / 2, y + ${dy} / 2);
    at('pointermove', x + ${dx}, y + ${dy});
    at('pointerup', x + ${dx}, y + ${dy});
  })()`);
}

async function addBatch(page: Page, files: string[]) {
  await page.setInputFiles('#file', files);
  await page.waitForFunction(() => {
    const t = document.getElementById('status-text')?.textContent ?? '';
    return /added/.test(t) && !/Sending|Processing/.test(t);
  }, null, { timeout: 120_000 });
  assert.equal((await page.locator('#status-text').textContent())?.trim(), '3 added');
}

async function shot(page: Page, name: string) {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.waitForTimeout(400);   // the entrance and the photo
  await page.screenshot({ path: `${SHOTS}/u2-${name}.png` });
}

for (const size of ['desk', 'phone'] as const) {
  test(`${size}: ↓ ↓ puts two Out, Z brings both back; focus stays in and comes home`, async () => {
    const stamp = `r18-rv-${size}-${Date.now()}`;
    const ours = () => store().filter((p) => p.filename.startsWith(`${stamp}-`));
    const files = await makePhotos(stamp);
    const o = await open(size === 'desk' ? chrome : safari, size, '/upload');
    try {
      const page = o.page;
      const before = await removedCount(page);
      await addBatch(page, files);
      assert.equal(ours().length, 3);

      const opener = page.locator('#review-open');
      assert.ok(await opener.isVisible(), 'Review is offered after the batch');
      assert.equal((await opener.textContent())?.trim(), 'Review');
      if (size === 'desk') { await opener.focus(); await page.keyboard.press('Enter'); } else await opener.tap();

      const dlg = page.locator('#review');
      await dlg.waitFor({ state: 'visible' });
      assert.equal(await dlg.getAttribute('role'), 'dialog');
      assert.equal(await dlg.getAttribute('aria-modal'), 'true');
      assert.equal(await page.locator('#review [role="status"] #rv-pos').count(), 1, 'the count is in a status line');
      assert.equal(await pos(page), '1 of 3');
      assert.ok(await page.evaluate(`document.getElementById('manage').inert && document.querySelector('.ingest-head').inert`), 'the page behind is inert');
      await page.waitForTimeout(100);
      assert.ok(await inReview(page), 'focus moved into the review');
      await page.waitForFunction(() => (document.getElementById('rv-img') as HTMLImageElement).complete);
      await shot(page, size);

      // Tab and Shift-Tab wrap inside (desk: a keyboard; WebKit skips buttons on Tab by default).
      if (size === 'desk') {
        for (let i = 0; i < 8; i++) {
          await page.keyboard.press('Tab');
          assert.ok(await inReview(page), `Tab ${i + 1} stayed in the review`);
        }
        for (let i = 0; i < 5; i++) {
          await page.keyboard.press('Shift+Tab');
          assert.ok(await inReview(page), `Shift+Tab ${i + 1} stayed in the review`);
        }
      }

      // ↓ twice: two Out, both in Removed.
      const y0 = await page.evaluate(() => scrollY);
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      assert.equal(await pos(page), '1 of 1');
      assert.equal((await page.locator('#rv-undo').textContent())?.trim(), 'Undo 2');
      await waitRemoved(page, before + 2);
      assert.equal(ours().length, 1, 'two left the store');
      assert.equal(trashed(stamp).length, 2, 'and wait in Removed');

      // Z: the whole run back, Removed where it was.
      await page.keyboard.press('z');
      await waitRemoved(page, before);
      await waitPos(page, '1 of 3');
      assert.ok(await page.locator('#rv-undo').isHidden(), 'nothing left to undo');
      assert.equal(ours().length, 3, 'all three back in the store');
      assert.equal(trashed(stamp).length, 0);
      assert.equal(await page.locator('#grid figure.cell').evaluateAll((cs, s) => cs.filter((c) => (c as HTMLElement).dataset.file?.startsWith(s)).length, stamp), 3, 'and in the grid');

      // A held ↓ (repeats) moves one photo, not four.
      await page.keyboard.down('ArrowDown');
      for (let i = 0; i < 4; i++) await page.keyboard.down('ArrowDown');
      await page.keyboard.up('ArrowDown');
      assert.equal(await pos(page), '1 of 2', 'one Out for one held press');
      await waitRemoved(page, before + 1);
      await page.keyboard.press('ControlOrMeta+z');
      await waitRemoved(page, before);
      await waitPos(page, '1 of 3');
      assert.equal(await page.evaluate(() => scrollY), y0, 'no key scrolled the page behind');

      if (size === 'phone') {
        // A swipe across moves; a swipe down puts one Out; Undo brings it back.
        await swipe(page, -140, 10);
        assert.equal(await pos(page), '2 of 3');
        await swipe(page, 0, 180);
        assert.equal(await pos(page), '2 of 2');
        assert.equal((await page.locator('#rv-undo').textContent())?.trim(), 'Undo 1');
        await waitRemoved(page, before + 1);
        assert.equal(ours().length, 2);
        await page.locator('#rv-undo').tap();
        await waitRemoved(page, before);
        await waitPos(page, '2 of 3');
        assert.equal(ours().length, 3);
      }

      // Escape closes, and focus goes back to Review.
      await page.keyboard.press('Escape');
      await dlg.waitFor({ state: 'hidden' });
      assert.equal(await page.evaluate(() => document.activeElement?.id), 'review-open', 'focus is back on the opener');
      assert.ok(!(await page.evaluate(`document.getElementById('manage').inert`)), 'the page wakes');
      assert.deepEqual(o.problems, []);
    } finally {
      await o.ctx.close();
      await cleanUp(`${stamp}-`);
      for (const f of files) fs.rmSync(f, { force: true });
    }
  });
}

test('ipad: the review at tablet size, a swipe across moves, Done closes', async () => {
  const stamp = `r18-rv-ipad-${Date.now()}`;
  const files = await makePhotos(stamp);
  const o = await open(chrome, 'ipad', '/upload');
  try {
    const page = o.page;
    await addBatch(page, files);
    await page.locator('#review-open').tap();
    await page.locator('#review').waitFor({ state: 'visible' });
    await page.waitForFunction(() => (document.getElementById('rv-img') as HTMLImageElement).complete);
    await shot(page, 'ipad');
    await swipe(page, -160, 0);
    assert.equal(await pos(page), '2 of 3');
    await page.locator('#rv-done').tap();
    await page.locator('#review').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'review-open');
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await cleanUp(`${stamp}-`);
    for (const f of files) fs.rmSync(f, { force: true });
  }
});

test('desk: a Restore that fails keeps that photo Out, says so in the corner note, and Undo still offers it', async () => {
  const stamp = `r18-rv-fail-${Date.now()}`;
  const ours = () => store().filter((p) => p.filename.startsWith(`${stamp}-`));
  const files = await makePhotos(stamp);
  const o = await open(chrome, 'desk', '/upload');
  try {
    const page = o.page;
    const before = await removedCount(page);
    await addBatch(page, files);
    await page.locator('#review-open').click();
    await page.locator('#review').waitFor({ state: 'visible' });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await waitRemoved(page, before + 2);

    // The first Restore of the run fails; the other goes through.
    let refused = 0;
    await o.ctx.route('**/api/removed/restore', (route) => {
      if (refused++ === 0) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Not in Removed' }) });
      return route.fallback();
    });
    await page.keyboard.press('z');
    await waitRemoved(page, before + 1);
    await page.waitForFunction(() => document.getElementById('rv-undo')?.getAttribute('aria-busy') !== 'true');
    assert.equal((await page.locator('#rv-undo').textContent())?.trim(), 'Undo 1', 'the failed one is still Out, Undo still offered');
    assert.equal(await pos(page), '1 of 2');
    assert.equal(ours().length, 2, 'the other came back');
    const note = page.locator('.undo-bar');
    assert.ok(await note.isVisible(), 'the corner note shows');
    assert.equal((await note.locator('> span').textContent())?.trim(), 'Couldn’t restore it');
    assert.ok(await note.locator('.undo-btn').isHidden(), 'the note has no Undo of its own: the review’s Undo is the one');
    assert.ok(await page.evaluate(`(() => { const r = document.querySelector('.undo-bar').getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && !!t.closest('.undo-bar'); })()`), 'above the review, not under it');
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/u2-desk-restore-failed.png` });

    // Undo again: this time it comes back.
    await page.keyboard.press('z');
    await waitRemoved(page, before);
    await waitPos(page, '2 of 3');   // the one that came back: the second Out
    assert.ok(await page.locator('#rv-undo').isHidden());
    assert.equal(ours().length, 3);
    // The refused request is a 404 by design; only app 5xx count as problems.
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
    await cleanUp(`${stamp}-`);
    for (const f of files) fs.rmSync(f, { force: true });
  }
});
