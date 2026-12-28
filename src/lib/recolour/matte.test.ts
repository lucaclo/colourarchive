import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MATTE, blur, distanceTo, distanceToOther, dropStray, fitGmm, gmmLog, guidedFilter, refineMasks, refineSky, segment, type Picture } from './matte';

// Synthetic pictures for the mattes (#231 W8): a coarse matte as DETR gives one
// (off by some pixels, blurred, sometimes wrong by regions) must come back on
// the picture's edges.

/** A seeded random number, 0–1 (mulberry32). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const W = 600;
const H = 400;

/** A picture from a function of (x, y) to [r, g, b] 0–255. */
function picture(w: number, h: number, at: (x: number, y: number) => [number, number, number]): Picture {
  const rgb = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = at(x, y);
      const i = (y * w + x) * 3;
      rgb[i] = Math.round(Math.min(255, Math.max(0, r)));
      rgb[i + 1] = Math.round(Math.min(255, Math.max(0, g)));
      rgb[i + 2] = Math.round(Math.min(255, Math.max(0, b)));
    }
  }
  return { width: w, height: h, rgb };
}

/** A sky from deep blue at the top to pale at `bottom` (0–1 down the frame). */
const skyAt = (y: number, h: number, noise: () => number): [number, number, number] => {
  const t = y / h;
  const n = (noise() - 0.5) * 3;
  return [25 + 175 * t + n, 55 + 165 * t + n, 125 + 115 * t + n];
};

/** A matte from a test, 1 inside. */
const mask = (w: number, h: number, inside: (x: number, y: number) => boolean): Float32Array => {
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[y * w + x] = inside(x, y) ? 1 : 0;
  return out;
};

/** The roofline: a zigzag, two spires and a step, the sky above it. */
const roof = (x: number): number => {
  const zig = 230 + 28 * Math.abs(((x / 23) % 2) - 1) * (x % 140 < 70 ? 1 : -1);
  if (x >= 150 && x < 162) return 120; // a spire 12 px wide
  if (x >= 420 && x < 428) return 150; // a thinner one
  return x > 500 ? zig - 40 : zig;
};

