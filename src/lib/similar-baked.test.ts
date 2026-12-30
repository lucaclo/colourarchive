/**
 * Issue #175: the published lightbox's Similar reads lists baked at publish
 * (`/similar.json`), and they must be the Mac's own answer: `/api/similar`'s
 * first twelve at the slider's default, the same ids in the same order.
 *
 * Both endpoints run for real against a throwaway archive. The fixture has
 * exact duplicates in it, so ties happen and the order between them is down to
 * the rounding and the stable sort, the two places a reimplementation drifts.
 */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Photo } from './types';

// paths.ts reads COLOUR_ARCHIVE_DATA once, when it loads, so this comes first.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'similar-baked-'));
process.env.COLOUR_ARCHIVE_DATA = root;
after(() => fs.rm(root, { recursive: true, force: true }));

/** Deterministic, so a failure reproduces. */
let seed = 175;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

const unit = (v: number[]) => {
  const len = Math.hypot(...v) || 1;
  return v.map((x) => x / len);
};
const fakePhoto = (id: string): Photo => ({
  id,
  filename: `${id}.jpg`,
  width: rand() < 0.5 ? 1500 : 1000,
  height: rand() < 0.5 ? 1000 : 1500,
  oklch: { L: 0.3 + rand() * 0.5, C: rand() * 0.2, H: rand() * 360 },
  derivatives: [{ width: 640, avif: `/img/${id}.640.avif` }],
  embedding: unit(Array.from({ length: 16 }, () => rand() - 0.5)),
  colourGrid: Array.from({ length: 16 }, () => [0.2 + rand() * 0.6, rand() * 0.2 - 0.1, rand() * 0.2 - 0.1]).flat(),
} as unknown as Photo);

const store: Photo[] = Array.from({ length: 30 }, (_, i) => fakePhoto(`p${String(i).padStart(2, '0')}`));
// Exact twins of three photos: identical scores against every reference.
for (const i of [3, 7, 11]) store.push({ ...store[i], id: `${store[i].id}-twin` });

const data = path.join(root, '.archive', 'src', 'data');
await fs.mkdir(data, { recursive: true });
await fs.writeFile(path.join(data, 'photos.json'), JSON.stringify(store));
await fs.writeFile(path.join(data, 'manifest.json'), JSON.stringify({
  generatedAt: new Date().toISOString(),
  count: store.length,
  chapters: [{
    key: 'red', name: 'Red', oklch: { L: 0.5, C: 0.1, H: 20 },
    photos: store.map(({ embedding: _e, colourGrid: _c, ...rest }) => rest),
  }],
}));

const api = await import('../pages/api/similar.ts');
const baked = await import('../pages/similar.json.ts');
const { SIMILAR_WEIGHT, SIMILAR_BAKED } = await import('./similar.ts');

type Ctx = Parameters<typeof api.GET>[0];
type Match = { id: string; comp: number; col: number };

/** What the Mac's "More like this" shows for `id` with the slider at `weight`. */
async function macShows(id: string, weight: number): Promise<string[]> {
  const res = await api.GET({ url: new URL(`http://archive.test/api/similar?ref=${id}`) } as unknown as Ctx);
  const d = (await res.json()) as { ok: boolean; matches: Match[] };
  assert.equal(d.ok, true);
  // index.astro's renderArcSimilar, as written there (checked below).
  const v = +String(weight) / 100;
  return d.matches
    .map((m) => ({ ...m, score: v * m.comp + (1 - v) * m.col }))
    .sort((a, b) => a.score - b.score)
    .slice(0, SIMILAR_BAKED)
    .map((m) => m.id);
}

const bakedLists = async (): Promise<Record<string, string[]>> => {
  const res = await baked.GET({} as unknown as Ctx);
  return (await res.json()) as Record<string, string[]>;
};

test('the baked list is /api/similar’s first twelve at the slider’s default, for three photos', async () => {
  const lists = await bakedLists();
  // p03's twelve hold a tied pair (p07 and its twin), so their order is the
  // stable sort's; p11 has its own twin; p20 has neither.
  for (const id of ['p03', 'p11', 'p20']) {
    const mac = await macShows(id, SIMILAR_WEIGHT);
    assert.equal(mac.length, 12);
    assert.deepEqual(lists[id], mac, `the same ids in the same order for ${id}`);
  }
});

test('a photo’s exact twin is its nearest, and a tied pair keeps the store’s order', async () => {
  const lists = await bakedLists();
  assert.equal(lists.p03[0], 'p03-twin');
  assert.equal(lists['p03-twin'][0], 'p03');
  const i = lists.p03.indexOf('p07');
  assert.ok(i >= 0 && lists.p03[i + 1] === 'p07-twin', `p07 then its twin: ${lists.p03.join(' ')}`);
});

test('an entry per published photo, holding only other photos’ ids', async () => {
  const lists = await bakedLists();
  const ids = new Set(store.map((p) => p.id));
  assert.deepEqual(Object.keys(lists).sort(), [...ids].sort());
  for (const [id, near] of Object.entries(lists)) {
    assert.equal(near.length, SIMILAR_BAKED);
    assert.ok(!near.includes(id), `${id} is not its own neighbour`);
    assert.ok(near.every((n) => ids.has(n)), `${id}: ids only`);
  }
});

test('the page still starts its slider at SIMILAR_WEIGHT and blends the same way', async () => {
  const page = await fs.readFile(fileURLToPath(new URL('../pages/index.astro', import.meta.url)), 'utf8');
  assert.equal(page.match(/id="arc-similar-w"[^>]*\bvalue="(\d+)"/)?.[1], String(SIMILAR_WEIGHT));
  assert.ok(page.includes('score: v * m.comp + (1 - v) * m.col'), 'renderArcSimilar’s blend');
  assert.ok(page.includes('.sort((a, b) => a.score - b.score)'), 'renderArcSimilar’s sort');
});
