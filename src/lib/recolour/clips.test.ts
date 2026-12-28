import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { after, describe, it } from 'node:test';
import sharp from 'sharp';

// Clips imported for Recolour (#228). A private data root, set before anything
// reads paths.ts, and listed before and after: a clip is preview only and
// never lands in it (D1). The clips are made here with ffmpeg; Sony's XML is
// appended as a top-level `free` box, where a camera writes its own.

const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'recolour-clips-'));
const data = path.join(scratch, 'archive');
const made = path.join(scratch, 'clips');
await fs.mkdir(data, { recursive: true });
await fs.mkdir(made, { recursive: true });
process.env.COLOUR_ARCHIVE_DATA = data;
const { CANT_OPEN_CLIP, ClipRefused, clipFrame, openClip, saveClip } = await import('./clips');
const { IMPORTS_DIR, forgetImport, isToken, openImport, sweepImports } = await import('./imports');
const { srgbEncode } = await import('./grade');
const { ffmpeg, hasFfmpeg, locate } = await import('../motion/ffmpeg');
const { POST: clipPost } = await import('../../pages/api/recolour/clip');
const { POST: forgetPost } = await import('../../pages/api/recolour/forget');
const { GET: sourceGet } = await import('../../pages/api/recolour/source');
const { POST: imagePost } = await import('../../pages/api/recolour/image');

const FFMPEG = await hasFfmpeg();

const listAll = async (dir: string): Promise<string[]> =>
  (await fs.readdir(dir, { recursive: true })).map(String).sort();
const dataBefore = await listAll(data);

after(async () => {
  assert.deepEqual(await listAll(data), dataBefore, 'nothing written to the data folder');
  await fs.rm(scratch, { recursive: true, force: true });
});

let roots = 0;
/** A fresh imports root of its own, so a test can see exactly what's left in it. */
const freshRoot = () => path.join(scratch, `root-${roots++}`);
const bodyOf = (file: string) => Readable.toWeb(createReadStream(file)) as unknown as ReadableStream<Uint8Array>;
const tokensIn = async (root: string) => (await fs.readdir(root).catch(() => [] as string[])).filter(isToken);

