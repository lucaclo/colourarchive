import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import exifReader from 'exif-reader';
import sharp from 'sharp';

// A private data root, set before anything reads paths.ts, and listed before
// and after: an imported photo is preview only and never lands in it (D1).
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-imports-'));
const data = path.join(scratch, 'archive');
const root = path.join(scratch, 'imports');
await fs.mkdir(data, { recursive: true });
process.env.COLOUR_ARCHIVE_DATA = data;
const { CANT_OPEN, IMPORTS_DIR, SWEEP_EVERY_MS, forgetImport, importName, isToken, openImport, saveImport, sweepAll, sweepImports, sweepOnce, sweepRenders } = await import('./imports');
const { RENDER_DIR_PREFIX, recolourJpeg } = await import('./render');
const { makeGrade, parseSwatches } = await import('./grade');
const { bakeTable } = await import('./table');
const { hasFfmpeg } = await import('../motion/ffmpeg');
const { THUMB, fixtureDng } = await import('../raw-fixture');
const { readRequest } = await import('./source');
const { requestRegions } = await import('./preset');
const { regionsJob } = await import('./grade-work');
const { tableFromParts } = await import('./table');
const { POST: importPost } = await import('../../pages/api/recolour/import');
const { POST: forgetPost } = await import('../../pages/api/recolour/forget');
const { GET: sourceGet } = await import('../../pages/api/recolour/source');

const listAll = async (dir: string): Promise<string[]> =>
  (await fs.readdir(dir, { recursive: true })).map(String).sort();
const dataBefore = await listAll(data);

after(async () => {
  assert.deepEqual(await listAll(data), dataBefore, 'nothing written to the data folder');
  await fs.rm(scratch, { recursive: true, force: true });
});

const jpeg = () => sharp({ create: { width: 300, height: 200, channels: 3, background: '#c63' } })
  .withExif({ IFD0: { Make: 'SONY' } })
  .withMetadata({ orientation: 6 })
  .jpeg()
  .toBuffer();

const sips = await promisify(execFile)('sips', ['--version']).then(() => true, () => false);
const ffmpeg = await hasFfmpeg();
/** The Mac app's PATH when opened from Finder: no Homebrew, so no LibRaw, and RAWs go to sips. */
const FINDER_PATH = '/usr/bin:/bin:/usr/sbin:/sbin';
const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
const exists = (p: string) => fs.access(p).then(() => true, () => false);

