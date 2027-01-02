import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

// A private data root: paths.ts fixes MATCH_CALIBRATION_DIR when it loads.
const root = await fs.mkdtemp(path.join(os.tmpdir(), 'roundtrip-store-'));
process.env.COLOUR_ARCHIVE_DATA = root;
const { cameraStem, downloadForName, listAllDownloads } = await import('./roundtrip-store');
const { MATCH_CALIBRATION_DIR } = await import('../paths');

after(() => fs.rm(root, { recursive: true, force: true }));

test('cameraStem: the camera’s name, whatever the extension, case or archive hash', () => {
  assert.equal(cameraStem('DSC01234.ARW'), 'dsc01234');
  assert.equal(cameraStem('DSC01234.jpeg'), 'dsc01234');
  assert.equal(cameraStem('dsc01234.JPG'), 'dsc01234');
  assert.equal(cameraStem('DSC01234.0123456789abcdef.jpeg'), 'dsc01234', 'as the archive saves an original');
  assert.equal(cameraStem('/Users/x/Export/DSC01234.tif'), 'dsc01234');
  assert.equal(cameraStem('Café été.jpg'), 'cafe-ete', 'folded as ingest folds names');
  assert.notEqual(cameraStem('DSC01234-Edit.jpg'), 'dsc01234', 'another name is another photo');
});

test('downloadForName: the newest download for the same camera file, across extensions', () => {
  const downloads = [
    { id: 'a', myName: 'DSC01234.ARW', at: '2026-12-01T10:00:00.000Z' },
    { id: 'b', myName: 'DSC01234.ARW', at: '2026-12-02T10:00:00.000Z' },
    { id: 'c', myName: 'DSC09999.ARW', at: '2026-12-03T10:00:00.000Z' },
  ];
  assert.equal(downloadForName('DSC01234.jpeg', downloads)?.id, 'b');
  assert.equal(downloadForName('DSC01234.0123456789abcdef.jpeg', downloads)?.id, 'b');
  assert.equal(downloadForName('DSC05555.jpeg', downloads), null);
  assert.equal(downloadForName('.jpeg', downloads), null);
});

test('listAllDownloads: every recorded download, newest first, by the photo it was for', async () => {
  assert.deepEqual(await listAllDownloads(), [], 'none yet');
  const dir = path.join(MATCH_CALIBRATION_DIR, 'downloads');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, '1111111111111111.json'), JSON.stringify({ id: '1111111111111111', matchId: 'm1', at: '2026-12-01T10:00:00.000Z', myName: 'DSC01234.ARW', mine: { big: true } }));
  await fs.writeFile(path.join(dir, '2222222222222222.json'), JSON.stringify({ id: '2222222222222222', matchId: 'm2', at: '2026-12-05T10:00:00.000Z', myName: 'DSC04321.ARW' }));
  await fs.writeFile(path.join(dir, 'broken.json'), '{');
  const all = await listAllDownloads();
  assert.deepEqual(all, [
    { id: '2222222222222222', matchId: 'm2', at: '2026-12-05T10:00:00.000Z', myName: 'DSC04321.ARW' },
    { id: '1111111111111111', matchId: 'm1', at: '2026-12-01T10:00:00.000Z', myName: 'DSC01234.ARW' },
  ]);
  assert.equal(downloadForName('DSC01234.jpeg', all)?.matchId, 'm1');
});