const sonyXml = (gamma: string, primaries: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><NonRealTimeMeta><AcquisitionRecord><Group name="CameraUnitMetadataSet">`
  + `<Item name="CaptureGammaEquation" value="${gamma}"/><Item name="CaptureColorPrimaries" value="${primaries}"/>`
  + `<Item name="CodingEquations" value="rec709"/></Group></AcquisitionRecord></NonRealTimeMeta>`;

/** Sony's XML as a top-level MP4 `free` box at the end of the file. */
async function appendXml(file: string, xml: string): Promise<void> {
  const payload = Buffer.from(xml, 'utf8');
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + payload.length, 0);
  head.write('free', 4, 'latin1');
  await fs.appendFile(file, Buffer.concat([head, payload]));
}

/** As a Sony camera writes it: H.264 10-bit 4:2:2, full range, a keyframe every 12 frames. */
const RGB_TO_SONY = 'scale=out_color_matrix=bt709:out_range=pc,format=yuv422p10le,setparams=range=pc';
const SONY_CODEC = ['-c:v', 'libx264', '-pix_fmt', 'yuv422p10le', '-color_range', 'pc', '-g', '12', '-sc_threshold', '0'];

async function sonyClip(name: string, size: string, duration: number, gamma: string, primaries: string): Promise<string> {
  const file = path.join(made, name);
  await ffmpeg(['-f', 'lavfi', '-i', `testsrc2=size=${size}:rate=25:duration=${duration}`, '-vf', RGB_TO_SONY, ...SONY_CODEC, file]);
  await appendXml(file, sonyXml(gamma, primaries));
  return file;
}

/** A flat S-Log3 grey at 10-bit code 420 (18% grey), from rgb48le frames piped in. */
async function greyClip(): Promise<string> {
  const file = path.join(made, 'grey.mp4');
  const [w, h, frames] = [320, 180, 25];
  const frame = Buffer.alloc(w * h * 6);
  const code = Math.round((420 / 1023) * 65535);
  for (let i = 0; i < frame.length; i += 2) frame.writeUInt16LE(code, i);
  const child = spawn(locate('ffmpeg'), [
    '-hide_banner', '-nostdin', '-v', 'error', '-y',
    '-f', 'rawvideo', '-pix_fmt', 'rgb48le', '-s', `${w}x${h}`, '-r', '25', '-i', 'pipe:0',
    '-vf', RGB_TO_SONY, ...SONY_CODEC, file,
  ], { stdio: ['pipe', 'ignore', 'inherit'] });
  const done = new Promise<number | null>((resolve, reject) => {
    child.on('error', reject);
    child.on('close', resolve);
  });
  for (let i = 0; i < frames; i++) {
    if (!child.stdin.write(frame)) await new Promise((r) => child.stdin.once('drain', r));
  }
  child.stdin.end();
  assert.equal(await done, 0, 'ffmpeg made the grey clip');
  await appendXml(file, sonyXml('s-log3-cine', 's-gamut3-cine'));
  return file;
}

describe('recolour: clips', { skip: !FFMPEG && 'no ffmpeg' }, () => {
  it('keeps only a Sony clip’s frames, read as S-Log3 Cine', async () => {
    const root = freshRoot();
    const file = await sonyClip('C0001.MP4', '640x360', 3, 's-log3-cine', 's-gamut3-cine');
    const clip = await saveClip(bodyOf(file), 'C0001.MP4', root);
    assert.ok(isToken(clip.token));
    assert.deepEqual([clip.name, clip.footage, clip.gamut, clip.width, clip.height], ['C0001', 'slog3', 'cine', 640, 360]);
    assert.ok(Math.abs(clip.duration - 3) < 0.1, `duration ${clip.duration}`);
    assert.ok(clip.times.length >= 6 && clip.times.length <= 7, `${clip.times.length} times`);
    assert.ok(clip.times[0] < 0.05, `first at ${clip.times[0]}`);
    for (let i = 1; i < clip.times.length; i++) assert.ok(clip.times[i] > clip.times[i - 1], 'ascending');

    const dir = path.join(root, clip.token);
    const files = (await fs.readdir(dir)).sort();
    assert.deepEqual(files, ['clip.json', ...clip.times.map((_, k) => `frame-${k}.jpg`)].sort(), 'no upload left');
    for (let k = 0; k < clip.times.length; k++) {
      const m = await sharp(path.join(dir, `frame-${k}.jpg`)).metadata();
      assert.deepEqual([m.format, m.width, m.height, m.exif, m.icc], ['jpeg', 640, 360, undefined, undefined]);
    }
    assert.equal((await fs.stat(dir)).mode & 0o777, 0o700);

    assert.ok(clip.sample.length > 0 && clip.sample.length % 3 === 0 && clip.sample.length <= 4096 * 3, `${clip.sample.length} numbers`);
    assert.ok(clip.sample.every((v) => typeof v === 'number' && v >= 0 && v <= 1));

    const { token: _token, sample: _sample, ...meta } = clip;
    assert.deepEqual(JSON.parse(await fs.readFile(path.join(dir, 'clip.json'), 'utf8')), meta);
  });

  it('shows an S-Log3 18% grey as the LUT does', async () => {
    const root = freshRoot();
    const clip = await saveClip(bodyOf(await greyClip()), 'grey.mp4', root);
    assert.deepEqual([clip.footage, clip.gamut], ['slog3', 'cine']);
    const want = Math.round(srgbEncode(0.18) * 255);
    assert.equal(want, 118);
    const { data } = await sharp(path.join(root, clip.token, 'frame-0.jpg')).raw().toBuffer({ resolveWithObject: true });
    let worst = 0;
    for (const v of data) worst = Math.max(worst, Math.abs(v - want));
    assert.ok(worst <= 3, `worst ${worst} from ${want}`);
    for (const v of clip.sample) assert.ok(Math.abs(v * 255 - want) <= 3, `sample ${v}`);
  });

  it('reads a plain SDR clip as Rec.709', async () => {
    const file = path.join(made, 'sdr.mp4');
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=1',
      '-vf', 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', file]);
    const clip = await saveClip(bodyOf(file), 'sdr.mp4', freshRoot());
    assert.equal(clip.footage, 'rec709');
    assert.deepEqual([clip.width, clip.height], [320, 180]);
  });

  it('reads S-Gamut3 from Sony’s XML', async () => {
    const file = await sonyClip('C0002.MP4', '320x180', 1, 's-log3', 's-gamut3');
    const clip = await saveClip(bodyOf(file), 'C0002.MP4', freshRoot());
    assert.deepEqual([clip.footage, clip.gamut], ['slog3', 'sgamut3']);
  });

  it('refuses HDR10, what isn’t a clip and what is too big, and leaves nothing behind', async () => {
    const pq = path.join(made, 'pq.mp4');
    await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=1',
      '-vf', 'setparams=color_trc=smpte2084:color_primaries=bt2020:colorspace=bt2020nc',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p10le', '-color_trc', 'smpte2084', '-color_primaries', 'bt2020', '-colorspace', 'bt2020nc', pq]);
    const text = path.join(made, 'notes.mp4');
    await fs.writeFile(text, 'not a clip');
    const small = await sonyClip('C0003.MP4', '320x180', 1, 's-log3-cine', 's-gamut3-cine');

    const refused = async (file: string, limit: number | undefined, status: number, message: string) => {
      const root = freshRoot();
      await assert.rejects(saveClip(bodyOf(file), path.basename(file), root, limit), (err: unknown) => {
        assert.ok(err instanceof ClipRefused);
        assert.deepEqual([err.status, err.message], [status, message]);
        return true;
      });
      assert.deepEqual(await fs.readdir(root).catch(() => []), [], `nothing left for ${path.basename(file)}`);
    };
    await refused(pq, undefined, 415, 'HDR10 clips aren’t supported yet');
    await refused(text, undefined, 415, CANT_OPEN_CLIP);
    await refused(small, 1000, 413, 'Too large');
  });

  it('is a clip, not a photo: its frames by number, forgotten and swept as an import', async () => {
    const root = freshRoot();
    const file = await sonyClip('C0004.MP4', '320x180', 1, 's-log3-cine', 's-gamut3-cine');
    const clip = await saveClip(bodyOf(file), 'C0004.MP4', root);
    const dir = path.join(root, clip.token);

    assert.equal(await openImport(clip.token, root), null, 'no photo for Image or Preset');
    const { token: _token, sample: _sample, ...meta } = clip;
    assert.deepEqual(await openClip(clip.token, root), meta);
    assert.equal(await openClip('../x', root), null);
    assert.equal(await clipFrame(clip.token, 0, root), path.join(dir, 'frame-0.jpg'));
    const last = clip.times.length - 1;
    assert.equal(await clipFrame(clip.token, last, root), path.join(dir, `frame-${last}.jpg`));
    for (const k of [-1, clip.times.length, 0.5, Number.NaN]) assert.equal(await clipFrame(clip.token, k, root), null, `frame ${k}`);

    // Opening it renews its time, so the sweep counts from last use.
    const past = new Date(Date.now() - 3 * 3600_000);
    await fs.utimes(dir, past, past);
    await openClip(clip.token, root);
    assert.deepEqual(await sweepImports(root), [], 'opened just now');
    assert.deepEqual(await sweepImports(root, Date.now() + 3 * 3600_000), [clip.token], 'swept three hours on');
    assert.deepEqual(await tokensIn(root), []);

    const again = await saveClip(bodyOf(file), 'C0004.MP4', root);
    await forgetImport(again.token, root);
    assert.deepEqual(await tokensIn(root), [], 'forgotten');
    assert.equal(await openClip(again.token, root), null);
  });

  it('comes in through /api/recolour/clip, answers its frames from source, and goes by forget', async () => {
    const file = await sonyClip('C0005.MP4', '320x180', 1, 's-log3-cine', 's-gamut3-cine');
    const bytes = await fs.readFile(file);
    const res = await clipPost({
      request: new Request('https://localhost/api/recolour/clip', {
        method: 'POST', body: bytes, headers: { 'x-file-name': encodeURIComponent('My clip é.MP4') },
      }),
    } as never);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual([body.ok, isToken(body.token), body.name, body.footage, body.gamut], [true, true, 'My clip é', 'slog3', 'cine']);
    assert.ok((await fs.readdir(IMPORTS_DIR)).includes(body.token), 'under <tmp>/colour-archive-recolour');

    const url = (q: string) => new URL(`https://localhost/api/recolour/source?${q}`);
    for (const q of [`token=${body.token}`, `token=${body.token}&frame=0`, `token=${body.token}&frame=${body.times.length - 1}`]) {
      const shown = await sourceGet({ url: url(q) } as never);
      assert.deepEqual([shown.status, shown.headers.get('content-type'), shown.headers.get('cache-control')], [200, 'image/jpeg', 'no-store'], q);
      assert.equal((await sharp(Buffer.from(await shown.arrayBuffer())).metadata()).width, 320);
    }
    for (const k of [String(body.times.length), '-1', 'x', '1.5']) {
      assert.equal((await sourceGet({ url: url(`token=${body.token}&frame=${k}`) } as never)).status, 404, `frame=${k}`);
    }
    const image = await imagePost({
      request: new Request('https://localhost/api/recolour/image', { method: 'POST', body: JSON.stringify({ token: body.token, swatches: '#1f6f8b:1', strength: 1 }) }),
    } as never);
    assert.equal(image.status, 404, 'no Image for a clip');

    const gone = await forgetPost({ request: new Request('https://localhost/api/recolour/forget', { method: 'POST', body: JSON.stringify({ token: body.token }) }) } as never);
    assert.equal(gone.status, 200);
    await assert.rejects(fs.access(path.join(IMPORTS_DIR, body.token)));
  });

  it('answers the route’s refusals in words', async () => {
    const big = await clipPost({ request: { headers: new Headers({ 'content-length': String(5 * 1024 ** 3) }), body: null } } as never);
    assert.deepEqual([big.status, await big.json()], [413, { ok: false, error: 'Too large' }]);
    const empty = await clipPost({ request: new Request('https://localhost/api/recolour/clip', { method: 'POST' }) } as never);
    assert.equal(empty.status, 400);
    const text = await clipPost({
      request: new Request('https://localhost/api/recolour/clip', { method: 'POST', body: 'not a clip', headers: { 'x-file-name': 'notes.txt' } }),
    } as never);
    assert.deepEqual([text.status, await text.json()], [415, { ok: false, error: CANT_OPEN_CLIP }]);
  });
});
