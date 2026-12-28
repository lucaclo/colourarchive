/**
 * Recolour with masks (#231 W8): the preview shader's region mode. Three
 * tables blended by a matte (R sky, G people) agree with `blendRegions` over
 * `lookup` (region-grade.ts, table.ts), at the matte's own size and from a
 * smaller one read LINEAR; without a matte the pixels are the single table's,
 * to the byte; the wipe and hold still show the original left of the line.
 * Synthetic pictures and mattes only.
 *
 * Against a throwaway server only (every write to /api is answered here):
 *
 *   E2E_ORIGIN=https://localhost:4450 E2E_DATA=<throwaway data dir> \
 *     node --import tsx --test tests/recolour-regions.e2e.ts
 */
import { test, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import { DATA, launch, ORIGIN, SIZES } from './r13';

let browser: Browser;
let ctx: BrowserContext | null = null;
let problems: string[] = [];
let filesBefore: string[] = [];

function listFiles(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const at = path.join(dir, d.name);
    return d.isDirectory() ? listFiles(at, base) : [path.relative(base, at)];
  }).sort();
}

before(async () => {
  assert.ok(DATA && fs.existsSync(DATA), 'E2E_DATA names the throwaway data folder');
  filesBefore = listFiles(DATA);
  browser = await launch();
});
afterEach(async () => {
  await ctx?.close();
  ctx = null;
});
after(async () => {
  await browser?.close();
  assert.deepEqual(listFiles(DATA), filesBefore, 'the data folder holds the same files as before');
});

/** A page on the throwaway server to load the modules from; every write to /api answered here. */
async function page(): Promise<Page> {
  ctx = await browser.newContext({ ...SIZES.desk, ignoreHTTPSErrors: true, serviceWorkers: 'block' });
  await ctx.route(`${ORIGIN}/api/**`, (route) => {
    const req = route.request();
    if (req.method() === 'GET' || req.method() === 'HEAD') return route.fallback();
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
  });
  const p = await ctx.newPage();
  problems = [];
  p.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  p.on('response', (r) => {
    if (r.url().startsWith(ORIGIN) && r.status() >= 500) problems.push(`${r.status()} ${r.request().method()} ${r.url().slice(ORIGIN.length)}`);
  });
  await p.goto(ORIGIN + '/', { waitUntil: 'load', timeout: 60_000 });
  return p;
}

