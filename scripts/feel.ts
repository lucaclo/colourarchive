/**
 * npm run feel: the quality bar as a standing check (round 18, Q7). The probes
 * that measured replica/round-18/baseline.md, kept: every page, on the desk and
 * a phone, in a headless browser against a running dev server.
 *
 *   E2E_ORIGIN=http://localhost:4418 npm run feel             keys, targets, twice, hover, space (~8 min)
 *   E2E_ORIGIN=http://localhost:4418 npm run feel -- press    also time every press, desk and phone (~40 min)
 *   npm run feel -- keys targets                               just those
 *
 * Point it at a throwaway archive's server, never the real one. It is
 * read-only all the same: every request to /api that isn't a GET is answered
 * here and counted, never sent.
 *
 * Fails (exit 1) on: Tab leaving an open overlay, a focus stop with no visible
 * focus or hidden under something, a phone target under 24 px (WCAG 2.5.8), a
 * double press doing its work twice, a hover style that also fires on touch,
 * Space on a photo doing two things, and (with press) any press that takes
 * over 100 ms to show a change. Phone targets under the app's 36 px are listed,
 * not failed: a chapter's colour segment is as wide as its photo count allows.
 * Writes node_modules/.cache/feel/latest.json.
 */
import fs from 'node:fs';
import { launch, open, ORIGIN } from '../tests/r13';
import type { Browser, Page } from 'playwright';

const ARGS = process.argv.slice(2);
const WHAT = new Set(ARGS.length ? ARGS : ['keys', 'targets', 'twice', 'hover', 'space']);
const PAGES: [string, string][] = [
  ['Archive', '/'], ['Photo', '/#open'], ['Inspiration', '/inspiration'], ['Add & remove', '/upload'],
  ['Book', '/book'], ['Zine', '/book/zine'], ['Scout', '/scout?at=51.5079,-0.0877&tz=Europe/London&n=London&d=2026-08-07&t=700&r=4'],
];
const CONTROLS = 'button, a[href], [role=button], [role=tab], [role=radio], [role=option], [role=menuitem], summary, select, input:not([type=hidden]), label:has(> input[type=checkbox])';

const INSTR = `(() => {
  if (window.__r) return;
  window.__r = { t0: 0, mut: 0, anim: 0, ev: [] };
  const mo = new MutationObserver(() => { const r = window.__r; if (r.t0 && !r.mut) r.mut = performance.now() - r.t0; });
  mo.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  addEventListener('pointerdown', () => {
    const r = window.__r; r.t0 = performance.now(); r.mut = 0; r.anim = 0;
    const n0 = document.getAnimations().length;
    const tick = () => { if (!r.anim && document.getAnimations().length > n0) r.anim = performance.now() - r.t0; if (!r.anim && performance.now() - r.t0 < 1000) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }, true);
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (['pointerdown','pointerup','click','keydown','touchstart','touchend','mousedown','mouseup'].includes(e.name)) window.__r.ev.push(Math.round(e.duration)); }).observe({ type: 'event', durationThreshold: 16 });
})()`;

const SIG = `(() => location.pathname + location.search + location.hash + '|' + [...document.querySelectorAll('dialog[open],[aria-expanded="true"],[aria-pressed="true"],[aria-checked="true"],[aria-selected="true"],.show,[data-open],details[open]')].map((e) => e.id || e.className).join(',') + '|' + Math.round(scrollY))()`;

/** Mark visible, enabled controls in the viewport (inside an open lightbox or dialog when one is up). */
const MARK_BODY = `
  const root = document.querySelector('#lightbox.show') || document.querySelector('dialog[open]') || document;
  let k = 0;
  for (const e of document.querySelectorAll('[data-pa]')) e.removeAttribute('data-pa');
  for (const e of root.querySelectorAll(${JSON.stringify(CONTROLS)})) {
    const r = e.getBoundingClientRect();
    if (e.disabled || r.width < 1 || r.height < 1) continue;
    if (!e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) continue;
    if (r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    if (e.matches('input[type=file]')) continue;
    if (e.closest('.maplibregl-ctrl-attrib, astro-dev-toolbar')) continue;
    e.setAttribute('data-pa', String(k++));
  }`;
const MARK = `(() => { ${MARK_BODY}; return k; })()`;

const label = (p: Page, sel: string) => p.locator(sel).first().evaluate((e) =>
  (e.getAttribute('aria-label') || e.getAttribute('title') || (e as HTMLElement).innerText || e.id || e.className || e.tagName).toString().trim().replace(/\s+/g, ' ').slice(0, 48));

