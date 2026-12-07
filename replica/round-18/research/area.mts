/**
 * Round 18 baseline, per area: the main job of each page, timed. Read-only (writes answered 204).
 *   E2E_ORIGIN=http://localhost:4418 E2E_DATA=<throwaway> npx tsx node_modules/.cache/r18/area.mts <out.json>
 */
import fs from 'node:fs';
import { launch, open } from '../../../tests/r13';
import type { Browser, Page } from 'playwright';

const OUT = process.argv[2] ?? 'node_modules/.cache/r18/area.json';
const b: Browser = await launch();
const R: Record<string, unknown> = { at: new Date().toISOString() };
const mock = async (o: { ctx: import('playwright').BrowserContext }) =>
  o.ctx.route('**/api/**', (r) => (r.request().method() === 'GET' ? r.fallback() : r.fulfill({ status: 204, body: '' })));

/** ms until the DOM has been quiet for `quiet` ms after an action, measured in the page. */
const SETTLE = (quiet: number) => `new Promise((done) => {
  const t0 = performance.now(); let last = t0; let n = 0;
  const mo = new MutationObserver(() => { last = performance.now(); n++; });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  const tick = () => { const now = performance.now(); if (now - last >= ${quiet} || now - t0 > 8000) { mo.disconnect(); done({ ms: Math.round(last - t0), n }); } else requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
})`;

const visibleFrames = (p: Page) => p.evaluate(`[...document.querySelectorAll('.archive .frame')].filter((f) => f.checkVisibility() && f.getBoundingClientRect().height > 0).length`) as Promise<number>;