describe('recolour: imports', () => {
  it('keeps a photo in the temp folder and gives it back by its token', async () => {
    const saved = await saveImport(await jpeg(), 'DSC01234.JPG', root);
    assert.ok(isToken(saved.token));
    assert.deepEqual({ name: saved.name, width: saved.width, height: saved.height }, { name: 'DSC01234', width: 200, height: 300 });
    assert.deepEqual((await fs.readdir(path.join(root, saved.token))).sort(), ['meta.json', 'photo.jpeg', 'preview.jpg']);
    const files = (await openImport(saved.token, root))!;
    assert.equal(files.photo, path.join(root, saved.token, 'photo.jpeg'));
    assert.equal(files.exif, undefined, 'its own Exif, in the file');
    const preview = await sharp(files.preview).metadata();
    assert.deepEqual([preview.format, preview.width, preview.height, preview.exif], ['jpeg', 200, 300, undefined]);
  });

  it('is gone once forgotten, and forgetting again is fine', async () => {
    const { token } = await saveImport(await jpeg(), 'a.jpg', root);
    await forgetImport(token, root);
    await assert.rejects(fs.access(path.join(root, token)));
    assert.equal(await openImport(token, root), null);
    await forgetImport(token, root);
  });

  it('sweeps only imports older than two hours', async () => {
    const old = await saveImport(await jpeg(), 'old.jpg', root);
    const fresh = await saveImport(await jpeg(), 'fresh.jpg', root);
    const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000);
    await fs.utimes(path.join(root, old.token), hoursAgo(3), hoursAgo(3));
    await fs.utimes(path.join(root, fresh.token), hoursAgo(1), hoursAgo(1));
    await fs.mkdir(path.join(root, 'not-a-token'), { recursive: true });
    await fs.utimes(path.join(root, 'not-a-token'), hoursAgo(5), hoursAgo(5));
    assert.deepEqual(await sweepImports(root), [old.token]);
    assert.equal(await openImport(old.token, root), null);
    assert.ok(await openImport(fresh.token, root));
    await fs.access(path.join(root, 'not-a-token'));
  });

  it('sweeps when an import is made', async () => {
    const old = await saveImport(await jpeg(), 'old.jpg', root);
    await fs.utimes(path.join(root, old.token), new Date(Date.now() - 3 * 3600_000), new Date(Date.now() - 3 * 3600_000));
    await saveImport(await jpeg(), 'new.jpg', root);
    assert.equal(await openImport(old.token, root), null);
  });

  it('sweeps the Image’s scratch folders older than two hours, and nothing else', async () => {
    const tmp = await fs.mkdtemp(path.join(scratch, 'tmp-'));
    const old = path.basename(await fs.mkdtemp(path.join(tmp, RENDER_DIR_PREFIX)));
    await fs.writeFile(path.join(tmp, old, 'in.rgb'), Buffer.alloc(64));
    const fresh = path.basename(await fs.mkdtemp(path.join(tmp, RENDER_DIR_PREFIX)));
    const others = ['colour-archive-recolour', `${RENDER_DIR_PREFIX}`, `${RENDER_DIR_PREFIX}abc`, `${RENDER_DIR_PREFIX}abcdefg`, `${RENDER_DIR_PREFIX}ab.def`, 'colour-archive-recolour-abcdef', 'other-abcdef'];
    for (const name of others) await fs.mkdir(path.join(tmp, name));
    const file = `${RENDER_DIR_PREFIX}file01`;
    await fs.writeFile(path.join(tmp, file), 'a file, not a folder');
    // A link named like one, to a folder elsewhere: neither goes.
    const outside = await fs.mkdtemp(path.join(scratch, 'outside-'));
    const link = `${RENDER_DIR_PREFIX}link01`;
    await fs.symlink(outside, path.join(tmp, link));
    for (const name of [old, ...others, file]) await fs.utimes(path.join(tmp, name), hoursAgo(3), hoursAgo(3));
    await fs.lutimes(path.join(tmp, link), hoursAgo(3), hoursAgo(3));
    await fs.utimes(outside, hoursAgo(3), hoursAgo(3));
    await fs.utimes(path.join(tmp, fresh), hoursAgo(1), hoursAgo(1));
    assert.deepEqual(await sweepRenders(tmp), [old]);
    assert.deepEqual((await fs.readdir(tmp)).sort(), [fresh, ...others, file, link].sort());
    await fs.access(outside);
  });

  it('sweeps imports and scratch folders in one go', async () => {
    const tmp = await fs.mkdtemp(path.join(scratch, 'tmp-'));
    const imports = path.join(tmp, 'colour-archive-recolour');
    const imp = await saveImport(await jpeg(), 'old.jpg', imports);
    const render = await fs.mkdtemp(path.join(tmp, RENDER_DIR_PREFIX));
    await fs.utimes(path.join(imports, imp.token), hoursAgo(3), hoursAgo(3));
    await fs.utimes(render, hoursAgo(3), hoursAgo(3));
    await sweepAll(imports, tmp);
    assert.equal(await openImport(imp.token, imports), null);
    assert.equal(await exists(render), false);
    assert.deepEqual(await fs.readdir(tmp), ['colour-archive-recolour']);
  });

  // The first sweepOnce in this process (the route tests below make the next),
  // so its timer is the mocked one.
  it('sweeps every ten minutes after the first request', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    await sweepOnce();
    const left = path.join(IMPORTS_DIR, randomBytes(16).toString('hex'));
    await fs.mkdir(left, { recursive: true });
    await fs.utimes(left, hoursAgo(3), hoursAgo(3));
    t.mock.timers.tick(SWEEP_EVERY_MS - 1);
    await delay(50);
    assert.ok(await exists(left), 'not yet');
    t.mock.timers.tick(1);
    for (let i = 0; i < 100 && (await exists(left)); i++) await delay(20);
    assert.equal(await exists(left), false, 'swept at ten minutes');
  });

  it('never keeps the process alive with its timer', async () => {
    const script = `const { sweepOnce } = await import(${JSON.stringify(new URL('./imports.ts', import.meta.url).href)}); await sweepOnce();`;
    // A timer that held the process would hold it ten minutes: killed at 30 s, a fail.
    await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      env: { ...process.env, COLOUR_ARCHIVE_DATA: data },
      timeout: 30_000,
    });
  });

  it('refuses a token that isn’t 32 hex characters', async () => {
    for (const bad of ['../x', '../../etc', 'a'.repeat(31), 'a'.repeat(33), 'A'.repeat(32), `${'a'.repeat(31)}/`, '', 42, null]) {
      assert.equal(isToken(bad), false, String(bad));
    }
    assert.equal(await openImport('../x', root), null);
    await assert.rejects(forgetImport('../x', root));
    assert.deepEqual(readRequest({ token: 'a'.repeat(31), swatches: '#336699:1', strength: 1 }), { error: 'Not an import' });
  });

  it('refuses what isn’t a picture: “Can’t open this file”', async () => {
    for (const [bytes, name] of [
      [Buffer.from('just some words\n'), 'notes.txt'],
      [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), 'shape.svg'],
      [Buffer.from('not a picture at all\n'), 'DSC01234.ARW'],
    ] as const) {
      await assert.rejects(saveImport(bytes, name, root), (err: Error & { status?: number }) => err.message === CANT_OPEN && err.status === 415, name);
    }
    assert.equal(CANT_OPEN, 'Can’t open this file');
  });

  it('opens a HEIC through sips, keeping its Exif beside it', { skip: !sips && 'sips not found' }, async () => {
    const dir = await fs.mkdtemp(path.join(scratch, 'heic-'));
    await fs.writeFile(path.join(dir, 'in.jpg'), await jpeg());
    await promisify(execFile)('sips', ['-s', 'format', 'heic', path.join(dir, 'in.jpg'), '--out', path.join(dir, 'IMG_0001.HEIC')]);
    const saved = await saveImport(await fs.readFile(path.join(dir, 'IMG_0001.HEIC')), 'IMG_0001.HEIC', root);
    assert.deepEqual({ name: saved.name, width: saved.width, height: saved.height }, { name: 'IMG_0001', width: 200, height: 300 });
    const files = (await openImport(saved.token, root))!;
    assert.equal(path.basename(files.photo), 'photo.tiff');
    assert.ok(files.exif && files.exif.includes(Buffer.from('SONY')), 'the HEIC’s Exif');
    const preview = await sharp(files.preview).metadata();
    assert.deepEqual([preview.width, preview.height], [200, 300]);
  });

  it('decodes a RAW at full size, even one named .jpeg, not its 160 px thumbnail', { skip: !sips && 'sips not found' }, async () => {
    // The GR IV's DNG came named "….jpeg": sharp read its thumbnail and the preview was 160 × 120.
    const dng = fixtureDng(600, 400);
    assert.deepEqual(await sharp(dng).metadata().then((m) => [m.format, m.width, m.height]), ['tiff', THUMB.width, THUMB.height], 'what sharp alone reads');
    for (const name of ['1797971102000_R0002464.jpeg', 'R0002464.DNG']) {
      const saved = await saveImport(dng, name, root);
      assert.deepEqual({ width: saved.width, height: saved.height }, { width: 600, height: 400 }, name);
      assert.deepEqual((await fs.readdir(path.join(root, saved.token))).sort().filter((f) => f !== 'exif.bin'), ['meta.json', 'photo.tiff', 'preview.jpg'], 'the RAW itself not kept');
      const files = (await openImport(saved.token, root))!;
      assert.ok(files.exif?.includes(Buffer.from('Colour Archive')), 'the RAW’s Exif, through sips');
      const preview = sharp(files.preview);
      const m = await preview.metadata();
      assert.deepEqual([m.format, m.width, m.height], ['jpeg', 600, 400], name);
      const { channels } = await preview.stats();
      assert.ok(channels[0].mean > 20, `the photo, not the black thumbnail (${channels[0].mean})`);
    }
  });

  it('decodes it with sips alone too, as the Mac app does (no Homebrew on its PATH)', { skip: !sips && 'sips not found' }, async () => {
    const at = (p: string) => JSON.stringify(new URL(p, import.meta.url).href);
    const code = `const { saveImport } = await import(${at('./imports.ts')});
      const { fixtureDng } = await import(${at('../raw-fixture.ts')});
      const s = await saveImport(fixtureDng(600, 400), '1797971102000_R0002464.jpeg', ${JSON.stringify(root)});
      console.log(JSON.stringify([s.width, s.height]));`;
    const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], {
      cwd: fileURLToPath(new URL('../../..', import.meta.url)),
      env: { ...process.env, PATH: FINDER_PATH, COLOUR_ARCHIVE_DATA: data },
      timeout: 120_000,
    });
    assert.deepEqual(JSON.parse(stdout.trim().split('\n').at(-1)!), [600, 400], 'the photo, not the thumbnail');
  });

  it('keeps a TIFF’s Exif, which sharp doesn’t read, for the Image', { skip: (!sips && 'sips not found') || (!ffmpeg && 'ffmpeg not found') }, async () => {
    const dir = await fs.mkdtemp(path.join(scratch, 'tiff-'));
    const camera = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#c63' } })
      .withExif({ IFD0: { Make: 'SONY', Model: 'ILCE-7CM2' }, IFD2: { LensModel: 'FE 35mm F1.4 GM', DateTimeOriginal: '2026:10:01 18:30:00' } })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    await fs.writeFile(path.join(dir, 'in.jpg'), camera);
    await promisify(execFile)('sips', ['-s', 'format', 'tiff', path.join(dir, 'in.jpg'), '--out', path.join(dir, 'DSC01234.tif')]);
    const tiff = await fs.readFile(path.join(dir, 'DSC01234.tif'));
    const own = await sharp(tiff).metadata();
    assert.deepEqual([own.format, own.exif], ['tiff', undefined], 'sharp reads no Exif from the TIFF');

    const saved = await saveImport(tiff, 'DSC01234.tif', root);
    assert.deepEqual({ name: saved.name, width: saved.width, height: saved.height }, { name: 'DSC01234', width: 200, height: 300 });
    assert.deepEqual((await fs.readdir(path.join(root, saved.token))).sort(), ['exif.bin', 'meta.json', 'photo.tiff', 'preview.jpg']);
    const files = (await openImport(saved.token, root))!;
    assert.ok(files.exif && files.exif.includes(Buffer.from('SONY')), 'the TIFF’s Exif');

    const out = await recolourJpeg(files.photo, bakeTable(makeGrade(parseSwatches('#1f6f8b:0.4,#e0a060:0.3,#808080:0.3')), 1), { exif: files.exif });
    const m = await sharp(out).metadata();
    assert.deepEqual([m.width, m.height, m.orientation], [200, 300, 1], 'upright');
    const exif = exifReader(m.exif!);
    assert.deepEqual([exif.Image?.Make, exif.Image?.Model, exif.Image?.Software, exif.Image?.Orientation], ['SONY', 'ILCE-7CM2', 'Colour Archive', 1]);
    assert.equal(exif.Photo?.LensModel, 'FE 35mm F1.4 GM');
    assert.equal(exif.Photo?.DateTimeOriginal?.toISOString(), '2026-10-01T18:30:00.000Z');
    assert.deepEqual([exif.Photo?.PixelXDimension, exif.Photo?.PixelYDimension], [200, 300]);
  });

  it('names it by the file’s base name, without its extension', () => {
    assert.equal(importName('IMG_0001.HEIC'), 'IMG_0001');
    assert.equal(importName('my.trip.photo.jpg'), 'my.trip.photo');
    assert.equal(importName('C:\\fakepath\\shot.png'), 'shot');
    assert.equal(importName('.jpg'), '.jpg');
    assert.equal(importName('\u0000.png'), 'Photo');
  });
});

