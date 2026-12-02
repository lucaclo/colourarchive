import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import sharp from 'sharp';
import { classify } from '../color.ts';
import { ffmpeg, hasFfmpeg } from './ffmpeg.ts';

// `npm run check:photos -- --fix` puts back a moving photo's missing loop by
// rendering it again from Photos/.motion/<id>. Run for real, against an
// archive made here, never the real one.

const run = promisify(execFile);
const REPO = fileURLToPath(new URL('../../..', import.meta.url));
const ID = '0a1b2c3d4e5f6a7b';
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'motion-repair-'));
after(() => fs.rm(root, { recursive: true, force: true }));

const img = path.join(root, '.archive', 'public', 'img');
const kept = path.join(root, 'Photos', '.motion', ID);
const store = path.join(root, '.archive', 'src', 'data', 'photos.json');

async function archiveWithAMissingLoop(withClip: boolean): Promise<void> {
  await fs.rm(root, { recursive: true, force: true });
  await fs.mkdir(img, { recursive: true });
  await fs.mkdir(path.dirname(store), { recursive: true });
  await fs.mkdir(kept, { recursive: true });
  const oklch = { L: 0.6, C: 0.12, H: 250 };
  const { chapter } = classify(oklch);
  await fs.writeFile(path.join(root, 'Photos', `clip.${ID}.jpg`), 'not read');
  await fs.writeFile(path.join(img, `${ID}-full.avif`), 'present');
  await fs.writeFile(store, JSON.stringify([{
    id: ID, filename: `clip.${ID}.jpg`, ext: 'jpg', width: 320, height: 240, bytes: 8, oklch,
    autoChapter: chapter, chapter, autoMedium: 'digital', medium: 'digital', placeholder: '',
    derivatives: [{ width: 320, avif: `/img/${ID}-full.avif` }], exif: {}, addedAt: '2026-12-01T00:00:00.000Z',
    motion: { loops: [{ width: 320, mp4: `/img/${ID}-loop-full.mp4` }], duration: 2.4 },
  }]));
  if (!withClip) return;
  await ffmpeg(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=4', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(kept, 'clip.mp4')]);
  const half = Buffer.alloc(320 * 240);
  for (let y = 0; y < 240; y++) half.fill(255, y * 320 + 160, (y + 1) * 320);
  await sharp(half, { raw: { width: 320, height: 240, channels: 1 } }).png().toFile(path.join(kept, 'mask.png'));
  await fs.writeFile(path.join(kept, 'recipe.json'), JSON.stringify({
    recipe: { start: 0.5, end: 3.5, still: 1 }, duration: 4, name: 'clip.mp4', clip: 'clip.mp4',
    probe: { duration: 4, width: 320, height: 240, fps: 30, hdr: null, capturedAt: null, make: null, model: null },
    createdAt: '2026-12-01T00:00:00.000Z',
  }));
}

const fix = () => run(process.execPath, ['--import', 'tsx', 'scripts/check-photos.ts', '--fix'], {
  cwd: REPO,
  env: { ...process.env, COLOUR_ARCHIVE_DATA: root },
}).then((r) => ({ code: 0, out: r.stdout }), (e) => ({ code: e.code as number, out: String(e.stdout) }));

test('--fix renders a missing loop again from the kept clip', { skip: !(await hasFfmpeg()) && 'ffmpeg not found' }, async () => {
  await archiveWithAMissingLoop(true);
  const { code, out } = await fix();
  assert.match(out, new RegExp(`${ID}-loop-full\\.mp4 {2}\\(320w mp4\\)`), 'reported as missing first');
  assert.match(out, /✓ clip\.0a1b2c3d4e5f6a7b\.jpg — rendered loops 320/);
  assert.match(out, /Every entry has its files/);
  assert.equal(code, 0);
  assert.ok((await fs.stat(path.join(img, `${ID}-loop-full.mp4`))).size > 1000);
  const [photo] = JSON.parse(await fs.readFile(store, 'utf8'));
  assert.deepEqual(photo.motion.loops, [{ width: 320, mp4: `/img/${ID}-loop-full.mp4` }]);
});

test('--fix says so and fails when there is no clip to render from', async () => {
  await archiveWithAMissingLoop(false);
  const { code, out } = await fix();
  assert.match(out, /✗ clip\.0a1b2c3d4e5f6a7b\.jpg — no clip in Photos\/\.motion/);
  assert.equal(code, 1);
});