// ---- Archive: search, colour, scroll, viewer
{
  const o = await open(b, 'desk', '/'); await mock(o); const p = o.page;
  const search: unknown[] = [];
  for (const q of ['2025', 'film', 'august', 'sony', 'sea', 'night', 'red car', 'portrait of a dog', 'zzqx']) {
    await p.goto(process.env.E2E_ORIGIN + '/', { waitUntil: 'load' }); await p.waitForTimeout(1200);
    const box = p.locator('#search-input:visible').first();
    if (!(await box.count())) { await p.keyboard.press('Meta+k'); }
    await box.click().catch(() => {});
    await p.keyboard.type(q, { delay: 60 });
    const settle = p.evaluate(SETTLE(400));
    const s = (await settle) as { ms: number; n: number };
    await p.waitForTimeout(300);
    const shown = await visibleFrames(p);
    const empty = await p.evaluate(`!!document.querySelector('#archive-empty:not([hidden])')`);
    const tray = await p.evaluate(`(document.querySelector('#cf-tray:not([hidden])')?.innerText || '').replace(/\\s+/g, ' ').slice(0, 80)`);
    const url = new URL(p.url()); search.push({ q, settleMs: s.ms, shown, empty, tray, url: url.search });
  }
  R.search = search;

  // Colour: first spectrum segment
  await p.goto(process.env.E2E_ORIGIN + '/', { waitUntil: 'load' }); await p.waitForTimeout(1200);
  const seg = p.locator('.spectrum-seg, .cs-seg').first();
  if (await seg.count()) {
    const bb = await seg.boundingBox();
    const st = p.evaluate(SETTLE(300));
    await p.mouse.click(bb!.x + bb!.width / 2, bb!.y + bb!.height / 2);
    R.colour = { ...(await st as object), shown: await visibleFrames(p), url: new URL(p.url()).search + new URL(p.url()).hash };
  }

  // Scroll smoothness, desk: 24 wheel steps of 800 px.
  await p.goto(process.env.E2E_ORIGIN + '/', { waitUntil: 'load' }); await p.waitForTimeout(1500);
  await p.evaluate(`(() => { window.__laf = []; window.__gaps = []; let prev = performance.now(); const f = (t) => { window.__gaps.push(t - prev); prev = t; window.__raf = requestAnimationFrame(f); }; requestAnimationFrame(f);
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__laf.push(Math.round(e.duration)); }).observe({ type: 'long-animation-frame' }); } catch {} })()`);
  for (let i = 0; i < 24; i++) { await p.mouse.wheel(0, 800); await p.waitForTimeout(120); }
  await p.waitForTimeout(800);
  R.scrollDesk = await p.evaluate(`(() => { cancelAnimationFrame(window.__raf); const g = window.__gaps.slice(2); return { frames: g.length, over33: g.filter((x) => x > 33.4).length, over50: g.filter((x) => x > 50).length, worst: Math.round(Math.max(...g)), laf: window.__laf.length, lafWorst: Math.max(0, ...window.__laf) }; })()`);

  // Viewer: three ArrowRights 50 ms apart; did it move three?
  await p.goto(process.env.E2E_ORIGIN + '/', { waitUntil: 'load' }); await p.waitForTimeout(1200);
  await p.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f.scrollIntoView({ block: 'center' }); f.click(); })()`);
  await p.waitForTimeout(1000);
  const c0 = await p.evaluate(`document.getElementById('lb-count')?.innerText`);
  for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowRight'); await p.waitForTimeout(50); }
  await p.waitForTimeout(900);
  const c1 = await p.evaluate(`document.getElementById('lb-count')?.innerText`);
  R.viewerTriple = { from: c0, to: c1 };
  // Space on a focused photo in the grid: does it also start the slideshow?
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.keyboard.press('Escape'); await p.waitForTimeout(600);
  await p.evaluate(`document.querySelectorAll('.archive .frame')[6].focus()`);
  await p.keyboard.press(' '); await p.waitForTimeout(1500);
  R.spaceOnPhoto = await p.evaluate(`({ open: document.getElementById('lightbox')?.classList.contains('show'), playing: document.getElementById('lb-play')?.getAttribute('aria-pressed') || document.getElementById('lightbox')?.className })`);
  await o.ctx.close();
}

// ---- Phone scroll
{
  const o = await open(b, 'phone', '/'); await mock(o); const p = o.page;
  await p.evaluate(`(() => { window.__gaps = []; let prev = performance.now(); const f = (t) => { window.__gaps.push(t - prev); prev = t; window.__raf = requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
  for (let i = 0; i < 20; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(120); }
  await p.waitForTimeout(800);
  R.scrollPhone = await p.evaluate(`(() => { cancelAnimationFrame(window.__raf); const g = window.__gaps.slice(2); return { frames: g.length, over33: g.filter((x) => x > 33.4).length, over50: g.filter((x) => x > 50).length, worst: Math.round(Math.max(...g)) }; })()`);
  await o.ctx.close();
}

// ---- Loads (dev server: relative only; production numbers come from the prod build)
const loads: unknown[] = [];
for (const [name, url, ready] of [
  ['Archive', '/', '.archive .frame img'], ['Book', '/book', 'img'], ['Zine', '/book/zine', 'canvas, img'],
  ['Inspiration', '/inspiration', 'img'], ['Add & remove', '/upload', 'img'],
  ['Scout', '/scout?at=51.5079,-0.0877&tz=Europe/London&n=London&d=2026-08-07&t=700&r=4', 'canvas'],
] as const) {
  for (const size of ['desk', 'phone'] as const) {
    const o = await open(b, size, '/404', { wait: 200 }); await mock(o); const p = o.page;
    const t0 = Date.now();
    await p.goto(process.env.E2E_ORIGIN + url, { waitUntil: 'load', timeout: 60000 });
    const loadMs = Date.now() - t0;
    const lcp = await p.evaluate(`new Promise((r) => { let v = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) v = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => r(Math.round(v)), 1500); })`);
    let mapIdle: number | null = null;
    if (name === 'Scout') {
      mapIdle = await p.evaluate(`new Promise((r) => { const t = performance.now(); const go = () => { const m = window.scout?.map?.(); if (m && m.loaded() && m.areTilesLoaded()) r(Math.round(performance.now())); else if (performance.now() - t > 30000) r(-1); else setTimeout(go, 100); }; go(); })`) as number;
    }
    const nImg = await p.evaluate(`document.querySelectorAll(${JSON.stringify(ready)}).length`);
    loads.push({ name, size, loadMs, lcp, mapIdle, nImg });
    await o.ctx.close();
  }
}
R.loads = loads;

fs.writeFileSync(OUT, JSON.stringify(R, null, 1));
console.log(JSON.stringify(R, null, 1).slice(0, 4000));
await b.close();