describe('recolour: the import and forget routes', () => {
  it('import → source → forget, in the Mac’s temp folder only', async () => {
    const form = new FormData();
    form.append('file', new File([new Uint8Array(await jpeg())], 'DSC09999.jpg', { type: 'image/jpeg' }));
    const res = await importPost({ request: new Request('https://localhost/api/recolour/import', { method: 'POST', body: form }) } as never);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual({ ...body, token: isToken(body.token) }, { ok: true, token: true, name: 'DSC09999', width: 200, height: 300 });
    assert.ok((await fs.readdir(IMPORTS_DIR)).includes(body.token), 'under <tmp>/colour-archive-recolour');

    const url = (q: string) => new URL(`https://localhost/api/recolour/source?${q}`);
    const shown = await sourceGet({ url: url(`token=${body.token}`) } as never);
    assert.deepEqual([shown.status, shown.headers.get('content-type'), shown.headers.get('cache-control')], [200, 'image/jpeg', 'no-store']);
    assert.equal((await sourceGet({ url: url('token=../x') } as never)).status, 404);
    assert.equal((await sourceGet({ url: url(`token=${'0'.repeat(32)}`) } as never)).status, 404);

    // As navigator.sendBeacon sends it: a Blob of type application/json.
    const beacon = new Blob([JSON.stringify({ token: body.token })], { type: 'application/json' });
    const gone = await forgetPost({ request: new Request('https://localhost/api/recolour/forget', { method: 'POST', body: beacon }) } as never);
    assert.deepEqual([gone.status, await gone.json()], [200, { ok: true }]);
    await assert.rejects(fs.access(path.join(IMPORTS_DIR, body.token)));
    const again = await forgetPost({ request: new Request('https://localhost/api/recolour/forget', { method: 'POST', body: JSON.stringify({ token: body.token }) }) } as never);
    assert.equal(again.status, 200, 'already gone is fine');
    const bad = await forgetPost({ request: new Request('https://localhost/api/recolour/forget', { method: 'POST', body: JSON.stringify({ token: '../x' }) }) } as never);
    assert.equal(bad.status, 400);
  });

  it('answers 413 for a body over the cap, before reading it', async () => {
    let read = false;
    const request = {
      headers: new Headers({ 'content-length': String(250_000_000 + 1_000_000) }),
      formData: async () => { read = true; return new FormData(); },
    };
    const res = await importPost({ request } as never);
    assert.deepEqual([res.status, await res.json(), read], [413, { ok: false, error: 'Too big: over 250 MB' }, false]);
  });

  it('answers 415 “Can’t open this file” for a text file', async () => {
    const form = new FormData();
    form.append('file', new File(['not a picture'], 'notes.txt', { type: 'text/plain' }));
    const res = await importPost({ request: new Request('https://localhost/api/recolour/import', { method: 'POST', body: form }) } as never);
    assert.deepEqual([res.status, await res.json()], [415, { ok: false, error: 'Can’t open this file' }]);
  });
});

