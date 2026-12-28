/**
 * Insights (design pass, decisions 2026-12-26): the archive's colour make-up as
 * one band, a block per chapter as wide as its share of the photographs, its
 * name only where it fits; the sheet's ground tinted from those colours; a
 * block goes to its chapter; Escape closes. Nothing is ever written.
 *
 *   E2E_ORIGIN=http://localhost:4463 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/insights.e2e.ts
 */
import test, { after, afterEach, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Browser, BrowserContextOptions, Page } from 'playwright';
import { launch, open, type Opened } from './r13';

let browser: Browser;
let o: Opened | null = null;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });
afterEach(async () => { await o?.ctx.close(); o = null; });

type Size = 'desk' | 'phone';
/** The Archive with Insights open and its entrance over. */
async function insights(size: Size, context: BrowserContextOptions = {}): Promise<Page> {
  o = await open(browser, size, '/', { context });
  await o.ctx.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 204, body: '' })));
  const p = o.page;
  // On a phone Insights folds behind More.
  if (size === 'phone') await p.locator('#tb-more').click();
  await p.locator('#insights-btn').click();
  await p.waitForFunction(() => document.getElementById('insights')!.classList.contains('show'));
  await p.waitForTimeout(1200);
  return p;
}

type Block = { name: string; n: number; w: number; bare: boolean; fits: boolean; title: string; label: string; bg: string };

/** Each block's width as flex deals it: by photo count, none under the floor (the rest shared by count). */
function widthsFor(width: number, counts: number[], floor: number): number[] {
  const held = new Set<number>();
  for (;;) {
    const free = width - held.size * floor;
    const of = counts.reduce((a, n, i) => (held.has(i) ? a : a + n), 0);
    const under = counts.findIndex((n, i) => !held.has(i) && (free * n) / of < floor);
    if (under < 0) return counts.map((n, i) => (held.has(i) ? floor : (free * n) / of));
    held.add(under);
  }
}
const band = (p: Page) => p.evaluate(`(() => {
  const el = document.querySelector('#insights .ins-band');
  const r = el.getBoundingClientRect();
  const blocks = [...el.querySelectorAll('.ins-band-seg')].map((seg) => {
    const label = seg.querySelector('.ins-band-label');
    return {
      name: seg.querySelector('.ins-band-name').textContent.trim(),
      n: Number(seg.querySelector('.ins-band-n').textContent),
      w: seg.getBoundingClientRect().width,
      bare: getComputedStyle(label).visibility === 'hidden',
      fits: label.offsetWidth + 2 * label.offsetLeft <= seg.clientWidth,
      title: seg.title,
      label: seg.getAttribute('aria-label'),
      bg: getComputedStyle(seg).backgroundColor,
    };
  });
  const mid = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  const floor = parseFloat(getComputedStyle(el.querySelector('.ins-band-seg')).minWidth) || 0;
  return { w: r.width, h: r.height, blocks, floor, onTop: Boolean(mid && mid.closest('.ins-band')) };
})()`) as Promise<{ w: number; h: number; blocks: Block[]; floor: number; onTop: boolean }>;

const chapters = (p: Page) => p.evaluate(`[...document.querySelectorAll('.chapter-gap')].map((g) => ({
  name: g.getAttribute('aria-label').replace(/^Chapter /, ''),
  n: Number(g.querySelector('.chapter-count-n').textContent),
  bg: getComputedStyle(g).backgroundColor,
}))`) as Promise<{ name: string; n: number; bg: string }[]>;

for (const size of ['desk', 'phone'] as const) {
  test(`Colour is one band, a block per chapter by photo count, on a tinted ground (${size})`, async () => {
    const p = await insights(size);
    const want = await chapters(p);
    const got = await band(p);
    assert.ok(want.length > 1, 'the test archive has chapters');
    assert.deepEqual(got.blocks.map((b) => [b.name, b.n]), want.map((c) => [c.name, c.n]), 'one block per chapter, in order, with its count');
    assert.deepEqual(got.blocks.map((b) => b.bg), want.map((c) => c.bg), 'each block in its chapter opener’s colour');
    assert.ok(got.onTop, 'nothing stands over the band');
    assert.ok(got.h >= 160 && got.h <= 260, `band height ${got.h}`);
    const sum = got.blocks.reduce((a, b) => a + b.w, 0);
    assert.ok(Math.abs(sum - got.w) <= 2, `blocks add up to the band: ${sum} of ${got.w}`);
    assert.ok(got.floor >= 24, `a block is a 24 px target at the least: ${got.floor}`);
    const widths = widthsFor(got.w, got.blocks.map((b) => b.n), got.floor);
    for (const [i, b] of got.blocks.entries()) {
      assert.ok(Math.abs(b.w - widths[i]) <= 2, `${b.name}: ${b.w} wide for ${b.n} photos, ${widths[i]} wanted`);
      // Words only where they fit; the name and count stay in the title and the label.
      assert.equal(b.bare, !b.fits, `${b.name}: words shown ${!b.bare}, fit ${b.fits}`);
      assert.equal(b.title, `${b.name} ${b.n}`);
      assert.equal(b.label, `${b.name} ${b.n}`);
    }
    // The ground: the archive's own colour, not the neutral near-black.
    const ground = await p.evaluate(`(() => {
      const el = document.getElementById('insights');
      return { tinted: el.hasAttribute('data-tinted'), base: getComputedStyle(el).getPropertyValue('--tint-base').trim(), bg: getComputedStyle(el).backgroundColor };
    })()`) as { tinted: boolean; base: string; bg: string };
    assert.ok(ground.tinted, 'the sheet carries data-tinted');
    assert.match(ground.base, /^#[0-9a-f]{6}$/i);
    const hex = ground.base.slice(1).match(/../g)!.map((x) => parseInt(x, 16));
    assert.equal(ground.bg, `rgb(${hex.join(', ')})`, 'the sheet’s background is the tint');
    // Escape closes it.
    await p.keyboard.press('Escape');
    await p.waitForFunction(() => document.getElementById('insights')!.hidden, undefined, { timeout: 3000 });
    assert.deepEqual(o!.problems, []);
  });
}

test('a block goes to its chapter in the Archive and closes Insights', async () => {
  const p = await insights('desk', { reducedMotion: 'reduce' });
  const blocks = (await band(p)).blocks;
  const pick = blocks.reduce((a, b) => (b.n > a.n ? b : a));
  await p.locator(`#insights .ins-band-seg[title="${pick.name} ${pick.n}"]`).click();
  await p.waitForFunction(() => document.getElementById('insights')!.hidden, undefined, { timeout: 3000 });
  await p.waitForFunction(
    `Math.abs(document.querySelector('.chapter-gap[aria-label="Chapter ${pick.name}"]').getBoundingClientRect().top) < 4`,
    undefined, { timeout: 5000 },
  );
  assert.deepEqual(o!.problems, []);
});
