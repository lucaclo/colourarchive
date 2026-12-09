import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { readHomeCover, readHomeCoverChoice, writeHomeCover, writeHomeScroll } from './home-cover.ts';

test('no cover until one is picked, and none again after None', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  assert.equal(await readHomeCover(file), null);
  await writeHomeCover('a1', file);
  assert.equal(await readHomeCover(file), 'a1');
  await writeHomeCover(null, file);
  assert.equal(await readHomeCover(file), null);
  assert.deepEqual(await fs.readdir(path.dirname(file)), ['cover.json'], 'no temp file left behind');
});

test('Plays as you scroll is kept with the cover, and stays when the photo changes', async () => {
  const file = path.join(await fs.mkdtemp(path.join(os.tmpdir(), 'cover-')), 'cover.json');
  assert.deepEqual(await readHomeCoverChoice(file), { id: null, scroll: false }, 'off until turned on');
  await writeHomeCover('a1', file);
  await writeHomeScroll(true, file);
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'a1', scroll: true });
  await writeHomeCover('b2', file);
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'b2', scroll: true }, 'another photo, still on');
  assert.equal(await readHomeCover(file), 'b2');
  await writeHomeScroll(false, file);
  assert.equal(await fs.readFile(file, 'utf8'), '{"id":"b2"}', 'off writes the file as it was before');
  await fs.writeFile(file, '{"id":"c3","scroll":"yes"}');
  assert.deepEqual(await readHomeCoverChoice(file), { id: 'c3', scroll: false }, 'only true is on');
});