describe('recolour: the Image and Preset body', () => {
  const swatches = '#1f6f8b:0.4,#e0a060:0.3,#808080:0.3';
  it('takes an id or a token, the bar’s swatches and a strength, clamped', () => {
    const r = readRequest({ id: 'e12418f8f98a750a', swatches, strength: 1.7 });
    assert.ok(!('error' in r));
    assert.deepEqual(r.ref, { id: 'e12418f8f98a750a' });
    assert.equal(r.swatches.length, 3);
    assert.equal(r.strength, 1);
    const t = readRequest({ token: 'ab'.repeat(16), swatches, strength: -2 });
    assert.ok(!('error' in t));
    assert.deepEqual([t.ref, t.strength], [{ token: 'ab'.repeat(16) }, 0]);
    const s = readRequest({ id: 'x', swatches, strength: '0.5' });
    assert.ok(!('error' in s) && s.strength === 0.5);
  });
  it('keeps the preview’s bias only when it is one finite number per swatch', () => {
    const ok = readRequest({ id: 'x', swatches, strength: 1, bias: [0.5, -1.25, 2] });
    assert.ok(!('error' in ok));
    assert.deepEqual(ok.bias, [0.5, -1.25, 2]);
    for (const bias of [[1, 2], [1, 2, 'x'], [1, 2, Infinity], [1, 2, 1e9], 'nope', null]) {
      const r = readRequest({ id: 'x', swatches, strength: 1, bias });
      assert.ok(!('error' in r) && !('bias' in r), `${JSON.stringify(bias)}`);
    }
  });
  it('keeps the preview’s light map only when it is 65 numbers from 0 to 1, in order', () => {
    const even = Array.from({ length: 65 }, (_, k) => k / 64);
    const ok = readRequest({ id: 'x', swatches, strength: 1, light: even });
    assert.ok(!('error' in ok));
    assert.deepEqual(ok.light, even);
    const back = [...even];
    back[10] = 0.01;
    const flat = even.map(() => 0.5);
    for (const light of [even.slice(1), [...even.slice(0, 64), 1.2], [...even.slice(0, 64), NaN], [...even.slice(0, 64), 0.9], flat, back, even.map(String), 'nope']) {
      const r = readRequest({ id: 'x', swatches, strength: 1, light });
      assert.ok(!('error' in r) && !('light' in r), `${JSON.stringify(light).slice(0, 40)}`);
    }
  });
  it('keeps the preview’s group centres only when they are two small finite numbers per swatch', () => {
    const centres = [0.01, -0.02, 0.05, 0.03, -0.1, 0.2];
    const ok = readRequest({ id: 'x', swatches, strength: 1, centres });
    assert.ok(!('error' in ok));
    assert.deepEqual(ok.centres, centres);
    // None at all: the preview made none.
    const none = readRequest({ id: 'x', swatches, strength: 1, centres: [] });
    assert.ok(!('error' in none));
    assert.deepEqual(none.centres, []);
    for (const bad of [centres.slice(1), [...centres.slice(0, 5), 'x'], [...centres.slice(0, 5), NaN], [...centres.slice(0, 5), 2], 'nope', null]) {
      const r = readRequest({ id: 'x', swatches, strength: 1, centres: bad });
      assert.ok(!('error' in r) && !('centres' in r), `${JSON.stringify(bad)}`);
    }
  });
  describe('with regions (the Image with masks)', () => {
    const even = Array.from({ length: 65 }, (_, k) => k / 64);
    const numbers = (n: number) => ({ bias: Array.from({ length: n }, (_, j) => j * 0.1), light: even, centres: Array.from({ length: n * 2 }, () => 0.01) });
    const sky = { ...numbers(2), swatches: '#ff8844:0.6,#ffeecc:0.4', soft: false };
    it('keeps the three grades’ numbers, the sky’s with its own colours', () => {
      const r = readRequest({ id: 'x', swatches, strength: 1, regions: { rest: numbers(3), people: numbers(3), sky } });
      assert.ok(!('error' in r) && r.regions);
      assert.deepEqual(r.regions, { rest: numbers(3), people: numbers(3), sky });
      const none = readRequest({ id: 'x', swatches, strength: 1, regions: { rest: numbers(3), people: { ...numbers(3), centres: [] }, sky: null } });
      assert.ok(!('error' in none) && none.regions?.sky === null && none.regions.people.centres.length === 0);
      const absent = readRequest({ id: 'x', swatches, strength: 1, regions: null });
      assert.ok(!('error' in absent) && !('regions' in absent));
    });
    it('refuses regions whose numbers don’t fit, with a reason', () => {
      const bad: [unknown, string][] = [
        ['all', 'Regions must be rest, people and sky'],
        [[1, 2, 3], 'Regions must be rest, people and sky'],
        [{ rest: numbers(3), people: numbers(3) }, 'Regions must be rest, people and sky'],
        [{ rest: numbers(2), people: numbers(3), sky: null }, 'The rest’s numbers don’t fit'],
        [{ rest: numbers(3), people: { ...numbers(3), light: even.slice(1) }, sky: null }, 'The people’s numbers don’t fit'],
        [{ rest: numbers(3), people: { ...numbers(3), bias: [0, 1, NaN] }, sky: null }, 'The people’s numbers don’t fit'],
        [{ rest: numbers(3), people: numbers(3), sky: { ...sky, swatches: 'blue' } }, 'No sky colours'],
        [{ rest: numbers(3), people: numbers(3), sky: { ...sky, soft: 'yes' } }, 'Sky’s soft must be true or false'],
        [{ rest: numbers(3), people: numbers(3), sky: { ...sky, bias: [0, 1, 2] } }, 'The sky’s numbers don’t fit'],
        [{ rest: numbers(3), people: numbers(3), sky: { ...sky, centres: [2, 0, 0, 0] } }, 'The sky’s numbers don’t fit'],
      ];
      for (const [regions, error] of bad) assert.deepEqual(readRequest({ id: 'x', swatches, strength: 1, regions }), { error }, JSON.stringify(regions).slice(0, 60));
    });
    it('rebuilds on the Mac the very tables the preview baked, from the worker’s numbers sent as JSON', () => {
      const palette = parseSwatches(swatches);
      const w = 40, h = 30, n = w * h;
      const sample = new Float32Array(n * 3);
      const skyM = new Float32Array(n), peopleM = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const y = Math.floor(i / w), x = i % w;
        if (y < 10) { sample.set([0.3 + x / 100, 0.55, 0.9], i * 3); skyM[i] = 1; }
        else if (x > 22 && y > 18) { sample.set([0.85, 0.62, 0.5], i * 3); peopleM[i] = 1; }
        else sample.set([0.2 + x / 60, 0.5, 0.4 - y / 100], i * 3);
      }
      for (const boardSky of [[{ L: 0.72, C: 0.12, H: 60, share: 0.6 }, { L: 0.86, C: 0.05, H: 85, share: 0.4 }], []]) {
        const job = regionsJob({ palette, params: { ownLight: 1 }, sample, sky: skyM, people: peopleM, boardSky, size: 17 });
        assert.ok(job.sky);
        const of = (g: { bias: Float64Array; light: Float64Array; centres: Float64Array }) => ({ bias: Array.from(g.bias), light: Array.from(g.light), centres: Array.from(g.centres) });
        const body = JSON.parse(JSON.stringify({
          id: 'x', swatches, strength: 0.7, ownLight: true,
          regions: { rest: of(job.rest.grade), people: of(job.people.grade), sky: { ...of(job.sky.grade), swatches: job.skySwatches, soft: job.soft } },
        }));
        const req = readRequest(body);
        assert.ok(!('error' in req) && req.regions);
        const mac = requestRegions({ ...req, regions: req.regions });
        for (const k of ['rest', 'people', 'sky'] as const) {
          const want = tableFromParts(job[k]!.parts, 17, 0.7).data;
          const got = bakeTable(mac[k]!, 0.7, 17).data;
          assert.ok(Buffer.from(got.buffer).equals(Buffer.from(want.buffer)), `${k} (${boardSky.length ? 'board sky' : 'soft'}): the same table to the bit`);
        }
      }
    });
  });
  it('refuses no colours, no strength and no photo', () => {
    assert.ok('error' in readRequest({ id: 'x', swatches: 'teal', strength: 1 }));
    assert.ok('error' in readRequest({ id: 'x', swatches: '', strength: 1 }));
    assert.ok('error' in readRequest({ id: 'x', swatches, strength: 'lots' }));
    assert.ok('error' in readRequest({ id: 'x', swatches }));
    assert.ok('error' in readRequest({ id: 'x', swatches, strength: null }));
    assert.ok('error' in readRequest({ swatches, strength: 1 }));
    assert.ok('error' in readRequest(null));
  });
});