async function load(b: Browser, size: 'desk' | 'ipad' | 'phone', url: string) {
  const o = await open(b, size, url.replace('#open', ''), { wait: url.startsWith('/scout') ? 5000 : 1400 });
  const writes: string[] = [];
  await o.ctx.route('**/api/**', (r) => { const q = r.request(); if (q.method() === 'GET') return r.fallback(); writes.push(q.method() + ' ' + new URL(q.url()).pathname); return r.fulfill({ status: 204, body: '' }); });
  o.page.on('dialog', (d) => d.dismiss().catch(() => {}));
  o.page.on('download', () => writes.push('download'));
  if (url.includes('#open')) {
    await o.page.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f.scrollIntoView({ block: 'center' }); f.click(); })()`);
    await o.page.waitForTimeout(1000);
  }
  await o.page.evaluate(INSTR);
  return { ...o, writes };
}

async function pressOnce(p: Page, size: string, box: { x: number; y: number; width: number; height: number }, twice = false) {
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  if (size === 'desk') {
    await p.mouse.move(x, y); await p.waitForTimeout(80);
    await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up();
    if (twice) { await p.waitForTimeout(70); await p.mouse.down(); await p.waitForTimeout(60); await p.mouse.up(); }
  } else {
    await p.touchscreen.tap(x, y);
    if (twice) { await p.waitForTimeout(120); await p.touchscreen.tap(x, y); }
  }
}

type PressRow = { page: string; size: string; i: number; label: string; w: number; h: number; covered: boolean; inp: number; mut: number; anim: number; urlChanged: boolean; writes1: string[]; writes2?: string[]; sig1?: string; sig2?: string };

async function pressAudit(b: Browser, size: 'desk' | 'phone') {
  const rows: PressRow[] = [];
  for (const [name, url] of PAGES) {
    let o = await load(b, size, url);
    let n = (await o.page.evaluate(MARK)) as number;
    const max = Math.min(n, 36);
    let fresh = true;
    for (let i = 0; i < max; i++) {
      if (!fresh) { await o.ctx.close(); o = await load(b, size, url); n = (await o.page.evaluate(MARK)) as number; }
      fresh = false;
      const sel = `[data-pa="${i}"]`;
      const el = o.page.locator(sel);
      if (!(await el.count())) { fresh = true; continue; }
      const lab = await label(o.page, sel).catch(() => '?');
      const box = await el.boundingBox(); if (!box) { fresh = true; continue; }
      const covered = !(await o.page.evaluate(([x, y, s]) => { const t = document.elementFromPoint(x as number, y as number); return !!t && !!t.closest(s as string); }, [box.x + box.width / 2, box.y + box.height / 2, sel]));
      const sig0 = (await o.page.evaluate(SIG)) as string;
      const url0 = o.page.url();
      o.writes.length = 0;
      await o.page.evaluate(`window.__r.ev = []`).catch(() => {});
      await pressOnce(o.page, size, box);
      await o.page.waitForTimeout(1000);
      const urlChanged = o.page.url() !== url0;
      const r = urlChanged ? { mut: -1, anim: -1, ev: [] as number[] } : (((await o.page.evaluate(`window.__r`).catch(() => null)) ?? { mut: -1, anim: -1, ev: [] }) as { mut: number; anim: number; ev: number[] });
      const sig1 = urlChanged ? 'nav' : ((await o.page.evaluate(SIG).catch(() => 'gone')) as string);
      const row: PressRow = { page: name, size, i, label: lab, w: Math.round(box.width), h: Math.round(box.height), covered, inp: Math.max(0, ...(r.ev || [])), mut: Math.round(r.mut), anim: Math.round(r.anim), urlChanged, writes1: [...o.writes] };
      // Double press, on the desk only: the same control pressed twice, 70 ms apart, from a fresh page.
      if (size === 'desk' && !urlChanged) {
        await o.ctx.close(); o = await load(b, size, url); await o.page.evaluate(MARK);
        const el2 = o.page.locator(sel); const box2 = await el2.boundingBox().catch(() => null);
        if (box2) {
          o.writes.length = 0;
          await pressOnce(o.page, size, box2, true);
          await o.page.waitForTimeout(1000);
          row.writes2 = [...o.writes];
          row.sig1 = sig1; row.sig2 = o.page.url() !== url0 ? 'nav' : ((await o.page.evaluate(SIG).catch(() => 'gone')) as string);
        }
        fresh = false;
      } else if (sig1 === sig0 && !urlChanged && o.writes.length === 0) {
        fresh = true; // nothing changed: carry on with the same page
      }
      rows.push(row);
    }
    await o.ctx.close();
    console.log(`press ${size} ${name}: ${max} of ${n}`);
  }
  return rows;
}

async function keyAudit(b: Browser) {
  const out: Record<string, unknown>[] = [];
  for (const [name, url] of PAGES) {
    const o = await load(b, 'desk', url);
    await o.page.addStyleTag({ content: '*,*::before,*::after{transition:none!important;animation:none!important;caret-color:transparent!important}' });
    const seen = new Set<string>();
    let stops = 0, invisible = 0, noRing = 0, obscured = 0, partly = 0, outside = 0; const bad: string[] = [];
    for (let k = 0; k < 140; k++) {
      await o.page.keyboard.press('Tab');
      await o.page.waitForTimeout(30);
      const f = (await o.page.evaluate(`(() => {
        const e = document.activeElement; if (!e || e === document.body) return null;
        if (!e.dataset.kid) e.dataset.kid = String(Math.random()).slice(2, 9);
        const r = e.getBoundingClientRect();
        const vis = r.width >= 1 && r.height >= 1 && e.checkVisibility({ checkVisibilityCSS: true }) && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
        const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]];
        const hits = pts.filter(([x, y]) => { const t = document.elementFromPoint(x, y); return t && (t === e || e.contains(t) || t.contains(e)); }).length;
        const modal = document.querySelector('#lightbox.show, dialog[open]');
        const out = !!modal && !modal.contains(e);
        const lab = (e.getAttribute('aria-label') || e.innerText || e.id || e.tagName).toString().trim().replace(/\\s+/g, ' ').slice(0, 40);
        const x = Math.max(0, r.left - 8), y = Math.max(0, r.top - 8);
        const clip = { x, y, width: Math.max(1, Math.min(innerWidth, r.right + 8) - x), height: Math.max(1, Math.min(innerHeight, r.bottom + 8) - y) };
        return { id: e.dataset.kid, vis, hits, lab, out, clip };
      })()`)) as null | { id: string; vis: boolean; hits: number; lab: string; out: boolean; clip: { x: number; y: number; width: number; height: number } };
      if (!f) continue;
      if (seen.has(f.id)) break; // wrapped round
      seen.add(f.id); stops++;
      if (f.out) { outside++; bad.push('outside the open overlay: ' + f.lab); }
      if (!f.vis) { invisible++; bad.push('invisible: ' + f.lab); continue; }
      const on = await o.page.screenshot({ clip: f.clip }).catch(() => null);
      await o.page.evaluate(`document.activeElement.blur()`);
      const off = await o.page.screenshot({ clip: f.clip }).catch(() => null);
      await o.page.evaluate(`document.querySelector('[data-kid="${f.id}"]')?.focus({ focusVisible: true })`);
      if (on && off && on.equals(off)) { noRing++; bad.push('no visible focus: ' + f.lab); }
      if (f.hits === 0) { obscured++; bad.push('hidden under: ' + f.lab); } else if (f.hits < 5) partly++;
    }
    out.push({ page: name, stops, invisible, noRing, obscured, partly, outside, bad: bad.slice(0, 40) });
    console.log(`keys ${name}: ${stops} stops, ${invisible} invisible, ${noRing} no visible focus, ${obscured} hidden under, ${outside} outside overlay`);
    await o.ctx.close();
  }
  return out;
}

/** Effective hit size on a phone, sampled with elementFromPoint so ::after hit areas count. */
async function targetAudit(b: Browser) {
  const out: Record<string, unknown>[] = [];
  for (const [name, url] of PAGES) {
    const o = await load(b, 'phone', url);
    const res = (await o.page.evaluate(`(() => {
      ${MARK_BODY}
      const rows = [];
      for (const e of document.querySelectorAll('[data-pa]')) {
        const r = e.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === e || e.contains(t)); };
        if (!hit(cx, cy)) { rows.push({ lab: (e.getAttribute('aria-label') || e.innerText || e.id || e.tagName).trim().slice(0, 32), w: 0, h: 0, covered: true }); continue; }
        let l = 0, rr = 0, u = 0, d = 0;
        while (l < 40 && hit(cx - l - 1, cy)) l++;
        while (rr < 40 && hit(cx + rr + 1, cy)) rr++;
        while (u < 40 && hit(cx, cy - u - 1)) u++;
        while (d < 40 && hit(cx, cy + d + 1)) d++;
        rows.push({ lab: (e.getAttribute('aria-label') || e.innerText || e.id || e.tagName).toString().trim().replace(/\\s+/g, ' ').slice(0, 32), w: l + rr + 1, h: u + d + 1, covered: false });
      }
      return rows;
    })()`)) as { lab: string; w: number; h: number; covered: boolean }[];
    const live = res.filter((r) => !r.covered);
    const small = (n: number) => live.filter((r) => Math.min(r.w, r.h) < n);
    out.push({ page: name, controls: res.length, covered: res.length - live.length, under24: small(24).length, under36: small(36).length, under44: small(44).length, worst: small(36).sort((a, b) => Math.min(a.w, a.h) - Math.min(b.w, b.h)).slice(0, 12).map((r) => `${r.w}x${r.h} ${r.lab}`) });
    console.log(`targets ${name}: ${res.length} controls, ${small(24).length} under 24, ${small(36).length} under 36`);
    await o.ctx.close();
  }
  return out;
}


/** Each control that saves, downloads, shares or opens, pressed twice: desk 70 ms apart, phone 120 ms. */
const TWICE: [string, string, string][] = [
  ['Save in the viewer', '/', '#lb-save'],
  ['Zine Download PDF', '/book/zine', '#zn-download'],
  ['Zine JPG', '/book/zine', '#zn-jpg'],
  ['Book Share', '/book', '[data-cmdk="Share the book"]'],
];
async function twiceAudit(b: Browser) {
  const rows: Record<string, unknown>[] = [];
  for (const size of ['desk', 'phone'] as const) for (const [name, path, sel] of TWICE) {
    const o = await open(b, size, path);
    const writes: string[] = []; let downloads = 0, tabs = 0;
    await o.ctx.route('**/api/**', (r) => { const q = r.request(); if (q.method() === 'GET') return r.fallback(); writes.push(q.method() + ' ' + new URL(q.url()).pathname); return r.fulfill({ status: 200, headers: { 'content-type': 'image/jpeg' }, body: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) }); });
    o.page.on('download', () => downloads++);
    o.ctx.on('page', () => tabs++);
    await o.page.waitForTimeout(1500);
    if (path === '/') { await o.page.evaluate(`(() => { const f = document.querySelectorAll('.archive .frame')[4]; f?.scrollIntoView({ block: 'center' }); f?.click(); })()`); await o.page.waitForTimeout(1000); }
    if (sel === '#lb-save' && !(await o.page.locator(sel).isVisible().catch(() => false))) { await o.page.locator('#lb-more').click().catch(() => {}); await o.page.waitForTimeout(400); }
    await o.page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {});
    await o.page.waitForTimeout(300);
    const box = await o.page.locator(sel).first().boundingBox().catch(() => null);
    if (!box) { rows.push({ size, name, missing: true }); console.log(`twice ${size} ${name}: not on the page`); await o.ctx.close(); continue; }
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    writes.length = 0;
    if (size === 'desk') { await o.page.mouse.click(x, y); await o.page.waitForTimeout(70); await o.page.mouse.click(x, y); }
    else { await o.page.touchscreen.tap(x, y); await o.page.waitForTimeout(120); await o.page.touchscreen.tap(x, y); }
    await o.page.waitForTimeout(4000);
    // What the press is for, counted alone: a new tab's own start-up pings are not a second save.
    const saves = writes.filter((w) => w === 'POST /api/save').length;
    rows.push({ size, name, saves, downloads, tabs, twice: Math.max(saves, downloads, tabs) > 1 });
    console.log(`twice ${size} ${name}: ${saves} saves, ${downloads} downloads, ${tabs} tabs`);
    await o.ctx.close();
  }
  return rows;
}

/** Hover selectors in each page's live stylesheets that apply without a hover or pointer query. */
async function hoverAudit(b: Browser) {
  const rows: Record<string, unknown>[] = [];
  for (const [name, path] of PAGES) {
    if (path.includes('#')) continue;
    const o = await open(b, 'phone', path);
    await o.page.waitForTimeout(1500);
    const open_ = (await o.page.evaluate(`(() => {
      const strip = (s) => s.replace(/:not\\((?:[^()]|\\([^()]*\\))*\\)/g, '');
      const out = [];
      const walk = (rules, guarded) => { for (const r of rules) {
        if (r instanceof CSSMediaRule) walk(r.cssRules, guarded || /\\b(any-)?(hover|pointer)\\b/.test(r.conditionText || r.media.mediaText));
        else if (r instanceof CSSStyleRule) { if (!guarded) for (const s of r.selectorText.split(',')) if (strip(s).includes(':hover')) out.push(s.trim()); if (r.cssRules) walk(r.cssRules, guarded); }
        else if (r.cssRules) walk(r.cssRules, guarded);
      } };
      for (const sh of document.styleSheets) { try { walk(sh.cssRules, false); } catch {} }
      return out;
    })()`)) as string[];
    rows.push({ page: name, onTouch: open_.length, examples: open_.slice(0, 8) });
    console.log(`hover ${name}: ${open_.length} hover styles also fire on touch`);
    await o.ctx.close();
  }
  return rows;
}

/** Space on a focused photo: it opens, and the slideshow stays still. */
async function spaceAudit(b: Browser) {
  const o = await open(b, 'desk', '/');
  await o.page.waitForTimeout(1200);
  await o.page.evaluate(`document.querySelectorAll('.archive .frame')[6]?.focus()`);
  await o.page.keyboard.press(' ');
  await o.page.waitForTimeout(1500);
  const r = (await o.page.evaluate(`({ open: !!document.getElementById('lightbox')?.classList.contains('show'), playing: document.getElementById('lb-play')?.getAttribute('aria-pressed') === 'true' })`)) as { open: boolean; playing: boolean };
  console.log(`space: opened ${r.open}, slideshow ${r.playing ? 'started' : 'still'}`);
  await o.ctx.close();
  return r;
}

type Row = Record<string, any>;
const b = await launch();
const result: Row = { at: new Date().toISOString(), origin: ORIGIN };
const fails: string[] = [];
try {
  if (WHAT.has('targets')) result.targets = await targetAudit(b);
  if (WHAT.has('keys')) result.keys = await keyAudit(b);
  if (WHAT.has('twice')) result.twice = await twiceAudit(b);
  if (WHAT.has('hover')) result.hover = await hoverAudit(b);
  if (WHAT.has('space')) result.space = await spaceAudit(b);
  if (WHAT.has('press')) { result.pressDesk = await pressAudit(b, 'desk'); result.pressPhone = await pressAudit(b, 'phone'); }
} finally {
  await b.close();
}
for (const k of (result.keys ?? []) as Row[]) {
  if (k.outside) fails.push(`${k.page}: Tab leaves the open overlay ${k.outside} times`);
  if (k.noRing) fails.push(`${k.page}: ${k.noRing} focus stops with no visible focus`);
  if (k.obscured) fails.push(`${k.page}: ${k.obscured} focus stops hidden under something`);
}
for (const t of (result.targets ?? []) as Row[]) if (t.under24) fails.push(`${t.page}: ${t.under24} phone targets under 24 px`);
for (const t of (result.twice ?? []) as Row[]) if (t.twice) fails.push(`${t.size} ${t.name}: a double press did the work twice`);
for (const h of (result.hover ?? []) as Row[]) if (h.onTouch) fails.push(`${h.page}: ${h.onTouch} hover styles also fire on touch`);
if (result.space && (!result.space.open || result.space.playing)) fails.push('Space on a photo: ' + (result.space.open ? 'also started the slideshow' : 'did not open it'));
for (const p of [...(result.pressDesk ?? []), ...(result.pressPhone ?? [])] as Row[]) {
  const shown = Math.min(...[p.mut, p.anim].filter((n: number) => n > 0));
  if (Number.isFinite(shown) && shown > 100) fails.push(`${p.size} ${p.page} "${p.label}": ${Math.round(shown)} ms to a visible change`);
  if (p.writes2 && p.writes2.length > Math.max(1, p.writes1.length)) fails.push(`${p.size} ${p.page} "${p.label}": a double press wrote ${p.writes2.length} times`);
}
fs.mkdirSync('node_modules/.cache/feel', { recursive: true });
fs.writeFileSync('node_modules/.cache/feel/latest.json', JSON.stringify({ ...result, fails }, null, 1));
const under36 = ((result.targets ?? []) as Row[]).flatMap((t) => (t.worst ?? []).map((w: string) => `${t.page}: ${w}`));
if (under36.length) console.log(`\nUnder 36 px on a phone (listed, not failed):\n  ${under36.join('\n  ')}`);
console.log(fails.length ? `\nFails (${fails.length}):\n  ${fails.join('\n  ')}` : '\nNothing failed the bar.');
process.exit(fails.length ? 1 : 0);
