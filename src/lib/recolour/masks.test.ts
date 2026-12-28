import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { promisify } from 'node:util';
import sharp from 'sharp';

// The masks (#231 W8): the cache key, the model's checks and the route. A
// private data root, set before anything reads paths.ts, and listed before and
// after: masks are kept in ~/Library/Caches, never in the data folder.
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-masks-'));
const data = path.join(scratch, 'archive');
await fs.mkdir(data, { recursive: true });
process.env.COLOUR_ARCHIVE_DATA = data;
const { MASKS_SOURCE, MASKS_SWIFT_SOURCE, MODEL, ModelRefused, checkModelFile, ensureModel, keyFor, masksFor, masksKey, modelUrl, sourceHash } = await import('./masks');
const { GET } = await import('../../pages/api/recolour/masks');

const listAll = async (dir: string): Promise<string[]> => (await fs.readdir(dir, { recursive: true })).map(String).sort();
const dataBefore = await listAll(data);
after(async () => {
  assert.deepEqual(await listAll(data), dataBefore, 'nothing written to the data folder');
  await fs.rm(scratch, { recursive: true, force: true });
});

const sha = (s: string) => createHash('sha256').update(s).digest('hex');
/** A fetch answering `body` for every URL, counting and remembering the URLs asked. */
function fakeFetch(body: (url: string) => string) {
  const asked: string[] = [];
  const fn = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    await new Promise((r) => setTimeout(r, 5));
    return new Response(body(url));
  }) as typeof fetch;
  return { fn, asked };
}

describe('the cache key', () => {
  const base = { source: MASKS_SOURCE, file: '/a/photo.jpg', size: 1000, mtimeMs: 1700000000000 };

  it('changes with the file’s modification time, size and path, and with the helper’s source', () => {
    const k = masksKey(base);
    assert.equal(masksKey({ ...base }), k);
    assert.notEqual(masksKey({ ...base, mtimeMs: base.mtimeMs + 1 }), k);
    assert.notEqual(masksKey({ ...base, size: 1001 }), k);
    assert.notEqual(masksKey({ ...base, file: '/a/other.jpg' }), k);
    assert.ok(MASKS_SOURCE.startsWith(sourceHash(MASKS_SWIFT_SOURCE)), 'the source in the key is the helper’s');
    assert.notEqual(sourceHash(`${MASKS_SWIFT_SOURCE}\n// changed`), sourceHash(MASKS_SWIFT_SOURCE));
    assert.notEqual(masksKey({ ...base, source: MASKS_SOURCE.replace(sourceHash(MASKS_SWIFT_SOURCE), sourceHash(`${MASKS_SWIFT_SOURCE} `)) }), k);
  });

  it('is what masksFor files a picture’s masks under, and moves when the file is touched', async () => {
    const dir = path.join(scratch, 'kept');
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(scratch, 'picture.jpg');
    await sharp({ create: { width: 8, height: 6, channels: 3, background: '#4080c0' } }).jpeg().toFile(file);
    const key = await keyFor(file, false);
    const png = await sharp({ create: { width: 8, height: 6, channels: 3, background: '#ff0000' } }).png().toBuffer();
    await fs.writeFile(path.join(dir, `${key}.png`), png);
    await fs.writeFile(path.join(dir, `${key}.json`), JSON.stringify({ width: 8, height: 6, sky: 1, people: 0, plants: 0 }));
    const m = await masksFor(file, { cacheDir: dir });
    assert.deepEqual([m.width, m.height, m.sky], [8, 6, 1]);
    assert.ok(m.png.equals(png), 'answered from the kept files');
    assert.notEqual(await keyFor(file, true), key, 'an import’s preview is used as it is, a photo made into one');
    const later = new Date(Date.now() + 5000);
    await fs.utimes(file, later, later);
    assert.notEqual(await keyFor(file, false), key);
  });
});