describe('the sky matte', () => {
  it('comes back to a jagged roofline from a coarse matte 12 px off and blurred (p90 within 2 px)', () => {
    const noise = rng(1);
    const pic = picture(W, H, (x, y) => {
      if (y < roof(x)) return skyAt(y, H, noise);
      const n = (noise() - 0.5) * 6;
      return [118 + n, 118 + n, 124 + n];
    });
    const truth = mask(W, H, (x, y) => y < roof(x));
    // DETR's: 12 px into the building, its spires gone, blurred.
    const spire = (x: number) => (x >= 150 && x < 162) || (x >= 420 && x < 428);
    const coarse = blur(mask(W, H, (x, y) => y < (spire(x) ? roof(x - 20) : roof(x)) + 12), W, H, 6);
    const sky = refineSky(pic, coarse);

    const errors: number[] = [];
    for (let x = 0; x < W; x++) {
      let y = 0;
      while (y < H && sky[y * W + x] >= 0.5) y++;
      errors.push(Math.abs(y - roof(x)));
    }
    errors.sort((a, b) => a - b);
    const p90 = errors[Math.floor(errors.length * 0.9)];
    assert.ok(p90 <= 2, `p90 ${p90} px off the roofline (median ${errors[errors.length >> 1]}, worst ${errors[errors.length - 1]})`);
    // Over 4 px from the edge it's sure.
    const fromEdge = distanceToOther(Uint8Array.from(truth), W, H);
    let wrong = 0;
    let deep = 0;
    for (let i = 0; i < W * H; i++) {
      if (fromEdge[i] <= 4) continue;
      deep++;
      if (Math.abs(sky[i] - truth[i]) > 0.1) wrong++;
    }
    assert.ok(wrong / deep < 0.005, `${((100 * wrong) / deep).toFixed(2)}% of the pixels away from the edge wrong`);
  });

  it('takes the sky back from a stone wall DETR called sky, and the dark sky DETR missed', () => {
    // A blue-to-pale sky; on the right a darker block of stone (blocks of
    // slightly different colour, darker mortar between). DETR's matte calls
    // the block's left 30% sky and misses the darkest strip of sky at the top.
    const noise = rng(2);
    const stone = rng(3);
    const x0 = Math.round(W * 0.62);
    const y0 = Math.round(H * 0.3);
    const tone = new Map<number, number>();
    const pic = picture(W, H, (x, y) => {
      if (x < x0 || y < y0) return skyAt(y, H, noise);
      const row = Math.floor((y - y0) / 16);
      const col = Math.floor((x - x0 + (row % 2) * 13) / 26);
      if ((y - y0) % 16 < 2 || (x - x0 + (row % 2) * 13) % 26 < 2) return [58, 54, 50];
      const id = row * 1000 + col;
      if (!tone.has(id)) tone.set(id, (stone() - 0.5) * 26);
      const t = tone.get(id)! + (noise() - 0.5) * 10;
      return [96 + t, 89 + t, 80 + t];
    });
    const wallWide = W - x0;
    const strip = Math.round(H * 0.09);
    const inWall = (x: number, y: number) => x >= x0 && y >= y0;
    const coarse = blur(mask(W, H, (x, y) => y >= strip && (!inWall(x, y) || x < x0 + 0.3 * wallWide)), W, H, 4);
    const sky = refineSky(pic, coarse);

    let wall = 0;
    let wallNot = 0;
    let top = 0;
    let topSky = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const v = sky[y * W + x];
        if (inWall(x, y)) {
          wall++;
          if (v < 0.5) wallNot++;
        } else if (y < strip) {
          top++;
          if (v >= 0.5) topSky++;
        }
      }
    }
    assert.ok(wallNot / wall >= 0.9, `the wall is ${((100 * wallNot) / wall).toFixed(1)}% not sky`);
    assert.ok(topSky / top >= 0.9, `the missed strip is ${((100 * topSky) / top).toFixed(1)}% sky`);
  });

  it('keeps a small dome DETR found, the colour of the sky beside it, out of the sky', () => {
    // A teal sky; a white tower with a teal dome on top, as DETR saw them (blurred).
    const noise = rng(6);
    // The dome about 0.2% of the frame, as on the photo where DETR's dome was lost.
    const tower = (x: number, y: number) => x >= 280 && x < 320 && y >= 260;
    const dome = (x: number, y: number) => (x - 300) ** 2 / 20 ** 2 + (y - 260) ** 2 / 17 ** 2 <= 1 && y < 260;
    const pic = picture(W, H, (x, y) => {
      const n = (noise() - 0.5) * 8;
      if (tower(x, y)) return [236 + n, 230 + n, 222 + n];
      if (dome(x, y)) return [48 + n, 135 + n, 147 + n];
      return [40 + n, 128 + n, 140 + n];
    });
    // Blurred about one of DETR's cells, as the helper scales it up.
    const coarse = blur(mask(W, H, (x, y) => !tower(x, y) && !dome(x, y)), W, H, W / 448);
    const sky = refineSky(pic, coarse);
    let inDome = 0;
    let not = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (dome(x, y)) { inDome++; if (sky[y * W + x] < 0.5) not++; }
    assert.ok(not / inDome >= 0.9, `the dome is ${((100 * not) / inDome).toFixed(1)}% not sky`);
  });

  it('keeps a larger dome DETR found, nearly the sky\'s colour, out of the sky but for its rim', () => {
    // As above, the dome about 2% of the frame and closer still to the sky's colour.
    const noise = rng(7);
    const tower = (x: number, y: number) => x >= 240 && x < 360 && y >= 260;
    const dome = (x: number, y: number) => (x - 300) ** 2 / 60 ** 2 + (y - 260) ** 2 / 50 ** 2 <= 1 && y < 260;
    const pic = picture(W, H, (x, y) => {
      const n = (noise() - 0.5) * 8;
      if (tower(x, y)) return [236 + n, 230 + n, 222 + n];
      if (dome(x, y)) return [44 + n, 132 + n, 144 + n];
      return [40 + n, 128 + n, 140 + n];
    });
    const truth = mask(W, H, (x, y) => !tower(x, y) && !dome(x, y));
    const sky = refineSky(pic, blur(truth, W, H, W / 448));
    // Its rim may go (the colours can't tell it from the sky there); not its middle.
    const label = Uint8Array.from(truth, (v) => (v >= 0.5 ? 1 : 0));
    const toSky = distanceToOther(label, W, H);
    let inside = 0;
    let not = 0;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (!dome(x, y) || toSky[y * W + x] <= MATTE.deep * W) continue;
        inside++;
        if (sky[y * W + x] < 0.5) not++;
      }
    }
    assert.ok(not / inside >= 0.9, `the dome's middle is ${((100 * not) / inside).toFixed(1)}% not sky`);
  });

  it('drops a stray bit of sky in a wall and keeps one beside the sky', () => {
    const w = 200;
    const h = 200;
    const post = mask(w, h, (x, y) => y < 60 || (x >= 100 && x < 106 && y >= 150 && y < 156) || (x >= 20 && x < 26 && y >= 62 && y < 68));
    dropStray(post, w, h, MATTE.stray * w * h, 3);
    assert.equal(post[152 * w + 102], 0, 'the bit in the wall');
    assert.equal(post[64 * w + 22], 1, 'the bit 2 px under the sky');
    assert.equal(post[10 * w + 10], 1, 'the sky');
  });

  it('finds no sky where the coarse matte has none', () => {
    const pic = picture(64, 48, () => [120, 140, 200]);
    const sky = refineSky(pic, new Float32Array(64 * 48));
    assert.ok(sky.every((v) => v === 0));
  });
});

