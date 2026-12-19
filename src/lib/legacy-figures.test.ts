import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { classify } from './color.ts';
import { auditPhotos } from './derivatives.ts';
import type { Photo } from './types.ts';

// Chapter opener figures (#220) were removed on 2026-12-19. An archive that made some
// keeps `<id>-figure.avif`, a `figure` field and opener-figures.json: never orphans,
// and `npm run check:photos -- --fix` takes them away. Run for real, against an
// archive made here, never the real one.

const run = promisify(execFile);
const REPO = fileURLToPath(new URL('../..', import.meta.url));
const ID = '1a2b3c4d5e6f7a8b';
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'legacy-figures-'));
after(() => fs.rm(root, { recursive: true, force: true }));

const img = path.join(root, '.archive', 'public', 'img');
const store = path.join(root, '.archive', 'src', 'data', 'photos.json');
const picks = path.join(root, '.archive', 'opener-figures.json');
const figure = { avif: `/img/${ID}-figure.avif`, width: 88, height: 128 };

function photo(): Photo {
  const oklch = { L: 0.6, C: 0.12, H: 250 };
  const { chapter } = classify(oklch);
  return {
    id: ID, filename: `${ID}.jpg`, ext: 'jpg', width: 320, height: 240, bytes: 8, oklch,
    autoChapter: chapter, chapter, autoMedium: 'digital', medium: 'digital', placeholder: '',
    derivatives: [{ width: 320, avif: `/img/${ID}-full.avif` }], exif: {}, addedAt: '2026-12-01T00:00:00.000Z',
    coverMask: { png: `/img/${ID}-cover-mask.png`, width: 320, height: 240 }, figure,
  } as Photo;
}

async function archiveWithFigures(): Promise<void> {
  await fs.mkdir(img, { recursive: true });
  await fs.mkdir(path.dirname(store), { recursive: true });
  await fs.mkdir(path.join(root, 'Photos'), { recursive: true });
  await fs.writeFile(path.join(root, 'Photos', `${ID}.jpg`), 'not read');
  for (const f of [`${ID}-full.avif`, `${ID}-cover-mask.png`, `${ID}-figure.avif`]) await fs.writeFile(path.join(img, f), 'present');
  await fs.writeFile(store, JSON.stringify([photo()]));
  await fs.writeFile(picks, JSON.stringify({ picks: { blue: ID }, found: {} }));
}

const check = (...args: string[]) => run(process.execPath, ['--import', 'tsx', 'scripts/check-photos.ts', ...args], {
  cwd: REPO,
  env: { ...process.env, COLOUR_ARCHIVE_DATA: root },
}).then((r) => ({ code: 0, out: r.stdout }), (e) => ({ code: e.code as number, out: String(e.stdout) }));

test('a figure left from #220 is still its photo’s file, not an orphan', () => {
  const files = [`${ID}-full.avif`, `${ID}-cover-mask.png`, `${ID}-figure.avif`];
  assert.deepEqual(auditPhotos([photo()], files).orphans, []);
  assert.deepEqual(auditPhotos([{ ...photo(), figure: undefined }], files).orphans, [`${ID}-figure.avif`]);
});

test('check:photos reports figures left from #220; --fix takes them away', async () => {
  await archiveWithFigures();
  const before = await check();
  assert.equal(before.code, 0, 'not a fault');
  assert.match(before.out, /Opener figures left from #220: 1 photo, 1 file, opener-figures\.json \(--fix\)/);
  assert.match(before.out, /Every entry has its files/);

  const fixed = await check('--fix');
  assert.equal(fixed.code, 0);
  assert.match(fixed.out, /✓ opener figures removed — 1 photo, 1 file, opener-figures\.json/);
  await assert.rejects(fs.access(path.join(img, `${ID}-figure.avif`)), 'the figure is gone');
  await assert.rejects(fs.access(picks), 'and the picks');
  const [kept] = JSON.parse(await fs.readFile(store, 'utf8')) as Photo[];
  assert.equal('figure' in kept, false, 'and the field');
  assert.deepEqual(kept.coverMask, photo().coverMask, 'the cover mask stays');
  assert.ok(await fs.access(path.join(img, `${ID}-cover-mask.png`)).then(() => true));

  const again = await check();
  assert.doesNotMatch(again.out, /Opener figures/);
});

test('--fix deletes only figure files, whatever a figure field names', async () => {
  await archiveWithFigures();
  // A field naming another of the photo's files must not take that file with it.
  const odd = { ...photo(), figure: { ...figure, avif: `/img/${ID}-full.avif` } };
  await fs.writeFile(store, JSON.stringify([odd]));
  const fixed = await check('--fix');
  assert.equal(fixed.code, 0);
  assert.ok(await fs.access(path.join(img, `${ID}-full.avif`)).then(() => true), 'the photo itself stays');
  await assert.rejects(fs.access(path.join(img, `${ID}-figure.avif`)), 'the real figure file goes');
  const [kept] = JSON.parse(await fs.readFile(store, 'utf8')) as Photo[];
  assert.equal('figure' in kept, false);
});
