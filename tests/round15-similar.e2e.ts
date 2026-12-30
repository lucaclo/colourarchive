/**
 * Issue #175: Similar on the published site, from lists baked at publish.
 * Runs against `npm run preview` of a public build of a throwaway archive,
 * in WebKit at 390 px and Chromium at 1440 px:
 *
 *   COLOUR_ARCHIVE_DATA=<throwaway> PUBLIC_STATIC=true npm run build
 *   PORT=4455 HOST=127.0.0.1 npm run preview
 *   E2E_ORIGIN=http://127.0.0.1:4455 node --import tsx --test tests/round15-similar.e2e.ts
 *
 * Shots go in design-shots/round-15 (git-ignored).
 */
import fs from 'node:fs';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
import { open, SIZES, ORIGIN } from './r13';

const PHONE: BrowserContextOptions = { ...SIZES.phone, viewport: { width: 390, height: 664 } };
const DESK: BrowserContextOptions = { ...SIZES.desk };

let phoneBrowser: Browser;
let deskBrowser: Browser;
before(async () => {
  [phoneBrowser, deskBrowser] = await Promise.all([webkit.launch(), chromium.launch()]);
});
after(async () => {
  await Promise.all([phoneBrowser?.close(), deskBrowser?.close()]);
});

const shot = (page: Page, name: string) => {
  fs.mkdirSync('design-shots/round-15', { recursive: true });
  return page.screenshot({ path: `design-shots/round-15/175-${name}.png` });
};

/** Requests the page makes to this origin, by path. */
function watchRequests(page: Page) {
  const paths: string[] = [];
  page.on('request', (r) => {
    if (r.url().startsWith(ORIGIN)) paths.push(new URL(r.url()).pathname);
  });
  return paths;
}

const openPhoto = async (page: Page, touch: boolean, n = 4) => {
  const frame = page.locator('.frame').nth(n);
  if (touch) await frame.tap(); else await frame.click();
  await page.locator('#lightbox').waitFor({ state: 'visible' });
  await page.waitForTimeout(500);
  return decodeURIComponent(new URL(page.url()).hash.replace('#photo=', ''));
};

const press = async (page: Page, selector: string, touch: boolean) => {
  if (touch) await page.locator(selector).tap(); else await page.locator(selector).click();
};

const gridIds = (page: Page) =>
  page.locator('#arc-similar-grid figure').evaluateAll((figs) => figs.map((f) => (f as HTMLElement).dataset.id || ''));

/** Every grid photo in view loaded and shown, so a shot isn't of empty boxes.
 *  The rest are lazy, as on the Mac, and load as the overlay scrolls. */
const gridLoaded = (page: Page, all = false) =>
  page.waitForFunction(`[...document.querySelectorAll('#arc-similar-grid img')]
    .filter((i) => ${all} || i.parentElement.getBoundingClientRect().top < innerHeight)
    .every((i) => i.complete && i.naturalWidth > 0 && i.classList.contains('on'))`, null, { timeout: 15_000 });

const activeId = (page: Page) => page.evaluate('document.activeElement && document.activeElement.id') as Promise<string>;

let baked: Record<string, string[]> | null = null;
async function bakedList(page: Page, id: string): Promise<string[]> {
  if (!baked) {
    const url = await page.locator('#arc-similar').getAttribute('data-list');
    assert.ok(url && url.startsWith('/similar.json?v='), `the page names this build's lists: ${url}`);
    baked = (await (await page.request.get(ORIGIN + url)).json()) as Record<string, string[]>;
  }
  return baked[id] ?? [];
}