describe('the model', () => {
  const files = [{ path: 'Data/w.bin', sha256: sha('the right bytes') }];
  let n = 0;
  const root = () => path.join(scratch, `models-${n++}`);

  it('is fetched from the pinned revision and kept when its hash matches', async () => {
    const r = root();
    const { fn, asked } = fakeFetch(() => 'the right bytes');
    const pkg = await ensureModel({ root: r, files, fetch: fn });
    assert.equal(pkg, path.join(r, MODEL.dir, MODEL.package));
    assert.equal(await fs.readFile(path.join(pkg, 'Data/w.bin'), 'utf8'), 'the right bytes');
    assert.deepEqual(asked, [modelUrl('Data/w.bin')]);
    assert.match(asked[0], /^https:\/\/huggingface\.co\/apple\/coreml-detr-semantic-segmentation\/resolve\/7c771f8867a479d1441ac5fb0a8de31feea76bb6\/DETRResnet50SemanticSegmentationF16\.mlpackage\/Data\/w\.bin$/);
  });

  it('refuses a file with the wrong hash and keeps nothing of it', async () => {
    const r = root();
    const { fn } = fakeFetch(() => 'some other bytes');
    await assert.rejects(ensureModel({ root: r, files, fetch: fn }), ModelRefused);
    const dir = path.join(r, MODEL.dir, MODEL.package, 'Data');
    assert.deepEqual(await fs.readdir(dir), [], 'no file and no temp left');
    // Not remembered: asked again, it fetches again.
    const good = fakeFetch(() => 'the right bytes');
    await ensureModel({ root: r, files, fetch: good.fn });
    assert.equal(good.asked.length, 1);
  });

  it('fetches again a file already there with the wrong hash, and drops what was compiled from it', async () => {
    const r = root();
    const pkg = path.join(r, MODEL.dir, MODEL.package);
    const compiled = path.join(r, MODEL.dir, MODEL.package.replace('.mlpackage', '.mlmodelc'));
    await fs.mkdir(path.join(pkg, 'Data'), { recursive: true });
    await fs.mkdir(compiled, { recursive: true });
    await fs.writeFile(path.join(pkg, 'Data/w.bin'), 'cut short');
    assert.equal(await checkModelFile(path.join(pkg, 'Data/w.bin'), files[0].sha256), false);
    const { fn, asked } = fakeFetch(() => 'the right bytes');
    await ensureModel({ root: r, files, fetch: fn });
    assert.equal(asked.length, 1);
    assert.equal(await checkModelFile(path.join(pkg, 'Data/w.bin'), files[0].sha256), true);
    await assert.rejects(fs.access(compiled));
  });

  it('downloads once however many ask, and not at all when it’s there', async () => {
    const r = root();
    const { fn, asked } = fakeFetch(() => 'the right bytes');
    const all = await Promise.all([1, 2, 3, 4].map(() => ensureModel({ root: r, files, fetch: fn })));
    assert.equal(new Set(all).size, 1);
    assert.equal(asked.length, 1);
    await ensureModel({ root: r, files, fetch: fn });
    assert.equal(asked.length, 1);
  });
});

describe('GET /api/recolour/masks', () => {
  const get = (q: string) => GET({ url: new URL(`https://localhost/api/recolour/masks${q}`) } as Parameters<typeof GET>[0]) as Promise<Response>;

  it('asks for a picture, and doesn’t know one that isn’t there', async () => {
    assert.equal((await get('')).status, 400);
    assert.equal((await get('?token=../x')).status, 404);
    assert.equal((await get(`?token=${'0'.repeat(32)}`)).status, 404);
    assert.equal((await get('?id=nope')).status, 404);
    assert.equal((await get('?board=nope')).status, 404);
  });
});

// --- On this Mac: the helper and the model -------------------------------------------

const haveSwift = process.platform === 'darwin' && (await promisify(execFile)('/usr/bin/xcode-select', ['-p']).then(() => true, () => false));
const modelHere = await fs.access(path.join(os.homedir(), 'Library', 'Caches', 'Colour Archive', 'models', MODEL.dir, MODEL.package, 'Data/com.apple.CoreML/weights/weight.bin')).then(() => true, () => false);

describe('masks made on this Mac', { skip: !haveSwift ? 'needs macOS and the Command Line Tools' : !modelHere && 'the model isn’t downloaded here' }, () => {
  it('makes a picture’s masks at its size, and answers the second time from what it kept', { timeout: 10 * 60_000 }, async () => {
    // A blue sky over a grey town with a jagged roofline.
    const w = 640;
    const h = 427;
    const rgb = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const roof = 250 + 30 * Math.abs(((x / 31) % 2) - 1) - (x > 300 && x < 330 ? 120 : 0);
        const t = y / h;
        const c = y < roof ? [60 + 120 * t, 120 + 90 * t, 220 + 30 * t] : [128, 124, 120];
        rgb.set(c.map(Math.round), (y * w + x) * 3);
      }
    }
    const file = path.join(scratch, 'town.jpg');
    await sharp(rgb, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toFile(file);
    const dir = path.join(scratch, 'made');
    const first = await masksFor(file, { preview: true, cacheDir: dir });
    const meta = await sharp(first.png).metadata();
    assert.deepEqual([meta.width, meta.height, meta.channels], [w, h, 3]);
    assert.deepEqual([first.width, first.height], [w, h]);
    for (const v of [first.sky, first.people, first.plants]) assert.ok(v >= 0 && v <= 1);
    const t0 = performance.now();
    const again = await masksFor(file, { preview: true, cacheDir: dir });
    const ms = performance.now() - t0;
    assert.ok(again.png.equals(first.png));
    assert.ok(ms < 100, `kept masks took ${ms.toFixed(0)} ms`);
    assert.equal((await fs.readdir(dir)).length, 2, 'a .png and a .json');
  });
});
