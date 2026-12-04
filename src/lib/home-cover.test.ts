import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readHomeCover, writeHomeCover } from './home-cover.ts';

test('no cover until one is picked, and none again after None', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  assert.equal(await readHomeCover(file), null);
  await writeHomeCover('a1', file);
  assert.equal(await readHomeCover(file), 'a1');
  await writeHomeCover(null, file);
  assert.equal(await readHomeCover(file), null);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ['cover.json'], 'no temp file left behind');
});