for (const [label, size, touch] of [['phone', PHONE, true], ['desk', DESK, false]] as const) {
  test(`#175 ${label}: Similar opens twelve, a tap opens that photo, no slider, focus comes back`, async () => {
    const o = await open(label === 'phone' ? phoneBrowser : deskBrowser, label === 'phone' ? 'phone' : 'desk', '/', { context: size });
    const { page } = o;
    const requests = watchRequests(page);
    try {
      const first = await openPhoto(page, touch);
      assert.ok(first, 'a photo is open');
      assert.equal(requests.filter((p) => p === '/similar.json').length, 0, 'not fetched on page load');

      // The same button, in the tools row (not behind More on a phone).
      const btn = page.locator('#lb-similar');
      assert.equal(await btn.isVisible(), true, 'Similar is shown');
      assert.equal(await btn.textContent(), 'Similar');
      assert.match((await btn.getAttribute('class')) ?? '', /\blb-tool\b.*\blb-text\b/);
      assert.equal(await btn.evaluate((b) => b.classList.contains('lb-extra')), false, 'not one of More’s');
      const box = await btn.boundingBox();
      const vp = page.viewportSize()!;
      assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= vp.width && box.y + box.height <= vp.height, `on screen: ${JSON.stringify(box)}`);
      const after = await page.evaluate(`document.getElementById('lb-info').compareDocumentPosition(document.getElementById('lb-similar')) & Node.DOCUMENT_POSITION_FOLLOWING`);
      assert.ok(after, 'after Details');
      await shot(page, `${label}-lightbox`);

      await press(page, '#lb-similar', touch);
      await page.locator('#arc-similar').waitFor({ state: 'visible' });
      await page.locator('#arc-similar-grid figure').nth(11).waitFor();
      const ids = await gridIds(page);
      assert.equal(ids.length, 12, 'twelve photographs');
      assert.deepEqual(ids, await bakedList(page, first), 'in the baked order');
      assert.ok(!ids.includes(first), 'not the open photo itself');
      assert.equal(requests.filter((p) => p === '/similar.json').length, 1, 'fetched on the first tap');

      // Boxes keep their photographs' shapes.
      const shapes = await page.locator('#arc-similar-grid figure').evaluateAll((figs) =>
        figs.map((f) => ({ ratio: (f as HTMLElement).style.aspectRatio, h: f.getBoundingClientRect().height })));
      assert.ok(shapes.every((s) => s.ratio && s.h > 0), `reserved boxes: ${JSON.stringify(shapes.slice(0, 3))}`);
      // The photos fill in, the lazy ones as the overlay scrolls to them.
      await gridLoaded(page);
      await page.evaluate(`document.getElementById('arc-similar').scrollTo(0, 99999)`);
      await gridLoaded(page, true);
      await page.evaluate(`document.getElementById('arc-similar').scrollTo(0, 0)`);

      // No slider on the published site.
      assert.equal(await page.locator('#arc-similar-w').count(), 0, 'no slider');
      assert.equal(await page.locator('.arc-similar-controls').count(), 0, 'no slider row');
      assert.equal(await activeId(page), 'arc-similar-close', 'focus starts on Close');

      // A tap opens that photo.
      const pick = ids[2];
      await press(page, `#arc-similar-grid figure[data-id="${pick}"]`, touch);
      await page.locator('#arc-similar').waitFor({ state: 'hidden' });
      assert.equal(decodeURIComponent(new URL(page.url()).hash), `#photo=${pick}`, 'the tapped photo is open');
      assert.equal(await page.locator('#lightbox').isVisible(), true);
      assert.equal(await activeId(page), 'lb-similar', 'focus back on Similar');

      // Close returns focus to Similar.
      await press(page, '#lb-similar', touch);
      await page.locator('#arc-similar-grid figure').nth(11).waitFor();
      assert.deepEqual(await gridIds(page), await bakedList(page, pick), 'the new photo’s own list');
      assert.equal(requests.filter((p) => p === '/similar.json').length, 1, 'read once a visit');
      await press(page, '#arc-similar-close', touch);
      await page.locator('#arc-similar').waitFor({ state: 'hidden' });
      assert.equal(await activeId(page), 'lb-similar', 'Close returns focus to Similar');

      // Escape closes, and focus comes back the same way.
      await press(page, '#lb-similar', touch);
      await page.locator('#arc-similar-grid figure').nth(11).waitFor();
      await page.keyboard.press('Escape');
      await page.locator('#arc-similar').waitFor({ state: 'hidden' });
      assert.equal(await activeId(page), 'lb-similar', 'Escape returns focus to Similar');
      assert.equal(await page.locator('#lightbox').isVisible(), true, 'the photo stays open');

      assert.deepEqual(requests.filter((p) => p.startsWith('/api/')), [], 'the published page never asks /api');
      assert.deepEqual(o.problems, []);
    } finally {
      await o.ctx.close();
    }
  });

  for (const scheme of ['light', 'dark'] as const) {
    test(`#175 ${label} ${scheme}: shot and axe with the overlay open`, async () => {
      const o = await open(label === 'phone' ? phoneBrowser : deskBrowser, label === 'phone' ? 'phone' : 'desk', '/', { context: { ...size, colorScheme: scheme } });
      const { page } = o;
      try {
        await openPhoto(page, touch, 6);
        await press(page, '#lb-similar', touch);
        await page.locator('#arc-similar-grid figure').nth(11).waitFor();
        await gridLoaded(page);
        await page.waitForTimeout(400); // the overlay's fade
        await shot(page, `${label}-${scheme}`);
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22a', 'wcag22aa'])
          .analyze();
        const found = axe.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
        assert.deepEqual(found, [], 'axe, WCAG 2.2 A and AA, overlay open');
        assert.ok(axe.passes.some((r) => r.nodes.some((n) => n.target.join(' ').includes('arc-similar'))), 'axe looked at the overlay');
        assert.deepEqual(o.problems, []);
      } finally {
        await o.ctx.close();
      }
    });
  }
}

test('#175 with Reduce Motion, the overlay and its photos come in without a fade', async () => {
  const o = await open(deskBrowser, 'desk', '/', { context: { ...DESK, reducedMotion: 'reduce' } });
  const { page } = o;
  try {
    await openPhoto(page, false);
    await press(page, '#lb-similar', false);
    await page.locator('#arc-similar-grid figure').nth(11).waitFor();
    const t = (await page.evaluate(`({
      overlay: getComputedStyle(document.getElementById('arc-similar')).transitionDuration,
      img: getComputedStyle(document.querySelector('#arc-similar-grid img')).transitionDuration,
    })`)) as { overlay: string; img: string };
    assert.deepEqual(t, { overlay: '0s', img: '0s' });
    assert.deepEqual(o.problems, []);
  } finally {
    await o.ctx.close();
  }
});

test('#175 when the lists can’t be read, Similar goes quietly for the visit', async () => {
  const o = await open(phoneBrowser, 'phone', '/', { context: PHONE });
  const { page } = o;
  const said: string[] = [];
  page.on('console', (m) => said.push(m.text()));
  try {
    await page.route('**/similar.json*', (route) => route.fulfill({ status: 404, body: 'not here' }));
    await openPhoto(page, true);
    await press(page, '#lb-similar', true);
    await page.locator('#lb-similar').waitFor({ state: 'hidden' });
    await page.locator('#arc-similar').waitFor({ state: 'hidden' });
    assert.ok(said.some((s) => s.includes('[similar]')), `the console says why: ${JSON.stringify(said)}`);
    assert.equal(await page.locator('#lightbox').isVisible(), true, 'the photo stays open');
    assert.equal(await activeId(page), 'lightbox', 'focus stays in the viewer');
    // Still gone on the next photo.
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#lb-similar').isVisible(), false, 'hidden for the visit');
  } finally {
    await o.ctx.close();
  }
});