// In the page: the modules, a synthetic photo (a grey ramp, then a spread over
// the cube), a matte at any size (the sky a ramp from left to right, the people
// a block and a soft row, so the two overlap), three tables, and the expected
// pixel by blendRegions over lookup. A string: tsx's helpers don't reach the page.
const SETUP = `
  const { RecolourPreview } = await import('/src/lib/recolour/preview-gl.ts');
  const { bakeTable, lookup } = await import('/src/lib/recolour/table.ts');
  const { makeGrade, parseSwatches } = await import('/src/lib/recolour/grade.ts');
  const { blendRegions, regionParams, SKY_PARAMS } = await import('/src/lib/recolour/region-grade.ts');
  const W = 48, H = 32;
  const canvas = (w, h, fill) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const g = c.getContext('2d');
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fill(x, y, img.data, (y * w + x) * 4);
    g.putImageData(img, 0, 0);
    return { c, data: img.data };
  };
  const photo = canvas(W, H, (x, y, d, i) => {
    const k = y * W + x;
    const grey = k < W ? Math.round(k * 255 / (W - 1)) : -1;
    d[i] = grey >= 0 ? grey : (k * 97) % 256;
    d[i + 1] = grey >= 0 ? grey : (k * 53 + 31) % 256;
    d[i + 2] = grey >= 0 ? grey : (k * 151 + 7) % 256;
    d[i + 3] = 255;
  });
  const matte = (w, h) => canvas(w, h, (x, y, d, i) => {
    d[i] = Math.round(x / (w - 1) * 255);
    d[i + 1] = x > w * 0.3 && x < w * 0.65 && y > h * 0.4 ? 255 : y === Math.floor(h * 0.2) ? 128 : 0;
    d[i + 2] = 99;
    d[i + 3] = 255;
  });
  // The masks as the sheet has them: a PNG, decoded without colour conversion.
  const bitmap = (c) => new Promise((ok) => c.toBlob(ok, 'image/png'))
    .then((b) => createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
  const palette = parseSwatches('#c0392b:0.35,#2e86c1:0.3,#f4d03f:0.15,#27ae60:0.1,#7f8c8d:0.1');
  const rest = bakeTable(makeGrade(palette, regionParams('rest', {}, false)), 0.9);
  const people = bakeTable(makeGrade(palette, { ...regionParams('people', {}, false), mix: 0.2 }), 0.9);
  const sky = bakeTable(makeGrade(parseSwatches('#ff9a52:0.6,#ffe2b8:0.4'), { ...SKY_PARAMS }), 0.9);
  const single = bakeTable(makeGrade(palette), 0.8);
  const draw = (setup) => {
    const gl = document.createElement('canvas');
    const preview = new RecolourPreview(gl);
    preview.setImage(photo.c);
    setup(preview);
    preview.render();
    const out = preview.pixels();
    preview.destroy();
    return out;
  };
  /** The worst gap in levels of 255 from blendRegions over lookup; matteAt(x, y) gives [sky, people] 0–1. */
  const against = (out, skyTable, matteAt) => {
    const a = new Float64Array(3), b = new Float64Array(3), s = new Float64Array(3), want = new Float64Array(3);
    let worst = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      // pixels() is bottom row first.
      const o = ((H - 1 - y) * W + x) * 4;
      const r = photo.data[i] / 255, g = photo.data[i + 1] / 255, bl = photo.data[i + 2] / 255;
      lookup(rest, r, g, bl, a);
      lookup(people, r, g, bl, b);
      if (skyTable) lookup(skyTable, r, g, bl, s);
      const [ms, mp] = matteAt(x, y);
      blendRegions(a, b, skyTable ? s : null, ms, mp, want);
      for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(out[o + c] - Math.min(1, Math.max(0, want[c])) * 255));
    }
    return worst;
  };
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
`;

test('The region preview agrees with blendRegions over lookup within 2 levels', async () => {
  const p = await page();
  const worst = await p.evaluate(`(async () => {
    ${SETUP}
    const m = matte(W, H);
    const mb = await bitmap(m.c);
    const at = (x, y) => [m.data[(y * W + x) * 4] / 255, m.data[(y * W + x) * 4 + 1] / 255];
    const withSky = draw((v) => { v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setWipe(null); });
    const noSky = draw((v) => { v.setRegionTables(rest, people, null); v.setMatte(mb); v.setWipe(null); });
    return { sky: against(withSky, sky, at), noSky: against(noSky, null, at), differs: !same(withSky, noSky) };
  })()`) as { sky: number; noSky: number; differs: boolean };
  assert.ok(worst.sky <= 2, `with a sky grade: worst ${worst.sky.toFixed(2)} levels of 255`);
  assert.ok(worst.noSky <= 2, `without one: worst ${worst.noSky.toFixed(2)} levels of 255`);
  assert.ok(worst.differs, 'the sky grade shows');
  assert.deepEqual(problems, []);
});

test('The region preview reads a smaller matte between its pixels, as the Image’s bilinear scale does', async () => {
  const p = await page();
  const worst = await p.evaluate(`(async () => {
    ${SETUP}
    const mw = 20, mh = 12;
    const m = matte(mw, mh);
    const mb = await bitmap(m.c);
    const px = (x, y, k) => m.data[(Math.min(mh - 1, Math.max(0, y)) * mw + Math.min(mw - 1, Math.max(0, x))) * 4 + k] / 255;
    // From the pixel centres, as GL's LINEAR and ffmpeg's scale=…:flags=bilinear.
    const at = (x, y) => {
      const u = Math.min(mw - 1, Math.max(0, (x + 0.5) * mw / W - 0.5)), v = Math.min(mh - 1, Math.max(0, (y + 0.5) * mh / H - 0.5));
      const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
      return [0, 1].map((k) => (1 - fy) * ((1 - fx) * px(x0, y0, k) + fx * px(x0 + 1, y0, k)) + fy * ((1 - fx) * px(x0, y0 + 1, k) + fx * px(x0 + 1, y0 + 1, k)));
    };
    return against(draw((v) => { v.setRegionTables(rest, people, sky); v.setMatte(mb); }), sky, at);
  })()`) as number;
  assert.ok(worst <= 2, `worst ${worst.toFixed(2)} levels of 255`);
  assert.deepEqual(problems, []);
});