describe('the guided filter', () => {
  it('keeps an edge soft but monotone, on the picture’s edge', () => {
    const w = 120;
    const h = 40;
    // The guide: light to dark over 3 px about x = 60; the matte a hard step a pixel
    // off (the sky's colour decision has already brought it to the edge), so it's
    // the filter that makes it soft.
    const guide = new Float32Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) guide[y * w + x] = 0.8 - 0.6 * Math.min(1, Math.max(0, (x - 58.5) / 3));
    const p = mask(w, h, (x) => x < 61);
    const q = guidedFilter(guide, p, w, h, 4, 1e-3);
    for (let y = 0; y < h; y++) {
      const row = q.subarray(y * w, y * w + w);
      // Monotone to an 8-bit level, as the matte is kept.
      for (let x = 1; x < w; x++) assert.ok(row[x] <= row[x - 1] + 1 / 255, `row ${y} rises at x ${x}: ${row[x - 1]} → ${row[x]}`);
      assert.ok(row[0] >= 0.95 && row[w - 1] <= 0.05, `row ${y} runs ${row[0]} → ${row[w - 1]}`);
      const soft = [...row].filter((v) => v > 0.1 && v < 0.9).length;
      assert.ok(soft >= 2, `row ${y}: ${soft} soft px`);
      let cross = 0;
      while (row[cross] >= 0.5) cross++;
      assert.ok(Math.abs(cross - 60) <= 1, `row ${y} crosses 0.5 at ${cross}, the guide at 60`);
    }
  });
});

describe('the pieces', () => {
  it('measures distances as a brute-force search does', () => {
    const w = 37;
    const h = 23;
    const r = rng(4);
    const to = Uint8Array.from({ length: w * h }, () => (r() < 0.03 ? 1 : 0));
    const d = distanceTo(to, w, h);
    for (let i = 0; i < w * h; i++) {
      let best = Infinity;
      for (let j = 0; j < w * h; j++) if (to[j]) best = Math.min(best, Math.hypot((i % w) - (j % w), Math.floor(i / w) - Math.floor(j / w)));
      assert.ok(Math.abs(d[i] - best) < 1e-4, `pixel ${i}: ${d[i]} for ${best}`);
    }
  });

  it('fits a mixture that prefers its own colours', () => {
    const r = rng(5);
    const n = 3000;
    const x = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const c = i % 2;
      x[2 * i] = (c ? 0.7 : 0.2) + (r() - 0.5) * 0.05;
      x[2 * i + 1] = (c ? -0.1 : 0.1) + (r() - 0.5) * 0.05;
    }
    const g = fitGmm(x, new Float32Array(n).fill(1), n, 2, 3, 10, [1e-5, 1e-5]);
    assert.ok(g);
    assert.ok(gmmLog(g, [0.7, -0.1]) > gmmLog(g, [0.45, 0]) + 5);
    assert.ok(gmmLog(g, [0.2, 0.1]) > gmmLog(g, [0.45, 0]) + 5);
  });

  it('cuts a gradient as one region and a block beside it as another', () => {
    const w = 80;
    const h = 60;
    const lab = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        lab[3 * i] = x < 60 ? 0.4 + (0.5 * y) / h : 0.3;
        lab[3 * i + 2] = x < 60 ? -0.1 : 0;
      }
    }
    const { labels, count } = segment(lab, w, h, MATTE.regionK, 10, MATTE.regionWeak);
    assert.equal(count, 2);
    assert.notEqual(labels[0], labels[70]);
    assert.equal(labels[0], labels[(h - 1) * w]);
  });
});

describe('all three mattes', () => {
  it('keeps the people and plants mattes their size and within 0–1, people on the picture’s edge', () => {
    const w = 600;
    const h = 40;
    // Light skin on the left, dark leaves on the right; the coarse mattes a pixel off the edge.
    const pic = picture(w, h, (x) => (x < 300 ? [200, 180, 170] : [40, 60, 30]));
    const coarse = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      coarse[3 * i + 1] = i % w < 301 ? 255 : 0;
      coarse[3 * i + 2] = i % w >= 299 ? 255 : 0;
    }
    const m = refineMasks(pic, coarse);
    assert.equal(m.people.length, w * h);
    assert.ok(m.people.every((v) => v >= 0 && v <= 1) && m.plants.every((v) => v >= 0 && v <= 1));
    assert.ok(m.sky.every((v) => v === 0));
    const row = 20 * w;
    assert.ok(m.people[row + 290] > 0.95 && m.people[row + 310] < 0.05);
    assert.ok(m.people[row + 300] < 0.5 && m.people[row + 299] > 0.5, `people at 299, 300: ${m.people[row + 299]}, ${m.people[row + 300]}`);
    assert.ok(m.plants[row + 299] < 0.5 && m.plants[row + 300] > 0.5, `plants at 299, 300: ${m.plants[row + 299]}, ${m.plants[row + 300]}`);
  });
});