test('Without a matte the preview is the single table’s, to the byte', async () => {
  const p = await page();
  const r = await p.evaluate(`(async () => {
    ${SETUP}
    const mb = await bitmap(matte(W, H).c);
    const out = {};
    for (const wipe of [null, 0, 0.37, 1]) {
      const plain = draw((v) => { v.setTable(single); v.setWipe(wipe); });
      out[String(wipe)] = {
        tablesOnly: same(plain, draw((v) => { v.setTable(single); v.setRegionTables(rest, people, sky); v.setWipe(wipe); })),
        matteOnly: same(plain, draw((v) => { v.setTable(single); v.setMatte(mb); v.setWipe(wipe); })),
        matteLetGo: same(plain, draw((v) => { v.setTable(single); v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setMatte(null); v.setWipe(wipe); })),
        regionsShow: !same(plain, draw((v) => { v.setTable(single); v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setWipe(wipe); })),
      };
    }
    // One preview going in and out of region mode.
    const gl = document.createElement('canvas');
    const v = new RecolourPreview(gl);
    v.setImage(photo.c);
    v.setTable(single);
    v.render();
    const first = v.pixels();
    v.setRegionTables(rest, people, sky);
    v.setMatte(mb);
    v.render();
    const inRegions = v.pixels();
    v.setMatte(null);
    v.render();
    const back = v.pixels();
    v.destroy();
    return { out, back: same(first, back), inRegions: !same(first, inRegions) };
  })()`) as { out: Record<string, Record<string, boolean>>; back: boolean; inRegions: boolean };
  for (const [wipe, checks] of Object.entries(r.out)) {
    assert.deepEqual(checks, { tablesOnly: true, matteOnly: true, matteLetGo: true, regionsShow: wipe !== '1' }, `wipe ${wipe}`);
  }
  assert.ok(r.inRegions, 'the matte turns region mode on');
  assert.ok(r.back, 'and letting it go gives the single table’s pixels again');
  assert.deepEqual(problems, []);
});

test('The wipe and hold show the original left of the line in region mode', async () => {
  const p = await page();
  const r = await p.evaluate(`(async () => {
    ${SETUP}
    const m = matte(W, H);
    const mb = await bitmap(m.c);
    const at = (x, y) => [m.data[(y * W + x) * 4] / 255, m.data[(y * W + x) * 4 + 1] / 255];
    const whole = draw((v) => { v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setWipe(null); });
    const wiped = draw((v) => { v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setWipe(0.5); });
    const held = draw((v) => { v.setRegionTables(rest, people, sky); v.setMatte(mb); v.setWipe(1); });
    let leftOriginal = true, rightGraded = true, heldOriginal = true;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const o = ((H - 1 - y) * W + x) * 4, i = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        if (held[o + c] !== photo.data[i + c]) heldOriginal = false;
        if (x < W / 2 && wiped[o + c] !== photo.data[i + c]) leftOriginal = false;
        if (x >= W / 2 && wiped[o + c] !== whole[o + c]) rightGraded = false;
      }
    }
    return { leftOriginal, rightGraded, heldOriginal, graded: against(whole, sky, at) };
  })()`) as { leftOriginal: boolean; rightGraded: boolean; heldOriginal: boolean; graded: number };
  assert.deepEqual([r.leftOriginal, r.rightGraded, r.heldOriginal], [true, true, true]);
  assert.ok(r.graded <= 2);
  assert.deepEqual(problems, []);
});
